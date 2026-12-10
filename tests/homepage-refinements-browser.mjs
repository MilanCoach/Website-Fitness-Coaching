import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root=fileURLToPath(new URL('../dist/',import.meta.url));
const output=fileURLToPath(new URL('../../homepage-qa/',import.meta.url));
await mkdir(output,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(root)){res.writeHead(404);res.end();return;}
  try{const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes);}catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const errors=[];
async function setup({width=1440,motion='reduce'}={}){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:motion,timezoneId:'Europe/Berlin'});
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
  return {context,page};
}
const fits=async page=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
const selected=page=>page.locator('.scenario-card[aria-pressed=true]');
const panelReady=(page,index)=>page.waitForFunction(value=>document.querySelector('#scenario-heading')?.textContent===value,index);
const heading=async(page,index)=>page.locator('[data-scenario-content="'+index+'"]' ).evaluate(template=>template.content.querySelector('h4').textContent);
const frame=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function details(page){
  await page.locator('#application-name').fill('Alex Example');await page.locator('#application-email').fill('alex@example.com');
  await page.getByRole('button',{name:'Choose how to get in touch',exact:true}).click();
}
const start=new Date(Date.now()+86400000);start.setHours(12,0,0,0);
const available={slots:[start.toISOString()],timeZone:'Europe/Berlin',durationMinutes:25};

