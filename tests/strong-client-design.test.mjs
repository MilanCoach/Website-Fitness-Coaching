import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {emptyPlan} from '../assets/planner/model.js';
import {template,id,copy,startWorkout,trainingSettings} from '../assets/training/model.js';
import {nextWorkout,nextCardio,plannedOccurrenceComplete,workoutDecision} from '../assets/training/programme.js';
import {cardioEntries,cardioMinutes,localDay} from '../assets/planner/home-model.js';
import {createTrainingClient} from '../assets/training/client.js';
import {createGuidePractice} from '../assets/planner/guide-practice.js';
import {trainingDesignTranslations} from '../assets/training/design-copy.js';
import {swipeCommitted} from '../assets/training/gestures.js';

const routine=(key='upper-a')=>template({id:key,name:key,notes:{coach:'Coach instruction'},cardio:{minutes:25,bpmMin:120,bpmMax:135,activity:'Bike'},exercises:[{id:'press',exerciseId:'mg:bench-press-barbell',name:'Bench press (barbell)',type:'weighted',notes:{coach:'Keep the original instruction'},restSeconds:90,setRows:[{id:'s1',weightKg:50,reps:8}]}]});
const rotationState=()=>({coachTemplates:['upper-a','lower-a','upper-b','lower-b'].map(key=>({id:key,kind:'coach',template:routine(key)})),sessions:[],cardioLogs:[]});
const complete=(entry,at=Date.now())=>{const value=startWorkout(entry,[],at-60000);value.status='complete';value.completedAt=at;value.durationSeconds=60;value.exercises[0].setRows[0].completed=true;return value;};
function fixture(){const f=intakeFixture();f.env.ONBOARDING_DB.sqlite.exec("INSERT INTO coaching_clients(id,name,email,status,created_at,updated_at) VALUES ('client-a','Alex','alex@example.com','active',1,1),('client-b','Other','other@example.com','active',1,1)");return {...f,service:createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF test')})};}
const save=(f,kind,value,extra={})=>f.service.training.save(f.env,'client-a',{kind,id:value.id,value,revision:value.revision||0,operationId:id(),...extra},'client:client-a');
async function prescribed(f){const plan=emptyPlan('training');plan.routines=[routine(),routine('lower-b')];await f.service.store.publish(f.env,{clientId:'client-a',plan,requestId:id()},'Coach','https://example.com');return (await f.service.training.state(f.env,'client-a')).coachTemplates[0];}

test('rotation follows completed order and preserves the pending workout after an explicit keep decision',()=>{
 const state=rotationState(),preferences={homeSchedule:{trainingMode:'rotation'}},upperB=state.coachTemplates[2];state.sessions.push(complete(upperB,100000));assert.equal(nextWorkout(state,preferences).id,'lower-b');
 const other=complete(state.coachTemplates[0],200000);other.programmeDecision=workoutDecision(nextWorkout(state,preferences),state.coachTemplates[0],false);state.sessions.push(other);assert.equal(nextWorkout(state,preferences).id,'lower-b');
 other.programmeDecision=workoutDecision(nextWorkout(state,preferences),state.coachTemplates[0],true);assert.equal(nextWorkout(state,preferences).id,'lower-a');other.deleted=true;assert.equal(nextWorkout(state,preferences).id,'lower-b');
});
test('dated next workout uses the effective server calendar and supports replacing one occurrence',()=>{
 const state=rotationState(),date='2026-12-27',future={...state.coachTemplates[1],date:'2026-12-29',sourceDate:'2026-12-28'},today={...state.coachTemplates[0],date},status={schedule:{trainingMode:'calendar'},workouts:[today],upcoming:[future]},now=new Date(date+'T12:00');
 assert.equal(nextWorkout(state,{},status,now).id,today.id);const other=complete(state.coachTemplates[2]);other.date=date;other.programmeDecision=workoutDecision({...today,mode:'calendar'},state.coachTemplates[2],false);state.sessions.push(other);assert.equal(plannedOccurrenceComplete(state,today),false);
 other.programmeDecision.advance=true;assert.equal(nextWorkout(state,{},status,now).date,'2026-12-29');assert.equal(nextWorkout(state,{},status,new Date('2026-12-28T12:00')).sourceDate,'2026-12-28');
});
test('cardio advances independently and completing strength does not invent a cardio completion',()=>{
 const state=rotationState(),date='2026-12-27',entry={...state.coachTemplates[0],date},status={schedule:{trainingMode:'calendar'},workouts:[entry],upcoming:[]},now=new Date(date+'T12:00'),session=complete(entry);session.date=date;state.sessions.push(session);
 assert.equal(nextWorkout(state,{},status,now),null);assert.equal(nextCardio(state,{},status,now).templateId,entry.id);
 session.cardioEntries=[{id:'linked',minutes:25,date,recordedAt:now.getTime(),prescription:{mode:'calendar',templateId:entry.id,date}}];assert.equal(nextCardio(state,{},status,now),null);assert.equal(cardioEntries(state).length,1);assert.equal(cardioMinutes({...state,cardioLogs:cardioEntries(state)},now),25);
});
test('empty folders, order and collapsed state survive a real server reload without a migration',async()=>{
 const f=fixture(),settings=await save(f,'settings',{id:'settings',folders:[{id:'folder-a',name:'A',collapsed:true},{id:'folder-b',name:'B'}],folderOrder:['folder:folder-b','coach','folder:folder-a','personal'],defaultRestSeconds:105});
 const state=await f.service.training.state(f.env,'client-a');assert.equal(state.settings.folders.length,2);assert.equal(state.settings.folders[0].collapsed,true);assert.equal(state.settings.folderOrder[0],'folder:folder-b');assert.equal(state.templates.length,0);assert.equal(state.settings.defaultRestSeconds,105);
 assert.equal(await f.service.training.item(f.env,'client-b','settings','settings'),null);assert.throws(()=>trainingSettings({folders:[{id:'x',name:'A'},{id:'x',name:'B'}]}));assert.equal(settings.revision,1);
});
test('a coach-to-personal copy preserves the coach original and a later folder move retains the personal identity',async()=>{
 const f=fixture(),entry=await prescribed(f),personal=await save(f,'template',{...copy(entry.template),id:'my-copy',folder:'folder-a',origin:{id:entry.id,versionId:entry.versionId}}),moved=await save(f,'template',{...personal,folder:'folder-b'}),state=await f.service.training.state(f.env,'client-a');
 assert.equal(state.coachTemplates.find(row=>row.id===entry.id).template.folder,'');assert.equal(state.templates.length,1);assert.equal(state.templates[0].id,personal.id);assert.equal(moved.folder,'folder-b');assert.equal(moved.origin.id,entry.id);assert.equal(moved.exercises[0].notes.coach,'Keep the original instruction');
});
test('linked cardio is saved with the workout, becomes visible only after completion, and never doubles in history or totals',async()=>{
 const f=fixture(),entry=await prescribed(f),value=startWorkout(entry,[],f.now-60000);value.cardioEntries=[{id:'bike-1',date:value.date,recordedAt:f.now,minutes:25,averageBpm:128,distanceM:8000,effort:5,note:'Steady',prescription:{mode:'rotation',templateId:entry.id,date:value.date,minutes:25,bpmMin:120,bpmMax:135}}];
 let saved=await save(f,'session',value);assert.equal((await f.service.training.state(f.env,'client-a')).cardioLogs.length,0);
 saved.status='complete';saved.completedAt=f.now;saved.durationSeconds=60;saved.exercises[0].setRows[0].completed=true;const input={kind:'session',id:saved.id,value:saved,revision:saved.revision,operationId:id()},first=await f.service.training.save(f.env,'client-a',input,'client:client-a');assert.deepEqual(await f.service.training.save(f.env,'client-a',input,'client:client-a'),first);
 const state=await f.service.training.state(f.env,'client-a');assert.equal(state.cardioLogs.length,1);assert.equal(cardioEntries(state).length,1);assert.equal(cardioMinutes(state,new Date(f.now)),25);assert.equal(state.cardioLogs[0].averageBpm,128);assert.equal(state.cardioLogs[0].distanceM,8000);assert.equal(state.cardioLogs[0].prescription.bpmMax,135);assert.equal(state.cardioLogs[0].embedded,true);
 await save(f,'session',{...first,cardioEntries:[]});assert.equal((await f.service.training.state(f.env,'client-a')).cardioLogs.length,0);
});
test('deleted timers and per-set durations round trip, while abandoned cardio stays out of completed history',async()=>{
 const f=fixture(),entry=await prescribed(f),value=startWorkout(entry,[],f.now);value.exercises[0].setRows[0].restHidden=true;value.exercises[0].setRows[0].restSeconds=135;value.programmeDecision={mode:'rotation',advance:false,expectedTemplateId:entry.id,expectedDate:'',afterTemplateId:entry.id};value.cardioEntries=[{id:'not-complete',date:value.date,recordedAt:f.now,minutes:10}];
 const saved=await save(f,'session',value);assert.equal(saved.exercises[0].setRows[0].restHidden,true);assert.equal(saved.exercises[0].setRows[0].restSeconds,135);assert.equal(saved.programmeDecision.advance,false);await save(f,'session',saved,{deleted:true});assert.equal((await f.service.training.state(f.env,'client-a')).cardioLogs.length,0);
});
test('swipe completion uses 30 percent of the current surface width, and every new label has four translations',()=>{
 assert.equal(swipeCommitted(90,396),false);assert.equal(swipeCommitted(118.2,394),true);assert.equal(swipeCommitted(95,320),false);assert.equal(swipeCommitted(96,320),true);assert.equal(swipeCommitted(100,0),false);
 for(const row of trainingDesignTranslations){assert.equal(row.length,4);for(const text of row)assert.equal(typeof text,'string');assert.ok(row.every(text=>text.trim()));}
});

function setup(t){
 const dom=new JSDOM('<!doctype html><body class="mg-client"><main id="portal"><div class="portal-content"></div></main></body>',{url:'https://app.example',pretendToBeVisual:true}),w=dom.window,previous=new Map(),timers=[];
 for(const [key,value]of Object.entries({window:w,document:w.document,Node:w.Node,Element:w.Element,navigator:w.navigator,Event:w.Event,CustomEvent:w.CustomEvent,MutationObserver:w.MutationObserver,getComputedStyle:w.getComputedStyle.bind(w)})){previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});}
 w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};const timeout=globalThis.setTimeout;globalThis.setTimeout=(...args)=>{const timer=timeout(...args);timers.push(timer);return timer;};
 t.after(()=>{for(const timer of timers)clearTimeout(timer);globalThis.setTimeout=timeout;dom.window.close();for(const [key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});return w;
}
const until=async check=>{for(let i=0;i<150;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,5));}assert.fail('Expected training UI state was not reached.');};
const button=(scope,text)=>{const value=[...scope.querySelectorAll('button')].find(row=>row.textContent.trim()===text);assert.ok(value,'Missing '+text);return value;};
test('real controller creates an empty folder, restores its menu, and the cardio heading opens history',async t=>{
 const w=setup(t),practice=createGuidePractice();practice.data.profile.preferences.homeSchedule.trainingMode='rotation';const controller=createTrainingClient({api:practice.request});t.after(()=>{controller.dispose();practice.dispose();});await controller.mount(document.querySelector('.portal-content'),practice.data);
 button(document.querySelector('.training-top'),'⋯').click();await until(()=>document.querySelector('dialog[open]'));const menu=document.querySelector('dialog[open]');assert.ok(![...menu.querySelectorAll('button')].some(row=>row.textContent==='Create a template'));button(menu,'Create folder').click();await until(()=>document.querySelector('input[aria-label="Folder name"]'));
 const input=document.querySelector('input[aria-label="Folder name"]');input.value='Empty';input.dispatchEvent(new w.Event('input',{bubbles:true}));button(input.closest('dialog'),'Save').click();await until(()=>practice.state.settings.folders?.length===1);await until(()=>document.querySelector('[data-folder-id^="folder:"]'));
 const folder=document.querySelector('[data-folder-id^="folder:"]');assert.equal(folder.querySelector('.strong-empty-folder').textContent,'Create a template');assert.ok(folder.querySelector('[data-folder-menu]'));folder.querySelector('[data-folder-menu]').click();await until(()=>[...document.querySelectorAll('dialog[open] button')].some(row=>row.textContent==='Delete folder'));document.querySelector('dialog[open]').close();
 document.querySelector('.strong-cardio-title').click();await until(()=>document.querySelector('dialog[open] h2')?.textContent==='Cardio history');
});

