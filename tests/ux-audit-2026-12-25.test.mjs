import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {activateReadyClients} from '../server/client-lifecycle.js';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {emptyPlan,normalisePlan,clone,uid} from '../assets/planner/model.js';
import {upgradeDay} from '../assets/planner/nutrition/core.js';
import {samePlan,planChangeCount} from '../assets/planner/publication-state.js';
import {onboardingState,adminUnits,saveAdminUnits,displayedWeight,recentViewLabel} from '../assets/admin/ux-state.js';
import {renderProgrammes} from '../assets/admin/workspace.js';
import {renderClientPlans} from '../assets/admin/plans.js';
import {renderSchedule} from '../assets/admin/records.js';
import {renderClientAccess} from '../assets/admin/access.js';
import {invoiceTable,clientPayments} from '../assets/admin/payments.js';
import {summariseInvoice} from '../server/billing-store.js';
import {createGuidePractice} from '../assets/planner/guide-practice.js';
import {createCheckinsClient} from '../assets/check-in/client.js';
import {templateDifferences} from '../assets/training/changes.js';
import {trainingReview} from '../assets/training/admin.js';
import {weeklyNutrition} from '../assets/planner/week.js';
import {uxTranslationRows} from '../assets/i18n/ux-copy.js';
import {setLanguage} from '../assets/i18n/core.js';
import {statusText} from '../assets/i18n/status.js';
import {notificationLabel} from '../assets/coaching/notification-model.js';

