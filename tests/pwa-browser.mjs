import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';
const fixture=await plannerBrowserFixture({pwa:true}),browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']}),errors=[];
try{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',ctap2Version:'ctap2_1',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true,hasPrf:true}});
 await page.goto(fixture.invitation.url);await page.getByLabel('Setup code',{exact:true}).fill(fixture.invitation.code);await page.getByRole('button',{name:'Create passkey',exact:true}).click();await page.getByRole('heading',{name:/^Welcome/}).waitFor();
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
 await page.getByRole('button',{name:'Enable offline access',exact:true}).click();await page.getByRole('heading',{name:'Test offline unlocking',exact:true}).waitFor();
 await context.setOffline(true);await page.getByRole('button',{name:'Test while offline',exact:true}).click();await page.getByRole('heading',{name:'Offline unlock passed',exact:true}).waitFor();await page.getByRole('button',{name:'Continue',exact:true}).click();
 await context.setOffline(false);await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Download / refresh plans',exact:true}).click();await page.getByText('Plans downloaded for offline use.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Nutrition',exact:true}).click();await page.getByLabel('Quantity of Oats',{exact:true}).waitFor();
 await context.setOffline(true);await page.getByLabel('Quantity of Oats',{exact:true}).fill('145');await page.getByText('Saved on this device · waiting to sync',{exact:true}).waitFor();
 await page.reload();await page.getByRole('button',{name:'Unlock with your passkey',exact:true}).click();await page.getByRole('heading',{name:/^Welcome/}).waitFor();await page.getByRole('button',{name:'Nutrition',exact:true}).click();await page.getByLabel('Quantity of Oats',{exact:true}).waitFor();assert.equal(await page.getByLabel('Quantity of Oats',{exact:true}).inputValue(),'145');
 await page.getByRole('button',{name:'Training',exact:true}).click();await page.getByRole('heading',{name:'Training instructions',exact:true}).waitFor();assert.equal(await page.locator('html').evaluate(html=>html.scrollWidth>innerWidth),false);
 await context.setOffline(false);await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Sync now',exact:true}).click();await page.getByText('Up to date',{exact:true}).waitFor();assert.equal((await fixture.planner.diary.personalPlan(fixture.env,fixture.clientId)).plan.meals[0].ingredients[0].quantity,145);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,scenarios:['PRF-capable WebAuthn registration','airplane-mode test','service-worker app shell','encrypted plans after offline reload','mandatory unlock after termination','offline nutrition edit survives reload','offline training view','authorized synchronization','mobile layout']},null,2));
}finally{await browser.close();await fixture.close();}
