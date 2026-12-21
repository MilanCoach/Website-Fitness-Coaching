import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';

const fixture=await plannerBrowserFixture({pwa:true}),browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']}),errors=[];
const phone={viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',isMobile:true,hasTouch:true};
try{
 const context=await browser.newContext(phone),page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{navigator.credentials.create=async()=>{throw new DOMException('Dismissed','NotAllowedError');};});let options=0;page.on('request',request=>{if(request.url().endsWith('/client/register-options'))options++;});
 await page.goto(fixture.invitation.url);await page.getByLabel('Setup code',{exact:true}).fill(fixture.invitation.code);const create=page.getByRole('button',{name:'Create passkey',exact:true});await create.click();
 await page.getByRole('alert').getByText('Passkey creation was not completed. Tap Create passkey to try again.',{exact:true}).waitFor();assert.equal(await create.isEnabled(),true);assert.ok(new URL(page.url()).hash.includes('setup='));
 await create.click();await page.waitForFunction(()=>!document.querySelector('.portal-login button.primary')?.disabled&&document.querySelector('[data-portal-error]'));assert.equal(options,2);assert.equal(await create.isEnabled(),true);await page.close();

 const guide=await context.newPage();guide.setDefaultTimeout(15000);guide.on('pageerror',error=>errors.push(error.message));await guide.goto(fixture.env.DOMAIN_PUBLIC_ORIGIN+'/privacy-policy.html');
 await guide.evaluate(async()=>{
  for(const href of ['/assets/coaching/platform.css','/assets/planner/planner.css','/assets/planner/guides.css','/assets/training/training.css']){const link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link);}
  const {createAppGuides}=await import('/assets/planner/guides.js'),{createGuidePractice}=await import('/assets/planner/guide-practice.js'),backing=createGuidePractice(),root=document.createElement('main');root.id='portal';root.className='planner';root.textContent='Real account fixture';document.body.className='mg-client';document.body.replaceChildren(root);backing.data.profile.clientId='real-client-fixture';
  window.qaGuides=createAppGuides({root,getData:()=>backing.data,api:backing.request,navigate:async()=>{}});await window.qaGuides.start('intro',{settle:false});
 });
 await guide.waitForFunction(()=>document.querySelector('.app-guide-card-text')?.textContent.includes('daily tasks'));
 await guide.locator('.app-guide-card').getByRole('button',{name:'Skip',exact:true}).focus();await guide.keyboard.press('Enter');await guide.locator('[data-guide=home-menu-popup]').waitFor();
 // Skip intentionally skips the current introduction step. Exit ends practice.
 await guide.locator('.app-guide-card').getByRole('button',{name:'Exit guide',exact:true}).focus();await guide.keyboard.press('Space');await guide.locator('.app-guide-practice').waitFor({state:'detached'});assert.equal(await guide.locator('#portal').isVisible(),true);assert.equal(await guide.locator('#portal').textContent(),'Real account fixture');
 const training=await fixture.planner.training.state(fixture.env,fixture.clientId);assert.equal(training.bodyWeights.length,0);assert.equal(training.sessions.length,0);

 const referralsContext=await browser.newContext(phone),questionnaire=await referralsContext.newPage();questionnaire.setDefaultTimeout(15000);questionnaire.on('pageerror',error=>errors.push(error.message));
 await questionnaire.goto(fixture.env.DOMAIN_PUBLIC_ORIGIN+'/assets/onboarding/questionnaire-layout.html');const link=questionnaire.locator('.referral-app-note a');assert.equal(await link.getAttribute('href'),'/client#view=referrals');
 const popupPromise=questionnaire.waitForEvent('popup');await link.click();const popup=await popupPromise;await popup.waitForURL(fixture.origin+'/#view=referrals');assert.equal(new URL(popup.url()).origin,fixture.origin);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks:['cancelled passkey creation has setup wording and permits another attempt','Enter on Skip advances one introduction step','Space on Exit removes practice without writing client logs','questionnaire referral link follows the configured app redirect and preserves its fragment']},null,2));
}finally{await browser.close();await fixture.close();}