test('client can record prescribed cardio inside a workout and finish through the real controls',async t=>{
 const w=setup(t),practice=createGuidePractice();practice.data.profile.preferences.homeSchedule.trainingMode='rotation';practice.state.coachTemplates=rotationState().coachTemplates;practice.state.sessions=[];practice.state.cardioLogs=[];
 const controller=createTrainingClient({api:practice.request});t.after(()=>{controller.dispose();practice.dispose();});await controller.mount(document.querySelector('.portal-content'),practice.data);
 document.querySelector('.strong-programme-start').click();await until(()=>document.querySelector('.strong-add-linked-cardio'));document.querySelector('.strong-add-linked-cardio').click();await until(()=>document.querySelector('.strong-cardio-form'));
 const form=document.querySelector('.strong-cardio-form'),bpm=form.querySelector('input[aria-label="Average bpm"]');assert.ok(bpm);bpm.value='128';bpm.dispatchEvent(new w.Event('input',{bubbles:true}));button(form,'Add to this workout').click();await until(()=>document.querySelector('.strong-linked-cardio-card'));
 await controller.flush();const active=practice.state.sessions.find(row=>row.status==='active');assert.equal(active.cardioEntries[0].prescription.mode,'rotation');assert.equal(active.cardioEntries[0].prescription.templateId,'upper-a');assert.equal(active.cardioEntries[0].averageBpm,128);
 button(document.querySelector('.training-session-controls'),'Finish').click();await until(()=>[...document.querySelectorAll('dialog[open] button')].some(row=>row.textContent==='Check entered sets and finish'));button([...document.querySelectorAll('dialog[open]')].at(-1),'Check entered sets and finish').click();await until(()=>practice.state.sessions.some(row=>row.status==='complete'));await controller.flush();const finished=practice.state.sessions.find(row=>row.status==='complete');assert.equal(finished.cardioEntries[0].minutes,25);assert.equal(cardioEntries(practice.state).length,1);assert.equal(nextWorkout(practice.state,practice.data.profile.preferences).id,'lower-a');
});
