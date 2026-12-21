import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';

const fixture=await plannerBrowserFixture({pwa:true}),browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']}),errors=[];
try{
 const context=await browser.newContext({viewport:{width:402,height:745},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',isMobile:true,hasTouch:true}),page=await context.newPage();
 page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
 await context.addInitScript(()=>{
  const get=navigator.credentials.get.bind(navigator.credentials);window.passkeyChecks=0;
  navigator.credentials.get=async(...args)=>{window.passkeyChecks++;if(sessionStorage.getItem('test-dismiss-passkey'))throw new DOMException('Dismissed','NotAllowedError');return get(...args);};
 });
 let options=0,verifications=0;
 page.on('request',request=>{if(request.url().endsWith('/client/auth-options'))options++;if(request.url().endsWith('/client/auth-verify'))verifications++;});
 const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');
 await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',ctap2Version:'ctap2_1',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true,hasPrf:true}});
 const home=()=>page.locator('.home-greeting').waitFor();
 const settings=async()=>{await page.locator('.portal-header').getByRole('button',{name:'Settings',exact:true}).click();await page.locator('.portal-transition').waitFor({state:'hidden'});await page.getByRole('button',{name:'Security',exact:true}).click();await page.getByRole('button',{name:'Devices & offline access',exact:true}).click();};
 await page.goto(fixture.invitation.url);await page.getByLabel('Setup code',{exact:true}).fill(fixture.invitation.code);await page.getByRole('button',{name:'Create passkey',exact:true}).click();await home();
 await page.reload();await home();assert.equal(await page.evaluate(()=>window.passkeyChecks),1,'Online-only installations sign in automatically once');
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await settings();await page.getByRole('button',{name:'Enable offline access',exact:true}).click();await page.getByRole('heading',{name:'Test offline unlocking',exact:true}).waitFor();
 await context.setOffline(true);await page.getByRole('button',{name:'Test while offline',exact:true}).click();await page.getByRole('heading',{name:'Offline unlock passed',exact:true}).waitFor();await page.getByRole('button',{name:'Continue',exact:true}).click();await home();
 await context.setOffline(false);await settings();await page.getByRole('button',{name:'Download / refresh plans',exact:true}).click();await page.getByText('Plans downloaded for offline use.',{exact:true}).waitFor();

 async function reopenOnline(){
  await context.clearCookies();await fixture.env.ONBOARDING_DB.prepare('DELETE FROM planner_sessions').run();options=0;verifications=0;
  await page.reload();await home();
  assert.equal(await page.evaluate(()=>window.passkeyChecks),1,'Reopening needs one passkey assertion');assert.equal(options,1);assert.equal(verifications,1);assert.equal(await page.locator('#pwa-cover').isVisible(),false);
 }
 await reopenOnline(); // Encrypted data + no server session: the former double-prompt path.
 fixture.setNow(fixture.now+8*86400000);await reopenOnline(); // Expired offline authorization renews with the same assertion.

 // Unlocking after inactivity also resets the dashboard's own inactivity clock.
 await page.evaluate(()=>{const now=Date.now;Date.now=()=>now()+3600001;});fixture.setNow(fixture.now+3600001);
 await page.locator('#pwa-cover:not([hidden]) .app-login-unlock').waitFor();await page.locator('.app-login-unlock').click();await home();await page.waitForTimeout(1200);
 assert.equal(await page.locator('.home-greeting').isVisible(),true,'A successful unlock must not immediately lock again');assert.equal(await page.evaluate(()=>window.passkeyChecks),2);

 // Dismissing automatic sign-in leaves this same screen, with no background retry.
 await page.evaluate(()=>{sessionStorage.setItem('test-dismiss-passkey','1');localStorage.setItem('mg_app_theme','black');});options=0;verifications=0;
 await page.reload();await page.locator('.app-login-unlock:not(:disabled)').waitFor();await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>window.passkeyChecks),1);assert.equal(options,1);assert.equal(verifications,0);assert.equal(await page.locator('.app-login-screen:visible').count(),1);assert.equal(await page.locator('.pwa-lock-card').count(),0);

 async function checkLayout(){
  const result=await page.evaluate(()=>{
   const screen=document.querySelector('.app-login-screen'),rect=node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,centerY:r.y+r.height/2};},style=node=>{const s=getComputedStyle(node);return {size:s.fontSize,color:s.color,borders:[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth]};};
   const logo=screen.querySelector('.monogram'),menu=screen.querySelector('summary svg'),unlock=screen.querySelector('.app-login-unlock'),help=screen.querySelector('.app-login-help'),footer=screen.querySelector('.app-contract-actions'),links=[...footer.querySelectorAll('a')],divider=getComputedStyle(footer,'::before');
   return {width:innerWidth,logo:rect(logo),menu:rect(menu),unlock:rect(unlock),help:rect(help),footer:rect(footer),links:links.map(rect),secondary:[help,...links].map(style),mask:getComputedStyle(logo).maskImage,divider:{left:divider.left,border:divider.borderLeftWidth},overflow:screen.scrollWidth>innerWidth};
  });
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1,`${a} should equal ${b}`);
  near(result.logo.x,result.width-result.menu.right);near(result.logo.centerY,result.menu.centerY);near(result.unlock.x,result.help.x);near(result.links[0].x,0);near(result.links[0].width,result.width/2);near(result.links[1].width,result.width/2);near(result.links[1].x,result.width/2);
  assert.equal(result.overflow,false);assert.ok(result.unlock.bottom<=result.help.y);assert.ok(result.help.bottom<=result.footer.y);assert.match(result.mask,/mg-monogram\.svg/);assert.equal(new Set(result.secondary.map(row=>row.size)).size,1,JSON.stringify(result.secondary));assert.equal(new Set(result.secondary.map(row=>row.color)).size,1,JSON.stringify(result.secondary));assert.ok(result.secondary.every(row=>row.borders.every(value=>value==='0px')),JSON.stringify(result.secondary));assert.equal(result.divider.border,'1px');near(parseFloat(result.divider.left),result.width/2);
 }
 await checkLayout();
 if(process.env.SCREENSHOT_DIR){await mkdir(process.env.SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'login-black.png')});}
 for(const viewport of [{width:320,height:568},{width:390,height:844},{width:430,height:932}]){await page.setViewportSize(viewport);await page.waitForTimeout(50);await checkLayout();}
 await page.setViewportSize({width:402,height:745});
 for(const theme of ['light','dark','system','black']){await page.locator('.app-unlock-menu summary').click();await page.locator('.app-unlock-options select').first().selectOption(theme);await page.locator('.app-unlock-menu summary').click();await checkLayout();}
 for(const language of ['fr','de','sr','en']){await page.locator('.app-unlock-menu summary').click();await page.locator('.app-unlock-options select').last().selectOption(language);await page.waitForFunction(value=>document.documentElement.lang===(value==='sr'?'sr-Latn':value),language);await page.locator('.app-language-overlay').waitFor({state:'hidden'});await checkLayout();assert.equal(await page.evaluate(()=>window.passkeyChecks),1,'Language changes must not restart sign-in');}
 await page.locator('.app-login-help').click();await page.getByRole('dialog').waitFor();assert.equal(await page.getByRole('dialog').getByRole('link',{name:'WhatsApp'}).getAttribute('href'),'https://wa.me/4915204380224');await page.getByRole('button',{name:'Close',exact:true}).click();
 assert.equal(await page.getByRole('link',{name:'Cancel contract',exact:true}).getAttribute('href'),'/cancel?lang=en');assert.equal(await page.getByRole('link',{name:'Withdraw from contract',exact:true}).getAttribute('href'),'/cancel?lang=en#withdraw');

 // A deliberate retry and rapid repeated taps still start one ceremony.
 await page.evaluate(()=>{sessionStorage.removeItem('test-dismiss-passkey');const button=document.querySelector('.app-login-unlock');button.click();button.click();});await home();assert.equal(await page.evaluate(()=>window.passkeyChecks),2);assert.equal(verifications,1);

 // A server rejection after user verification must not start another prompt.
 await page.route('**/client/auth-verify',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({code:'passkey_verification_failed'})}));options=0;verifications=0;await page.reload();await page.locator('[data-portal-error]').waitFor();await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>window.passkeyChecks),1);assert.equal(options,1);assert.equal(verifications,1);assert.equal(await page.locator('.app-login-screen:visible').count(),1);assert.equal(await page.locator('.app-login-unlock').isEnabled(),true);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,scenarios:['one automatic attempt','one online passkey with expired session and encrypted data','expired offline authorization renewal','unlock after inactivity resets both clocks','dismissed prompt has no retry loop','one login screen','SVG monogram','equal header margins and alignment','half-screen footer actions with only central divider','matching secondary type and color','four themes and languages','320–430px layouts','contact and contract actions','rapid taps use one ceremony','failed verification does not prompt again']},null,2));
}finally{await browser.close();await fixture.close();}