// All transports in this suite are in-memory fixtures. No remote site is used.
function environment(t){
 const dom=new JSDOM('<!doctype html><html lang="en"><head></head><body class="mg-workspace"><main id="portal"></main></body></html>',{url:'https://coaching.example/client',pretendToBeVisual:true}),w=dom.window;
 w.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(value=''){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'));};
 const values={window:w,document:w.document,Node:w.Node,Element:w.Element,HTMLElement:w.HTMLElement,Event:w.Event,CustomEvent:w.CustomEvent,FormData:w.FormData,navigator:w.navigator,location:w.location,localStorage:w.localStorage,sessionStorage:w.sessionStorage,MutationObserver:w.MutationObserver,getComputedStyle:w.getComputedStyle.bind(w),matchMedia:w.matchMedia,requestAnimationFrame:fn=>setTimeout(fn,0),cancelAnimationFrame:clearTimeout,CSS:{escape:x=>x},fetch:async()=>{throw new Error('No external network in UX tests');}};
 const previous=new Map(Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));for(const [key,value]of Object.entries(values))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});setLanguage('en');
 const cleanup=[];t.after(async()=>{for(const fn of cleanup.reverse())await fn();for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();dom.window.close();for(const [key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
 return {w,root:w.document.querySelector('#portal'),cleanup};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(fn){for(let i=0;i<120;i++){if(fn())return;await tick();}assert.fail('Expected local UI state did not appear');}
const trainingPlan=()=>normalisePlan({...emptyPlan('training'),title:'December programme',routines:[{id:'a',name:'Session A',exercises:[{id:'press',exerciseId:'press',name:'Chest Press',type:'weighted',setRows:[{id:'s1',weightKg:20,reps:8}]}]}]});
const version=plan=>({id:'v2',kind:plan.kind,title:plan.title,sequence:2,publishedAt:Date.now(),author:'Coach',plan});
function context(root,bootstrap){return {content:root,clients:[],billing:{accounts:[]},workspaceState:{},api:async action=>{assert.equal(action,'admin/plans/bootstrap');return clone(bootstrap);},refresh:async()=>{},flash(){},error(error){throw error;},go:async()=>{}};}

test('activation waits for the Berlin start date, with a signed contract and no billing or questionnaire requirement',async()=>{
 const f=intakeFixture(),inv=await f.invite();assert.equal((await f.api('submit',f.contract(inv.token))).status,201);const id=inv.invite.clientId;
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT count(*) n FROM onboarding_submissions WHERE kind=?1').bind('questionnaire').first()).n,0);
 const status=async()=>(await f.env.ONBOARDING_DB.prepare('SELECT status FROM coaching_clients WHERE id=?1').bind(id).first()).status;
 await activateReadyClients(f.env,Date.parse('2026-12-24T22:59:59Z'),id);assert.equal(await status(),'onboarding');
 await activateReadyClients(f.env,Date.parse('2026-12-24T23:00:00Z'),id);assert.equal(await status(),'active');
 assert.notEqual((await f.env.ONBOARDING_DB.prepare("SELECT payment_status FROM onboarding_submissions WHERE client_id=?1 AND kind='contract'").bind(id).first()).payment_status,'paid');
 f.env.ONBOARDING_DB.sqlite.close();
});
test('activation preserves manual overrides and required contract signatures',async()=>{
 const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));const id=inv.invite.clientId,stamp=Date.parse('2026-12-25T10:00Z');
 await f.env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='guardian_pending' WHERE client_id=?1").bind(id).run();assert.equal((await activateReadyClients(f.env,stamp,id)).length,0);
 await f.env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='complete_verified' WHERE client_id=?1").bind(id).run();await f.env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET lifecycle_override='onboarding' WHERE id=?1").bind(id).run();assert.equal((await activateReadyClients(f.env,stamp,id)).length,0);
 await f.env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET lifecycle_override=NULL WHERE id=?1').bind(id).run();assert.equal((await activateReadyClients(f.env,stamp,id)).length,1);f.env.ONBOARDING_DB.sqlite.close();
});
test('onboarding explanations use only contract conclusion and agreed start date',()=>{
 const client={id:'a',invites:[],contract:{contract_state:'complete'},coachingStart:'2026-12-25'};
 assert.equal(onboardingState(client,Date.parse('2026-12-24T23:00Z')).ready,true);
 assert.equal(onboardingState(client,Date.parse('2026-12-24T22:00Z')).label,'Starts 2026-12-25');
 assert.equal(onboardingState({...client,contract:null}).label,'Awaiting signed contract');
});
test('coach units persist independently from client units and never rewrite stored kilograms',t=>{
 const {w}=environment(t),client={preferences:{weightUnit:'kg'},valueKg:80};saveAdminUnits({weightUnit:'lb',massUnit:'oz'},w.localStorage);
 assert.equal(adminUnits(w.localStorage).weightUnit,'lb');assert.equal(displayedWeight(client.valueKg,adminUnits().weightUnit),176.37);assert.equal(client.valueKg,80);assert.equal(client.preferences.weightUnit,'kg');
 client.preferences.weightUnit='lb';saveAdminUnits({weightUnit:'kg'});assert.equal(client.preferences.weightUnit,'lb');assert.equal(adminUnits().weightUnit,'kg');
});
test('Programmes finds published titles and shows the version, publication and local draft',t=>{
 const {root,w}=environment(t),ctx=context(root,{});ctx.clients=[{id:'a',name:'Alex',email:'a@example.com',publishedPlans:[{kind:'training',title:'Programme remplacé',sequence:3,published_at:Date.now()}]}];ctx.planReviews=[];
 w.localStorage.setItem('mg_planner_draft_v1:a:training',JSON.stringify({plan:{kind:'training',title:'Next programme'}}));renderProgrammes(ctx);
 const search=root.querySelector('input');search.value='programme remplacé';search.dispatchEvent(new w.Event('input'));assert.equal(root.querySelectorAll('.audit-programme-matrix tbody tr').length,1);assert.match(root.textContent,/Programme remplacé · v3/);assert.match(root.textContent,/Draft: Next programme/);
 search.value='missing';search.dispatchEvent(new w.Event('input'));assert.match(root.textContent,/No matching plans/);
});
test('contextual versions show only their plan type and identify the current version',async t=>{
 const {root}=environment(t),plan=trainingPlan(),bootstrap={profile:{preferences:{language:'en'},guides:{}},versions:[version(plan),{...version(emptyPlan()),id:'nutrition',kind:'nutrition',title:'Nutrition-only title'}],templates:[],reviews:[]},ctx=context(root,bootstrap);
 await renderClientPlans(ctx,{id:'a',name:'Alex'},root,{kind:'training',tab:'versions'});assert.match(root.textContent,/December programme · v2 · Current/);assert.doesNotMatch(root.textContent,/Nutrition-only title/);
});
test('published editor recognizes identical content and blocks accidental duplicate publication',async t=>{
 const {root}=environment(t),plan=trainingPlan(),bootstrap={profile:{preferences:{language:'en'},guides:{}},versions:[version(plan)],templates:[],reviews:[]},ctx=context(root,bootstrap),messages=[];ctx.flash=text=>messages.push(text);
 await renderClientPlans(ctx,{id:'a',name:'Alex'},root,{kind:'training'});assert.match(root.querySelector('.planner-local-status').textContent,/Identical to published version v2/);
 const publish=[...root.querySelectorAll('button')].find(row=>row.textContent==='Publish plan');assert.equal(publish.disabled,true);publish.click();await tick();assert.equal(messages.length,0);assert.equal(document.querySelectorAll('dialog[open]').length,0);
});
test('content comparison handles object key order and detects a one-repetition change',()=>{
 const before=trainingPlan(),after=clone(before);assert.equal(samePlan(before,Object.fromEntries(Object.entries(after).reverse())),true);after.routines[0].exercises[0].setRows[0].reps=7;assert.equal(samePlan(before,after),false);assert.equal(planChangeCount(before,after),1);
 const changes=templateDifferences(before.routines[0],after.routines[0]);assert.deepEqual(changes,[{exercise:'Chest Press',set:1,key:'reps',before:8,after:7}]);
});
test('a selected training request opens its comparison directly with a focused summary and decisions',async t=>{
 const {root}=environment(t),original=trainingPlan().routines[0],proposal=clone(original);proposal.exercises[0].setRows[0].reps=7;
 const request={id:'r',status:'pending',source:{id:'a',templateVersion:1},original,proposal,note:'Example'},api=async action=>{assert.equal(action,'training-state');return {sessions:[],legacy:[],settings:{},requests:[request],coachTemplates:[{id:'a',templateVersion:1,template:original}],exercises:[]};};
 const pending=trainingReview({api,root,requestId:'r',initialTab:'requests'});await until(()=>document.querySelector('.training-change-summary'));const dialog=document.querySelector('dialog');assert.match(dialog.querySelector('.training-change-summary').textContent,/Chest Press · Set 1 · Reps: 8 → 7/);assert.ok([...dialog.querySelectorAll('button')].some(row=>row.textContent==='Publish revised template'));dialog.close();await pending;
});
test('saved in-progress foods have provisional totals while confirmed averages remain unchanged',async t=>{
 const {root}=environment(t),f=intakeFixture(),inv=await f.invite(),id=inv.invite.clientId,meal={id:'meal',name:'Breakfast',ingredients:[{id:'oats',food:{id:'oats',name:'Oats',nutrients:{kcal:370,protein:13,carbs:60,fat:7}},quantity:100,unit:'g'}]},day=upgradeDay({date:'2026-12-25',nutritionVersion:2,source:{type:'diary'},meals:[meal],foodConfirmed:false,supplementEntries:[],revision:1});
 await f.env.ONBOARDING_DB.prepare("INSERT INTO planner_diaries(client_id,date,snapshot,revision,updated_at,updated_by) VALUES(?1,?2,?3,1,?4,'Client')").bind(id,day.date,JSON.stringify(day),f.now).run();const result=await f.api('admin/plans/week',{clientId:id,start:day.date,end:day.date},true);assert.equal(result.status,200,JSON.stringify(result));const item=result.body.days[0];assert.equal(item.progress,'in-progress');assert.equal(item.savedEntries,1);assert.equal(item.provisionalTotals.kcal.value,370);assert.equal(item.totals,null);assert.equal(result.body.daysWithEntries,0);root.append(weeklyNutrition(result.body));assert.match(root.textContent,/In progress — 1 foods saved/);assert.match(root.textContent,/370/);f.env.ONBOARDING_DB.sqlite.close();
});
test('feedback practice provides a reviewed submission and opens feedback ahead of the answers',async t=>{
 const {root,cleanup}=environment(t),practice=createGuidePractice({feedbackReady:true}),controller=createCheckinsClient({api:practice.request,getData:()=>practice.data});cleanup.push(()=>controller.dispose());cleanup.push(()=>practice.dispose());
 await controller.mount(root);const button=[...root.querySelectorAll('button')].find(row=>row.textContent==='View feedback');assert.ok(button);button.click();await until(()=>root.querySelector('.checkin-feedback'));const feedback=root.querySelector('.checkin-feedback'),form=root.querySelector('form');assert.ok(feedback.compareDocumentPosition(form)&4);assert.match(feedback.textContent,/Practice feedback/);
});
test('schedule cells omit missing optional text',async t=>{
 const {root}=environment(t),ctx=context(root,{}),workout={template:{name:'Session A'}};ctx.api=async action=>action.endsWith('bootstrap')?{profile:{},versions:[]}:{days:[{date:'2026-12-25',workouts:[workout]}],calendar:{state:{actions:[]}}};
 await renderSchedule(ctx,{id:'a'},root);assert.match(root.querySelector('.daycell').textContent,/Session A/);assert.doesNotMatch(root.textContent,/null/);
});
test('global invoices expose a linked client and number/client search',t=>{
 const {root,w}=environment(t),route=[],ctx={clients:[{id:'a',name:'Alex',email:'a@example.com'}],billing:{accounts:[{client_id:'a',customer_id:'cus_a'}]},go:value=>route.push(value)},invoice=summariseInvoice({id:'in_a',number:'INV-123',customer:'cus_a',total:20000,amount_remaining:0,status:'paid',created:1798000000});
 root.append(invoiceTable(ctx,[invoice]));assert.equal(root.querySelector('th').textContent,'Client');const client=[...root.querySelectorAll('button')].find(row=>row.textContent==='Alex');assert.ok(client);client.click();assert.deepEqual(route[0],{view:'client',id:'a',tab:'payments'});const search=root.querySelector('input');search.value='alex';search.dispatchEvent(new w.Event('input'));assert.match(root.textContent,/INV-123/);
});
test('new copy preserves interpolation tokens in all four languages and recent destinations translate live',t=>{
 environment(t);for(const row of uxTranslationRows){assert.equal(row.length,4);const tokens=value=>(value.match(/\{\w+\}/g)||[]).sort();for(const text of row){assert.ok(text.trim());assert.deepEqual(tokens(text),tokens(row[0]),row[0]);}}
 setLanguage('fr');assert.equal(statusText('approved','fr'),'Accepté');assert.equal(notificationLabel('fr','current'),'Ouvrir le plan actuel');assert.equal(recentViewLabel({tab:'payments'},{name:'Alex'}),'Alex · Facturation');setLanguage('de');assert.equal(notificationLabel('de','current'),'Aktuellen Plan öffnen');
});


test('configured access shows device management and refreshes client units without changing coach units',async t=>{
 const {root}=environment(t),client={id:'a',whatsapp_phone:'+491234567890',whatsapp_verified_phone:'+491234567890',whatsapp_verified_at:1,portalSetups:[]};let refresh,current={profile:{enabled:true,revision:1,preferences:{language:'en',massUnit:'g',weightUnit:'kg'},guides:{}}};
 const ctx={workspaceState:{},workspaceRecords:{},onRefresh:fn=>refresh=fn,api:async action=>action.endsWith('devices')?{devices:[]}:action.endsWith('passkeys')?{passkeys:[{id:'p',label:'Phone',created_at:1,last_used_at:2}]}:action.endsWith('bootstrap')?clone(current):{checks:[]},error:error=>{throw error;}};
 renderClientAccess(ctx,client,root,clone(current));await until(()=>root.textContent.includes('Access configured'));assert.equal(root.querySelector('.access-progress').hidden,true);assert.ok(root.querySelector('.access-reinstallation'));assert.equal(adminUnits().weightUnit,'kg');
 current.profile.preferences.weightUnit='lb';current.profile.revision=2;await refresh({clients:[client]});await tick();const selected=[...root.querySelectorAll('select')].find(select=>select.getAttribute('aria-label')==='Client training weight units');assert.equal(selected.value,'lb');assert.equal(adminUnits().weightUnit,'kg');
});
test('pause preview shows exact support dates and Modify dates retains values without confirming billing',async t=>{
 const {root}=environment(t),client={id:'a',name:'Alex'},calls=[],data={account:{status:'active',coaching_start:'2026-12-25'},invoices:[],pauses:[],prices:[],operations:[]};let forms=0,previewText='',error=null;
 const ctx={content:root,clients:[client],billing:{accounts:[]},api:async(action,body)=>{calls.push(action);if(action==='admin/billing/client')return data;if(action==='admin/referrals/client')return {balance:0,history:[],awards:[],url:'https://coaching.example/referral',settings:{enabled:false}};if(action==='admin/billing/preview')return {token:'preview',preview:{pause:{periods:[{periodStart:'2027-01-09',periodEnd:'2027-02-08',amount:10000}],totalCredit:10000}}};throw new Error('Unexpected mocked API action '+action);},error:value=>{error=value;},dialog:async(title,description,fields)=>{forms++;if(forms===1)return {start:'2027-01-16',end:'2027-01-31',note:'Agreed'};assert.equal(fields.find(field=>field.name==='start').value,'2027-01-16');assert.equal(fields.find(field=>field.name==='end').value,'2027-01-31');return null;},confirmPanel:async(title,details)=>{const dialog=document.createElement('dialog');dialog.append(details);root.append(dialog);dialog.showModal();previewText=details.textContent;const closed=new Promise(resolve=>dialog.addEventListener('close',()=>resolve(false),{once:true}));queueMicrotask(()=>[...dialog.querySelectorAll('button')].find(button=>button.textContent==='Modify dates').click());return closed;},refresh:async()=>{},flash(){}};
 await clientPayments(ctx,client,root);const schedule=[...root.querySelectorAll('button')].find(button=>button.textContent==='Schedule pause');assert.ok(schedule);schedule.click();await until(()=>forms===2||error);if(error)throw error;assert.match(previewText,/Alex/);assert.match(previewText,/16/);assert.match(previewText,/31/);assert.match(previewText,/16 days/);assert.match(previewText,/Support resumes/);assert.ok(!calls.includes('admin/billing/confirm'));
});
