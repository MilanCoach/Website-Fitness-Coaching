import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';
import {createApplicants} from '../server/applicants.js';

const f=await plannerBrowserFixture(),browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),errors=[],output=new URL('../../workflow-qa/',import.meta.url).pathname;
await mkdir(output,{recursive:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Europe/Berlin',reducedMotion:'reduce'}),page=await context.newPage();
page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
const fits=async page=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
await page.route('**/api/contact',route=>route.fulfill({json:{ok:true}}));await page.route('**/api/newsletter',route=>route.fulfill({json:{ok:true}}));
try{
  await page.goto(f.origin+'/');await page.evaluate(()=>document.fonts.ready);
  const green=await page.locator('.launch-rate strong').evaluate(element=>getComputedStyle(element).color);const rgb=green.match(/\d+/g).map(Number);assert.ok(rgb[1]>rgb[0]&&rgb[1]>rgb[2]);
  assert.equal(await page.locator('#referral-heading').textContent(),'Refer a friend. You each receive €25!');
  const note=await page.locator('#referral-heading').boundingBox(),share=await page.locator('#share-website').boundingBox();assert.ok(share.y>=note.y+note.height);
  await page.evaluate(()=>scrollTo(0,12));await page.waitForFunction(()=>document.querySelector('.hero-peek-clip').style.getPropertyValue('--hero-peek-shift')==='12px');
  await page.evaluate(()=>scrollTo(0,100));await page.waitForFunction(()=>document.querySelector('.hero-peek-clip a').tabIndex===-1);
  const hiddenShift=await page.locator('.hero-peek-clip').evaluate(element=>element.style.getPropertyValue('--hero-peek-shift'));
  await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(100);assert.equal(await page.locator('.hero-peek-clip').evaluate(element=>element.style.getPropertyValue('--hero-peek-shift')),hiddenShift);
  await page.locator('#newsletter-email').fill('INFO@MILANGRUBOR.COM');await page.locator('#newsletter-submit').click();await page.locator('#public-notification').getByText('Sneaky.',{exact:true}).waitFor();
  await page.locator('#newsletter-email').fill('alex@example.com');await page.locator('#newsletter-submit').click();await page.getByText('You just need to confirm via the link you received. Thanks for signing up.',{exact:true}).waitFor();
  await page.waitForTimeout(4000);assert.equal(await page.locator('#newsletter-form').getAttribute('data-state'),'success');assert.match(await page.locator('#newsletter-description').textContent(),/You just need/);
  await page.waitForTimeout(2500);assert.equal(await page.locator('#newsletter-form').getAttribute('data-state'),'success');
  await page.locator('#newsletter-form[data-state=idle]').waitFor();assert.match(await page.locator('#newsletter-description').textContent(),/articles/);
  await page.evaluate(()=>scrollTo(0,0));await page.locator('.desktop-navigation [data-open-contact]').click();await page.locator('#contact-name').fill('Alex');await page.locator('#contact-email').fill('alex@example.com');await page.locator('#contact-message').fill('I have a question about coaching.');await page.locator('#contact-send').click();
  await page.getByRole('heading',{name:'Message sent!',exact:true}).waitFor();assert.equal(await page.locator('[data-close-contact]').isVisible(),false);
  await page.locator('#contact-confirmation svg').click();assert.equal(await page.locator('#contact-overlay').isVisible(),true);
  await page.getByRole('heading',{name:'Message sent!',exact:true}).click();await page.locator('#contact-overlay').waitFor({state:'hidden'});
  for(const width of [1440,390,320]){await page.setViewportSize({width,height:900});await fits(page);}
  await page.screenshot({path:output+'home-320.png',fullPage:true});

  const audioContext=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Pacific/Auckland',reducedMotion:'reduce'}),audio=await audioContext.newPage();audio.setDefaultTimeout(15000);audio.on('pageerror',error=>errors.push(error.message));
  const slot=new Date();slot.setUTCDate(slot.getUTCDate()+1);slot.setUTCHours(23,30,0,0);const start=slot.toISOString(),held=[];let submitted;
  await audio.route('**/assets/turnstile.js',route=>route.fulfill({contentType:'text/javascript',body:'window.CoachingTurnstile={challenge:async()=>"fixture-token"};'}));
  await audio.route('**/api/status',route=>route.fulfill({json:{calendar:true,contact:true,newsletter:true,durationMinutes:25}}));
  await audio.route('**/api/availability?*',route=>route.fulfill({json:{slots:[start],timeZone:'Pacific/Auckland',durationMinutes:25}}));
  await audio.route('**/api/booking/hold',route=>{held.push(route.request().postDataJSON());return route.fulfill({json:{ok:true,holdToken:'a'.repeat(64),expiresAt:Date.now()+900000}});});
  await audio.route('**/api/booking/release-hold',route=>route.fulfill({json:{ok:true}}));
  await audio.route('**/api/book',route=>{submitted=route.request().postDataJSON();return route.fulfill({status:202,json:{ok:true,emailVerificationRequired:true,expiresAt:Date.now()+3600000}});});
  await audio.goto(f.origin+'/application.html');await audio.locator('#application-name').fill('Alex Example');await audio.locator('#application-email').fill('alex@example.com');await audio.getByRole('button',{name:'Choose how to get in touch',exact:true}).click();await audio.getByRole('tab',{name:/^WhatsApp/}).click();
  await audio.locator('#application-phone').fill('+33612345678');await audio.getByRole('tab',{name:'Audio Call',exact:true}).click();assert.equal(await audio.locator('#application-audio-phone').inputValue(),'+33612345678');
  await audio.locator('#application-audio-phone').fill('+33622345678');await audio.getByRole('tab',{name:'Messaging',exact:true}).click();assert.equal(await audio.locator('#application-phone').inputValue(),'+33612345678');
  await audio.locator('#application-phone').fill('');await audio.getByRole('tab',{name:'Audio Call',exact:true}).click();await audio.getByRole('tab',{name:'Messaging',exact:true}).click();assert.equal(await audio.locator('#application-phone').inputValue(),'+33622345678');await audio.getByRole('tab',{name:'Audio Call',exact:true}).click();
  await audio.locator('.calendar-time-button').first().waitFor();const displayed=await audio.locator('.calendar-time-button').first().textContent(),expected=new Intl.DateTimeFormat('en-GB',{timeZone:'Pacific/Auckland',hour:'2-digit',minute:'2-digit'}).format(slot);assert.equal(displayed,expected);
  assert.match(await audio.locator('.calendar-timezone').textContent(),/Pacific\/Auckland/);
  await audio.locator('.calendar-time-button').first().click();await audio.waitForFunction(()=>!document.getElementById('book-call').disabled);assert.equal(held.length,1);assert.equal(held[0].start,start);assert.equal(held[0].email,undefined);assert.equal(held[0].phone,undefined);
  await fits(audio);await audio.screenshot({path:output+'audio-booking-390.png',fullPage:true});
  await audio.getByRole('button',{name:'Book',exact:true}).click();await audio.getByRole('heading',{name:'Confirm your email',exact:true}).waitFor();assert.equal(submitted.contactMethod,'whatsapp_audio');assert.equal(submitted.phone,'+33622345678');assert.equal(submitted.timeZone,'Pacific/Auckland');assert.equal(submitted.holdToken,'a'.repeat(64));assert.equal(await audio.locator('#confirmation-calendar').isVisible(),false);await fits(audio);

  const applicant=await createApplicants({now:()=>f.now}).receive(f.env,{name:'Applicant Example',email:'applicant@example.com',contactMethod:'whatsapp_messaging'},'browser-applicant');
  const login=await context.request.post(f.origin+'/api/onboarding/admin/login',{headers:{Origin:f.origin},data:{password:f.env.ONBOARDING_ADMIN_PASSWORD}});assert.equal(login.status(),200);
  await page.setViewportSize({width:1440,height:1000});await page.goto(f.origin+'/admin#view=onboarding');await page.getByRole('heading',{name:'Applicants',exact:true}).waitFor();await page.getByRole('button',{name:'Review applicant',exact:true}).click();await page.getByRole('heading',{name:applicant.name,exact:true}).waitFor();
  await page.getByLabel('Planned contact',{exact:true}).selectOption('other');await page.getByLabel('Other contact method',{exact:true}).fill('Telephone');await page.getByLabel('Planned contact',{exact:true}).selectOption('whatsapp_messaging');assert.equal(await page.getByLabel('Other contact method',{exact:true}).isVisible(),false);
  await page.getByLabel('I have checked the name.',{exact:true}).check();await page.getByLabel('I have checked the email address.',{exact:true}).check();await page.getByLabel('Contact outcome',{exact:true}).selectOption('happened');await page.getByRole('button',{name:'Save review',exact:true}).click();await page.getByText('Applicant review saved.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Prepare contract invitation',exact:true}).click();await page.getByRole('dialog').getByLabel('Full Name',{exact:true}).waitFor();assert.equal(await page.getByRole('dialog').getByLabel('Full Name',{exact:true}).inputValue(),applicant.name);assert.equal(await page.getByRole('dialog').getByLabel('Email',{exact:true}).inputValue(),applicant.email);await page.getByRole('dialog').getByRole('button',{name:'Return',exact:true}).click();await fits(page);await page.screenshot({path:output+'applicant-review.png',fullPage:true});

  const portal=await context.newPage();portal.on('pageerror',error=>errors.push(error.message));const cdp=await context.newCDPSession(portal);await cdp.send('WebAuthn.enable');await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  await portal.goto(f.invitation.url);await portal.getByRole('button',{name:'Request WhatsApp code',exact:true}).waitFor();const width=await portal.locator('.portal-language').evaluate(element=>element.getBoundingClientRect().width);assert.ok(width<=58);
  await portal.getByLabel('Setup code',{exact:true}).fill(f.invitation.code);await portal.getByRole('button',{name:'Create passkey',exact:true}).click();await portal.getByRole('heading',{name:/^Welcome/}).waitFor();assert.ok(await portal.locator('.portal-language').evaluate(element=>element.getBoundingClientRect().width)<=58);await fits(portal);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,screenshots:output,checks:['Arrow stays hidden after returning up','Green price and referral layout','Newsletter stays visible for eight seconds','Contact confirmation has no close button and closes outside the graphic','Local timezone crosses the UTC date boundary','WhatsApp number copies only into empty fields','Slot hold starts before booking submission','Booking waits for email verification','Applicant review and invitation prefill','Real WebAuthn registration with separately requested code','Compact desktop language picker','Desktop and mobile fit']}));
}catch(error){await page.screenshot({path:output+'failure.png',fullPage:true}).catch(()=>{});console.error({errors});throw error;}finally{await browser.close();await f.close();}
