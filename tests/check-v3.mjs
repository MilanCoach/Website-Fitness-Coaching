import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';
import {CATALOGUE} from '../assets/training/catalogue.js';
import {template,startWorkout,id} from '../assets/training/model.js';
import {emptyPlan} from '../assets/planner/model.js';
const lang=process.env.LANG_UI||'en',width=Number(process.env.WIDTH||390);
const fixture=await plannerBrowserFixture({pwa:true}),output=path.resolve('../training-v3-qa');await mkdir(output,{recursive:true});
const find=name=>CATALOGUE.find(row=>row.name===name),exercise=(name,sets=3)=>({...find(name),setRows:Array.from({length:sets},()=>({id:id(),reps:10,...(find(name).type==='weighted'?{weightKg:40}:{})}))});
const previous=await fixture.planner.store.latest(fixture.env,fixture.clientId,'training'),plan=emptyPlan('training');plan.title='Hypertrophy · Push / Pull / Legs';plan.instructions='Hidden programme instructions';plan.routines=[template({id:'push',name:'Push',cardio:{minutes:20,bpmMin:120,bpmMax:135,activity:'Walking'},exercises:[exercise('Bench press (barbell)'),exercise('Push-up',2),exercise('Chest fly (machine)',2),exercise('Lateral raise (dumbbell)'),exercise('Triceps pushdown'),exercise('Cable fly')]}),template({id:'pull',name:'Pull',exercises:[exercise('Lat pulldown'),exercise('Seated cable row'),exercise('Reverse fly'),exercise('Biceps curl (dumbbell)')]}),template({id:'legs',name:'Legs',exercises:[exercise('Hack squat'),exercise('Leg curl (lying)'),exercise('Leg extension'),exercise('Calf raise (standing)'),exercise('Hip thrust')]})];
plan.routines[0].exercises[0].notes.coach='Keep a steady tempo.';
await fixture.planner.store.publish(fixture.env,{clientId:fixture.clientId,baseVersionId:previous.id,plan,requestId:id()},'Coach',fixture.origin);
const profile=await fixture.planner.store.profile(fixture.env,fixture.clientId);await fixture.planner.store.saveProfile(fixture.env,fixture.clientId,{...profile,preferences:{...profile.preferences,language:lang,exerciseLanguage:lang,homeSchedule:{cardio:{weeklyMinutes:150,bpmMin:120,bpmMax:135},workouts:[{templateId:'push',weekdays:[new Date().getDay()]}]}}},'Coach',{admin:true});
const historical=startWorkout(null,[],Date.now()-3600000);historical.name='Previous bench';historical.exercises=template({exercises:[exercise('Bench press (barbell)')]}).exercises;historical.exercises[0].setRows[0]={...historical.exercises[0].setRows[0],weightKg:67.5,reps:12,completed:true};historical.status='complete';historical.durationSeconds=1200;historical.completedAt=Date.now()-2400000;await fixture.planner.training.save(fixture.env,fixture.clientId,{kind:'session',id:historical.id,value:historical,revision:0,operationId:id()},'client:'+fixture.clientId);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']}),context=await browser.newContext({viewport:{width,height:width<360?620:820},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',isMobile:true,hasTouch:true,acceptDownloads:true,colorScheme:'dark'}),page=await context.newPage(),errors=[];page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));
const close=()=>page.locator('dialog[open]').last().locator('.planner-dialog-head .button').click();
try{
 const cdp=await context.newCDPSession(page);await cdp.send('WebAuthn.enable');await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',ctap2Version:'ctap2_1',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true,hasPrf:true}});
 await page.goto(fixture.invitation.url);await page.getByLabel('Setup code',{exact:true}).fill(fixture.invitation.code);await page.getByRole('button',{name:'Create passkey',exact:true}).click();await page.locator('.home-greeting').waitFor();await page.locator('.app-guide-begin').click();await page.locator('.guide-welcome-skip').click();await page.locator('.portal-nav button').nth(2).click();await page.locator('.training-template-name').first().waitFor();console.log(await page.locator('.training-top').innerText());
const grab=async name=>{await page.waitForTimeout(320);await page.screenshot({path:path.join(output,lang+'-'+width+'-'+name+'.png')});const clipped=await page.evaluate(()=>[...document.querySelectorAll('button,h1,h2,input,dialog,.strong-set-head>*,.strong-tabs>*')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).slice(0,8).map(n=>[n.className,n.innerText?.slice(0,30),n.clientWidth,n.scrollWidth]))
 assert.deepEqual(clipped,[],name+' · clipped content: '+JSON.stringify(clipped))
 if(['menu','folder','card','exmenu','set','title','session'].includes(name)){
  const menu=page.locator('dialog.strong-popover[open]');
  assert.ok(await menu.locator('button.training-action').count())
  assert.equal(await menu.locator('button.training-action:not(:has(svg))').count(),0)
  const r=await menu.boundingBox()
  assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=width&&r.y+r.height<=page.viewportSize().height)
 }
 console.log(name)
}
await grab('home')
const tap=async selector=>page.locator(selector).first().click({timeout:6000})
await tap('.training-top .training-icon');await grab('menu');await page.mouse.click(4,4);await page.locator('dialog.strong-popover').waitFor({state:'detached'})
await tap('[data-folder-menu]');await grab('folder');await page.keyboard.press('Escape');await tap('.training-template-name');await grab('preview');assert.equal(await page.locator('.strong-preview-list details').count(),1);await close()
await tap('[data-template-menu]');await grab('card');await tap('dialog .training-action');await grab('edit');assert.equal(await page.locator('.portal-nav').isVisible(),false);await tap('.strong-template-editor .training-exercise-heading .training-icon');await grab('exmenu')
const esc=()=>page.keyboard.press('Escape')
await esc();await tap('.training-set-number');await grab('set');await esc();await tap('.strong-template-title .training-icon');await grab('title');await esc();await tap('.training-exercise-name');await grab('stats');await tap('[data-tab=charts]');await grab('charts');await tap('.strong-chart-card');await grab('zoom');await esc();await tap('[data-tab=records]');await grab('records');await tap('[data-tab=history]');await tap('.strong-month-controls button:nth-child(2)');await grab('calendar');await esc();await esc()
await tap('.training-add-exercise');await grab('lib');await esc()
await tap('.strong-editor-header .training-icon');await page.locator('.strong-template-preview').waitFor();await close()
await tap('.strong-cardio-plan-card');await grab('cardio');await esc();await tap('.strong-cardio-section>.training-row>button');await grab('form');await esc()
await tap('.strong-programme-start');await page.locator('.training-workout-sheet').waitFor();await grab('workout');await tap('.training-workout-title .training-icon');await grab('session');
await page.locator('.strong-popover .training-action').nth(1).click()
const noteDialog=page.locator('dialog.planner-dialog[open]').last()
await noteDialog.locator('textarea').fill('Tempo 3-1-2')
await noteDialog.locator('.training-action').click()
const note=page.locator('.training-workout-sheet .strong-template-note')
await note.waitFor()
const box=await note.boundingBox()
await page.mouse.move(box.x+box.width-10,box.y+box.height/2)
await page.mouse.down()
await page.mouse.move(box.x+15,box.y+box.height/2,{steps:12})
await page.mouse.up()
await page.locator('.training-workout-sheet .training-undo-notice button').click()
assert.equal(await note.innerText(),'Tempo 3-1-2')

const rows=page.locator('.training-workout-sheet .strong-set-line'),before=await rows.count();await tap('.training-workout-sheet .training-set-number');await tap('.strong-popover .strong-danger');assert.equal(await rows.count(),before-1);await tap('.training-workout-sheet .training-undo-notice button');assert.equal(await rows.count(),before);
await tap('.training-sheet-handle');await grab('mini')
await tap('.training-minimized');await tap('.training-session-controls .training-primary');await tap('dialog.planner-dialog .training-action');await page.locator('.strong-celebration').waitFor();await grab('summary');assert.equal(await page.locator('.strong-celebration .strong-workout-note').inputValue(),'Tempo 3-1-2');assert.equal(await page.locator('.strong-celebration .strong-workout-note').count(),1);await esc()
await tap('.training-top .training-icon');await tap('[data-guide=training-history]');await grab('history')
assert.deepEqual(errors,[])
}finally{console.log(errors);await browser.close();await fixture.close()}
