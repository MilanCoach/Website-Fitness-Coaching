import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';

const fixture=await plannerBrowserFixture({pwa:true});
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const context=await browser.newContext({viewport:{width:1280,height:1000}}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
 const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await page.goto(fixture.invitation.url);
 const app=page.frameLocator('#mg-desktop-app');
 await app.getByLabel('Setup code',{exact:true}).fill(fixture.invitation.code);
 await app.getByRole('button',{name:'Create passkey',exact:true}).click();
 await app.locator('.home-greeting').waitFor();
 await app.locator('.app-guide-begin').click();await app.locator('.guide-welcome-skip').click();
 assert.equal(new URL(page.url()).hash,'');
 assert.deepEqual(await app.locator('html').evaluate(()=>({width:innerWidth,height:innerHeight})),{width:390,height:844});
 assert.equal(await app.locator('iframe#mg-desktop-app').count(),0);
 const navigate=async name=>{await app.locator('.portal-nav').getByRole('button',{name,exact:true}).click();await app.locator('.portal-transition').waitFor({state:'hidden'});};
 const logOut=async()=>{await app.locator('.portal-nav button').first().click();await app.locator('.portal-transition').waitFor({state:'hidden'});await app.locator('.home-menu-button').click();await app.getByRole('menuitem',{name:'Settings',exact:true}).click();await app.locator('.app-sign-out').click();await app.locator('.app-login-unlock').waitFor({state:'visible'});};
 await navigate('Training');await app.locator('.training-template-area').first().waitFor();
 await navigate('Nutrition');await app.locator('.nut-meal-name').first().click();
 const saving=page.waitForResponse(response=>response.url().endsWith('/api/onboarding/client/day-save')&&response.request().method()==='POST'&&response.ok());
 await app.getByLabel('Quantity of Oats',{exact:true}).fill('95');await app.locator('.nut-back').click();await saving;
 const date=await app.locator('html').evaluate(()=>new Date().toLocaleDateString('sv-SE'));
 assert.equal((await fixture.planner.diary.getDay(fixture.env,fixture.clientId,date)).meals[0].ingredients[0].quantity,95);
 await page.reload();await app.locator('.home-greeting').waitFor();
 await navigate('Nutrition');await app.locator('.nut-meal-name').first().click();assert.equal(await app.getByLabel('Quantity of Oats',{exact:true}).inputValue(),'95');
 await logOut();await app.locator('.app-login-unlock').click();await app.locator('.home-greeting').waitFor();
 await page.setViewportSize({width:360,height:780});
 assert.equal(await app.locator('html').evaluate(()=>innerWidth),360);
 assert.equal(await app.locator('html').evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.setViewportSize({width:1280,height:500});assert.equal(await app.locator('html').evaluate(()=>innerHeight),500);
 // Contract pages leave the frame so their independent framing policy is honored.
 await logOut();await app.getByRole('link',{name:'Cancel contract'}).click();await page.waitForURL(fixture.env.DOMAIN_PUBLIC_ORIGIN+'/cancel?lang=en');
 assert.equal(await page.locator('#mg-desktop-app').count(),0);
 const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}),phonePage=await phone.newPage();
 await phonePage.goto(fixture.origin);await phonePage.locator('.app-login-unlock').waitFor();assert.equal(await phonePage.locator('#mg-desktop-app').count(),0);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({ok:true,scenarios:['ordinary desktop user agent','phone-sized viewport','passkey registration and sign-in','setup link consumed in host','training navigation','nutrition save and reload','short and narrow desktop windows','contract navigation','phone remains full-screen']},null,2));
}finally{await browser.close();await fixture.close();}
