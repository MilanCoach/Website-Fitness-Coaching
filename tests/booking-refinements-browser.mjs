import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';

const f=await plannerBrowserFixture(),output=new URL('../../booking-refinements-qa/',import.meta.url).pathname;
await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),errors=[];
const start=new Date(Date.now()+86400000);start.setUTCHours(23,30,0,0);
const summary={name:'Alex Example',email:'alex@example.com',phone:'+33612345678',contactMethod:'whatsapp_audio',start:start.toISOString(),timeZone:'Europe/Berlin',durationMinutes:25};
const fits=async page=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
async function setup({width=1440,height=1000,zone='Pacific/Auckland'}={}){
  const context=await browser.newContext({viewport:{width,height},timezoneId:zone,reducedMotion:'reduce'}),page=await context.newPage();
  page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/assets/turnstile.js',route=>route.fulfill({contentType:'text/javascript',body:'window.CoachingTurnstile={challenge:async()=>"fixture-token"};'}));
  await page.route('**/api/status',route=>route.fulfill({json:{calendar:true,contact:true,newsletter:true,durationMinutes:25}}));
  await page.route('**/api/availability?*',route=>route.fulfill({json:{slots:[start.toISOString()],timeZone:zone,durationMinutes:25}}));
  await page.route('**/api/booking/release-hold',route=>route.fulfill({json:{ok:true}}));
  return {context,page};
}
async function details(page){
  await page.goto(f.origin+'/application.html');
  await page.locator('#application-name').fill(summary.name);await page.locator('#application-email').fill(summary.email);
  await page.getByRole('button',{name:'Choose how to get in touch',exact:true}).click();
}
try{
  const {page}=await setup();let holdRoute,submitted;
  await page.route('**/api/booking/hold',route=>{holdRoute=route;});
  await page.route('**/api/book',route=>{submitted=route.request().postDataJSON();return route.fulfill({status:202,json:{ok:true,emailVerificationRequired:true}});});
  await details(page);
  const card=await page.locator('#application-card').boundingBox(),header=await page.locator('#site-header').boundingBox(),footer=await page.locator('#site-footer').boundingBox();
  assert.ok(Math.abs(card.y-(header.y+header.height))<2,'Form begins at header edge');
  assert.ok(Math.abs(card.y+card.height-footer.y)<2,'Form ends at footer edge');
  await page.getByRole('tab',{name:/^WhatsApp/}).click();await page.getByRole('tab',{name:'Audio Call',exact:true}).click();
  await page.locator('#application-audio-phone').fill(summary.phone);
  const input=await page.locator('#application-audio-phone').boundingBox(),hint=await page.locator('#audio-phone-note').boundingBox();
  assert.ok(Math.abs(input.y+input.height/2-hint.y-hint.height/2)<2,'Phone hint aligns to input midpoint');
  assert.equal(await page.locator('#whatsapp-audio-tab').evaluate(element=>getComputedStyle(element).borderRadius),'0px');
  assert.equal(await page.locator('#whatsapp-messaging-tab').evaluate(element=>getComputedStyle(element).borderRadius),'0px');
  await page.locator('.calendar-time-button').first().waitFor();
  const expected=new Intl.DateTimeFormat('en-GB',{timeZone:'Pacific/Auckland',hour:'2-digit',minute:'2-digit'}).format(start);
  assert.equal(await page.locator('.calendar-time-button').first().textContent(),expected);
  await page.locator('.calendar-time-button').first().click();
  assert.equal(await page.locator('#book-call').isEnabled(),true,'Book is available before reservation response');
  await page.screenshot({path:output+'audio-desktop.png',fullPage:true});
  await page.locator('#book-call').click();await page.getByRole('heading',{name:'Confirm your email',exact:true}).waitFor();
  assert.ok(submitted,'Booking was submitted without waiting for the hold response');
  assert.equal(submitted.holdToken,holdRoute.request().postDataJSON().holdToken);
  assert.equal(submitted.ownerToken,holdRoute.request().postDataJSON().ownerToken);
  assert.equal(submitted.timeZone,'Pacific/Auckland');
  await holdRoute.fulfill({json:{ok:true,holdToken:submitted.holdToken,expiresAt:Date.now()+900000}});
  assert.match(await page.locator('#confirmation-method').textContent(),/WhatsApp audio/);
  assert.equal(await page.locator('#confirmation-phone').textContent(),summary.phone);
  assert.equal(await page.locator('#confirmation-zone').textContent(),'Pacific/Auckland');
  assert.equal(await page.locator('#confirmation-calendar').isVisible(),false);
  assert.equal((await page.locator('.confirmation-icon').boundingBox()).width,88);
  assert.equal(await page.getByText('This time is reserved for you for 15 minutes.',{exact:true}).count(),0);
  await page.screenshot({path:output+'confirm-email-desktop.png',fullPage:true});await fits(page);

  const verify=await setup({width:390,height:844,zone:'America/Los_Angeles'});let verificationPosts=0;
  await verify.page.route('**/api/booking/preview',route=>route.fulfill({json:{ok:true,summary}}));
  await verify.page.route('**/api/booking/verify',route=>{verificationPosts++;return route.fulfill({status:201,json:{ok:true,...summary,summary,bookingUid:'audio-booking'}});});
  await verify.page.goto(f.origin+'/call/verify#token='+'a'.repeat(64));
  await verify.page.locator('#verify-summary:not([hidden])').waitFor();
  assert.equal(verificationPosts,0,'Preview cannot confirm a booking');
  assert.match(await verify.page.locator('#verify-summary').textContent(),/America\/Los Angeles/);
  assert.match(await verify.page.locator('#verify-summary').textContent(),/WhatsApp audio/);
  assert.equal(await verify.page.getByRole('link',{name:'Choose another time',exact:true}).count(),0);
  const brand=await verify.page.locator('.management-brand').evaluate(element=>({decoration:getComputedStyle(element).textDecorationLine,color:getComputedStyle(element).color}));
  assert.equal(brand.decoration,'none');assert.notEqual(brand.color,'rgb(0, 0, 238)');
  await verify.page.screenshot({path:output+'verification-mobile.png',fullPage:true});
  await verify.page.locator('#verify-booking').click();await verify.page.getByRole('heading',{name:'Booking confirmed',exact:true}).waitFor();assert.equal(verificationPosts,1);
  assert.equal(await verify.page.locator('#verified-calendar').isVisible(),true);await fits(verify.page);

  const video=await setup({zone:'America/New_York'});
  await video.page.route('**/api/booking/hold',route=>route.fulfill({json:{ok:true,holdToken:route.request().postDataJSON().holdToken,expiresAt:Date.now()+900000}}));
  await video.page.route('**/api/book',route=>route.fulfill({status:202,json:{ok:true,emailVerificationRequired:true}}));
  await details(video.page);await video.page.getByRole('tab',{name:/^Video call/}).click();
  await video.page.locator('.calendar-time-button').first().click();await video.page.locator('#book-call').click();
  await video.page.getByRole('heading',{name:'Confirm your email',exact:true}).waitFor();
  assert.equal(await video.page.locator('#confirmation-method').textContent(),'25 minutes via Zoom');
  assert.equal(await video.page.locator('#confirmation-phone-row').isVisible(),false);
  assert.equal(await video.page.locator('#confirmation-zone').textContent(),'America/New York');await fits(video.page);

  for(const width of [390,320]){
    const mobile=await setup({width,height:844,zone:'America/New_York'});
    await mobile.page.route('**/api/application',route=>route.fulfill({json:{ok:true,confirmationEmail:true}}));
    await details(mobile.page);await mobile.page.getByRole('tab',{name:/^WhatsApp/}).click();await mobile.page.locator('#application-phone').fill(summary.phone);
    await fits(mobile.page);await mobile.page.screenshot({path:output+'messaging-'+width+'.png',fullPage:true});
    await mobile.page.locator('#request-contact').click();await mobile.page.getByRole('heading',{name:'Request received',exact:true}).waitFor();
    assert.equal(await mobile.page.locator('#confirmation-method').textContent(),'WhatsApp messaging');
    assert.equal(await mobile.page.locator('#confirmation-phone').textContent(),summary.phone);
    assert.equal(await mobile.page.locator('#confirmation-time').isVisible(),false);
    await fits(mobile.page);await mobile.page.screenshot({path:output+'messaging-summary-'+width+'.png',fullPage:true});
  }
  const retry=await setup({width:390,height:844});
  await retry.page.route('**/api/booking/retry',route=>route.fulfill({json:{ok:true,details:{...summary,message:'Remember my message',salutation:'Mr.',goals:'A photoshoot',obstacles:'Time'}}}));
  await retry.page.goto(f.origin+'/application.html#retry='+'b'.repeat(64));
  await retry.page.locator('#whatsapp-audio-tab[aria-selected=true]').waitFor();
  for(const [id,value]of [['application-name',summary.name],['application-email',summary.email],['application-message','Remember my message'],['application-audio-phone',summary.phone]])assert.equal(await retry.page.locator('#'+id).inputValue(),value);
  await fits(retry.page);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,screenshots:output,checks:['Header/footer edges','Phone hint midpoint','Straight WhatsApp divider','Submit before hold finishes','Cross-date local timezone','Audio and messaging summaries','Private verification preview','One explicit confirmation','Brand link styles','Email retry prefill','320px and 390px mobile widths']}));
}finally{await browser.close();await f.close();}