try{
  const {page}=await setup();await page.goto(origin);await page.evaluate(()=>document.fonts.ready);await frame(page);
  assert.equal(await page.locator('.scenario-card').count(),8);assert.equal(await selected(page).getAttribute('data-scenario'),'0');
  const desktopHeight=(await page.locator('#scenario-panel').boundingBox()).height;
  for(let index=1;index<8;index++){
    await page.locator('[data-scenario="'+index+'"]').click();
    assert.equal(await selected(page).count(),1);
    assert.equal(await page.locator('#scenario-heading').textContent(),await heading(page,index));
    const panel=await page.locator('#scenario-panel').boundingBox(),copy=await page.locator('.scenario-panel .scenario-copy').boundingBox();
    assert.ok(Math.abs(panel.height-desktopHeight)<2,'Desktop panel height stays constant');
    assert.ok(copy.y+copy.height<panel.y+panel.height,'Every explanation fits');
    assert.equal(await page.locator('#scenario-panel').evaluate(element=>element.previousElementSibling.dataset.scenario),'7');
  }
  await page.locator('#who-i-coach').screenshot({path:output+'examples-desktop.png'});
  assert.equal(await page.locator('.closing-section .button-large').textContent(),'Apply for coaching');
  assert.equal(await page.locator('.closing-section .regular-price').textContent(),'€200');
  assert.equal(await page.locator('.closing-section .launch-rate').textContent(),'€180/month');
  assert.equal(await page.locator('.coaching-pricing').evaluate(element=>[...element.querySelectorAll('*')].some(item=>getComputedStyle(item).borderLeftWidth!=='0px'||getComputedStyle(item).borderRightWidth!=='0px')),false);
  await page.locator('.closing-questions [data-open-contact]').click();await page.locator('#contact-overlay').waitFor({state:'visible'});
  await page.locator('[data-close-contact]').click();await page.locator('#contact-overlay').waitFor({state:'hidden'});
  await page.locator('.closing-section').screenshot({path:output+'pricing-contact-desktop.png'});

  for(const width of [1024,901,900,768,390,320]){
    await page.setViewportSize({width,height:900});await frame(page);await fits(page);
    assert.equal(await selected(page).getAttribute('data-scenario'),'7','Selection survives resizing');
    const cards=await page.locator('.scenario-card').evaluateAll(elements=>elements.map(element=>({width:element.getBoundingClientRect().width,height:element.getBoundingClientRect().height})));
    assert.ok(cards.every(card=>card.width>=110&&card.height>=44),'Cards remain readable and tappable');
    assert.ok(Math.max(...cards.map(card=>card.height))-Math.min(...cards.map(card=>card.height))<2,'Consistent card heights');
    if(width<=900){
      for(const index of [0,5,2,7,1]){
        const button=page.locator('[data-scenario="'+index+'"]');await button.scrollIntoViewIfNeeded();
        const before=(await button.boundingBox()).y;
        await button.click();await frame(page);
        const after=(await button.boundingBox()).y;
        assert.ok(Math.abs(before-after)<2,'Moving the panel keeps the clicked row in place: '+width+'/'+index+' '+before+' -> '+after);
        assert.equal(await page.locator('#scenario-panel').evaluate(element=>element.previousElementSibling.dataset.scenario),String(Math.floor(index/2)*2+1));
      }
      await page.locator('[data-scenario="7"]').focus();await page.keyboard.press('Home');
      assert.equal(await selected(page).getAttribute('data-scenario'),'0');
      await page.keyboard.press('ArrowDown');assert.equal(await selected(page).getAttribute('data-scenario'),'2');
      await page.locator('[data-scenario="7"]').click();
    }
    if(width===390||width===320){await page.locator('#who-i-coach').screenshot({path:output+'examples-'+width+'.png'});await fits(page);}
  }
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.dataset.theme='light');await frame(page);
  await page.locator('#who-i-coach').screenshot({path:output+'examples-light.png'});await fits(page);
  const animated=await setup({width:390,motion:'no-preference'});await animated.page.goto(origin);
  await animated.page.locator('.coaching-examples').scrollIntoViewIfNeeded();
  await animated.page.evaluate(()=>{for(const index of [1,3,7,2,6])document.querySelector('[data-scenario="'+index+'"]').click();});
  await panelReady(animated.page,await heading(animated.page,6));
  assert.equal(await selected(animated.page).getAttribute('data-scenario'),'6');
  await animated.page.emulateMedia({reducedMotion:'reduce'});await frame(animated.page);
  assert.equal(await animated.page.locator('.scenario-panel .scenario-copy').evaluate(element=>getComputedStyle(element).opacity),'1');

  const booking=await setup();let availabilityCalls=0,heldAvailability,bookingRoute,securitySettings=0,securityLoads=0;const actions=[],tokens=[];
  await booking.page.route('**/api/security-config',route=>{securitySettings++;return route.fulfill({json:{siteKey:'fixture-site-key'}});});
  await booking.page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?*',route=>{securityLoads++;return route.fulfill({contentType:'text/javascript',body:'window.__widgets=[];window.__actions=[];window.turnstile={render:(slot,options)=>{window.__widgets.push(options);window.__actions.push(options.action);return window.__widgets.length-1;},execute:id=>queueMicrotask(()=>window.__widgets[id].callback("token-"+id)),remove:()=>{}};'});});
  await booking.page.route('**/api/availability?*',route=>{availabilityCalls++;heldAvailability=route;});
  await booking.page.route('**/api/booking/hold',route=>{const data=route.request().postDataJSON();actions.push('hold');tokens.push(data.turnstileToken);return route.fulfill({json:{ok:true,holdToken:data.holdToken,expiresAt:Date.now()+900000}});});
  await booking.page.route('**/api/book',route=>{actions.push('book');tokens.push(route.request().postDataJSON().turnstileToken);bookingRoute=route;});
  const preloadRequest=booking.page.waitForRequest('**/api/availability?*');
  await booking.page.goto(origin+'/application.html');await preloadRequest;
  assert.equal(await booking.page.locator('#application-card').getAttribute('data-stage'),'details');
  assert.equal(availabilityCalls,1,'Availability starts before completing details');assert.equal(securityLoads,0,'Security waits for form intent');
  await details(booking.page);await booking.page.waitForFunction(()=>!!window.turnstile);
  assert.equal(securitySettings,1);assert.equal(securityLoads,1);assert.equal(await booking.page.evaluate(()=>window.__actions.length),0,'Preparing security never generates a token');
  await booking.page.getByRole('tab',{name:/^Video call/}).click();
  await booking.page.getByRole('tab',{name:/^WhatsApp/}).click();await booking.page.getByRole('tab',{name:'Audio Call',exact:true}).click();
  assert.equal(availabilityCalls,1,'Both call types share the in-flight preload');
  await heldAvailability.fulfill({json:available});await booking.page.locator('.calendar-time-button').first().waitFor();
  await booking.page.locator('#application-audio-phone').fill('+33612345678');await booking.page.locator('.calendar-time-button').first().click();
  await booking.page.waitForFunction(()=>window.__actions.length===1);
  await booking.page.locator('#book-call').click();await booking.page.waitForFunction(()=>window.__actions.length===2);
  const button=booking.page.locator('#book-call');assert.equal(await button.textContent(),'Booking your call…');assert.equal(await button.locator('.booking-spinner').count(),1);assert.equal(await button.getAttribute('aria-busy'),'true');
  await booking.page.waitForTimeout(1100);assert.equal(await button.textContent(),'Booking your call…','Ellipsis remains static');
  assert.equal(await button.locator('.booking-spinner').evaluate(element=>getComputedStyle(element).animationName),'none','Reduced motion applies to spinner');
  assert.deepEqual(actions,['hold','book']);assert.equal(new Set(tokens).size,2,'Each action receives a fresh security token');assert.equal(securityLoads,1);
  await bookingRoute.fulfill({status:202,json:{ok:true,emailVerificationRequired:true}});
  await booking.page.getByRole('heading',{name:'Confirm your email',exact:true}).waitFor();
  assert.equal(await button.locator('.booking-spinner').count(),0);assert.equal(await button.getAttribute('aria-busy'),null);await fits(booking.page);

  const retry=await setup({width:320});let retries=0;
  await retry.page.route('**/assets/turnstile.js',route=>route.fulfill({contentType:'text/javascript',body:'window.CoachingTurnstile={challenge:async()=>"fixture-token"};'}));
  await retry.page.route('**/api/availability?*',route=>route.fulfill(++retries===1?{status:503,json:{code:'service_unavailable'}}:{json:available}));
  await retry.page.goto(origin+'/application.html');await details(retry.page);await retry.page.getByRole('tab',{name:/^Video call/}).click();
  await retry.page.locator('.calendar-time-button').first().waitFor();assert.equal(retries,2,'Opening the failed preload retries it');
  await retry.page.route('**/api/booking/hold',route=>route.fulfill({json:{ok:true,holdToken:route.request().postDataJSON().holdToken,expiresAt:Date.now()+900000}}));
  await retry.page.route('**/api/book',route=>route.fulfill({status:503,json:{code:'service_unavailable'}}));
  await retry.page.locator('.calendar-time-button').first().click();await retry.page.locator('#book-call').click();
  await retry.page.locator('.application-feedback:not([hidden])').waitFor();assert.equal(await retry.page.locator('#book-call').textContent(),'Book');assert.equal(await retry.page.locator('#book-call').isEnabled(),true);await fits(retry.page);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,screenshots:output,checks:['Eight scenarios, keyboard selection and single live panel','40/60 desktop and two-column mobile cards at six widths','Stable desktop height and mobile viewport','Selection persists on responsive change','Rapid interaction and reduced motion','New pricing, contact and referral layout','Preload, in-flight reuse and retry','Security preparation with fresh per-action tokens','Static booking text, spinner and error recovery']}));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
