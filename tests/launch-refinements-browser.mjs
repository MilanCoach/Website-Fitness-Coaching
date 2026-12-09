import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';
import {random} from '../server/onboarding-core.js';

const f=await plannerBrowserFixture({intake:true}),browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),errors=[],output=new URL('../../launch-qa/',import.meta.url).pathname;
await mkdir(output,{recursive:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
try{
 f.options.realPDF=true;
 const questionnaire=await f.api('submit',{token:f.intakeLinks.questionnaire,attempt:random(),answers:{goals:'Improve strength'},accurate:true,attachments:[]});assert.equal(questionnaire.status,201,JSON.stringify(questionnaire));
 const login=await context.request.post(f.origin+'/api/onboarding/admin/login',{headers:{Origin:f.origin},data:{password:f.env.ONBOARDING_ADMIN_PASSWORD}});assert.equal(login.status(),200);
 await page.goto(f.origin+'/admin');await page.getByRole('heading',{name:'Home',exact:true}).waitFor();await page.getByRole('heading',{name:'To Do',exact:true}).waitFor();
 await page.getByRole('tab',{name:'Questionnaires to review (1)',exact:true}).click();await page.locator('.workflow-summary').getByRole('button',{name:'View document',exact:true}).click();await page.locator('.document-preview-frame').waitFor();
 await page.getByRole('dialog').getByRole('button',{name:'Mark reviewed',exact:true}).click();await page.getByRole('tab',{name:'Questionnaires to review (0)',exact:true}).waitFor();
 await page.getByRole('tab',{name:'Training plans (1)',exact:true}).click();await page.locator('.workflow-summary').getByRole('button',{name:'Create plan',exact:true}).click();
 await page.getByText('Training plan',{exact:true}).first().waitFor();assert.equal(await page.locator('.planner-tabs .selected').first().textContent(),'Training');
 await page.locator('.management-wordmark').click();await page.getByRole('heading',{name:'Home',exact:true}).waitFor();await page.screenshot({path:output+'admin-home.png',fullPage:true});
 await page.locator('.management-sidebar').getByRole('button',{name:'Payments',exact:true}).click();await page.getByLabel('Reporting month',{exact:true}).click();await page.getByRole('heading',{name:'Choose month',exact:true}).waitFor();await page.getByRole('button',{name:'Return',exact:true}).click();await fits();
 const mobile=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),client=await mobile.newPage();client.on('pageerror',error=>errors.push(error.message));
 const cdp=await mobile.newCDPSession(client);await cdp.send('WebAuthn.enable');await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await client.goto(f.invitation.url);await client.getByLabel('Setup code',{exact:true}).fill(f.invitation.code);await client.getByRole('button',{name:'Create passkey',exact:true}).click();await client.getByRole('heading',{name:/^Welcome/}).waitFor();await client.getByRole('button',{name:'Nutrition',exact:true}).click();await client.getByLabel('Quantity of Oats',{exact:true}).fill('100');
 const note=client.getByLabel('Note for Oats with banana · Ingredient changed',{exact:true});await note.fill('I am hungry after breakfast.');await client.getByText('Saved to your personal copy.',{exact:true}).waitFor();
 await client.getByRole('button',{name:'Ask for a change',exact:true}).click();await client.getByLabel('Note for your coach',{exact:true}).fill('Please review my breakfast.');await client.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();await client.getByText('Your coach can now review your changes.',{exact:true}).waitFor();
 assert.equal((await f.planner.diary.personalPlan(f.env,f.clientId)).plan.changeNotes['ingredient:oats-meal:oats'],'I am hungry after breakfast.');assert.equal(await client.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await client.screenshot({path:output+'client-change-notes.png',fullPage:true});
 await page.goto(f.origin+'/admin#view=client&id='+f.clientId+'&tab=plans&planTab=requests');await page.getByRole('button',{name:'Compare',exact:true}).click();await page.getByRole('dialog').getByText('I am hungry after breakfast.',{exact:true}).waitFor();await page.screenshot({path:output+'coach-change-review.png',fullPage:true});await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
 await page.goto(f.origin+'/');await page.evaluate(()=>document.fonts.ready);await page.locator('.coaching-pricing').screenshot({path:output+'pricing.png'});await page.evaluate(()=>scrollTo(0,0));await page.evaluate(()=>scrollTo(0,10));await page.waitForFunction(()=>document.querySelector('.hero-peek-clip').style.getPropertyValue('--hero-peek-shift')==='10px');
 await page.setViewportSize({width:320,height:844});await page.goto(f.origin+'/cancel');await page.getByRole('radio',{name:'Ordinary',exact:true}).waitFor();assert.equal(await page.getByRole('radio',{name:'Ordinary',exact:true}).isChecked(),true);assert.equal(await page.locator('option[value=withdrawal]').count(),0);assert.equal(await page.locator('.topbar .brand').getAttribute('href'),'/client');await fits();await page.screenshot({path:output+'cancellation-320.png',fullPage:true});
 await page.getByRole('radio',{name:'Extraordinary',exact:true}).locator('..').click();await page.getByLabel('Reason for extraordinary cancellation',{exact:true}).waitFor();
 await page.goto(f.origin+'/cancel#withdraw');await page.getByRole('button',{name:'Withdraw now',exact:true}).waitFor();assert.equal(await page.getByRole('radio').count(),0);await fits();
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,screenshots:output,checks:['Admin To Do categories and private PDF review','Training task opens the training editor','Management logo returns Home','Calendar opens from its input','Real WebAuthn and saved per-change notes','Coach comparison shows the client note','Hero arrow clips pixel for pixel','Separate mobile cancellation and withdrawal forms']}));
}catch(error){await page.screenshot({path:output+'failure.png',fullPage:true}).catch(()=>{});throw error;}finally{await browser.close();await f.close();}
