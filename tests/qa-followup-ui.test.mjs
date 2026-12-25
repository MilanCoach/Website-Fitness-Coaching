import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {createNutritionClient} from '../assets/planner/nutrition/client.js';
import {startAdmin} from '../assets/admin/app.js';
import {checkinForm} from '../assets/check-in/form.js';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {intakeFixture} from './onboarding-fixture.mjs';
import {emptyPlan,normalisePlan,uid,clone} from '../assets/planner/model.js';
import {setLanguage} from '../assets/i18n/core.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate,message){const deadline=Date.now()+10000;while(Date.now()<deadline){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail(message||'Expected UI state did not appear.');}
function environment(t,url='https://coaching.example/client'){
 const dom=new JSDOM('<!doctype html><html lang="en"><head></head><body><main id="portal"></main><main id="app"></main></body></html>',{url,pretendToBeVisual:true,runScripts:'outside-only'}),w=dom.window;
 const media={matches:true,addEventListener(){},removeEventListener(){}};
 w.matchMedia=()=>media;w.HTMLElement.prototype.scrollIntoView=function(){};
 const values={window:w,document:w.document,Node:w.Node,Event:w.Event,CustomEvent:w.CustomEvent,FormData:w.FormData,HTMLElement:w.HTMLElement,navigator:w.navigator,location:w.location,history:w.history,localStorage:w.localStorage,sessionStorage:w.sessionStorage,matchMedia:w.matchMedia,getComputedStyle:w.getComputedStyle.bind(w),requestAnimationFrame:fn=>setTimeout(fn,0),cancelAnimationFrame:clearTimeout,fetch:async()=>Response.json({foods:[],adminAuth:{accessEnabled:false}})};
 const previous=new Map(Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const [key,value]of Object.entries(values))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 setLanguage('en');
 const cleanup=[];w.cleanup=fn=>cleanup.push(fn);
 t.after(async()=>{for(const dispose of cleanup.reverse())await dispose();dom.window.close();for(const [key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
 return w;
}
const button=text=>[...document.querySelectorAll('button')].find(node=>node.textContent.trim()===text);

test('Nutrition shows an initial loading error and recovers on retry or reopening',async t=>{
 const w=environment(t);const plan=normalisePlan({...emptyPlan(),meals:[{id:'m',name:'Breakfast',ingredients:[{id:'i',food:{id:'oats',name:'Oats',nutrients:{kcal:370,protein:13,carbs:60,fat:7}},quantity:100,unit:'g'}]}]}),version={id:'v1',plan};
 const data={profile:{clientId:'a',preferences:{language:'en'},guides:{}},current:{nutrition:version},personalPlans:[],reviews:[]};let fail=true,reads=0;
 const controller=createNutritionClient({getData:()=>data,initialDate:'2026-12-25',api:async action=>{if(action==='day'){reads++;if(fail)throw new Error('Temporary day loading failure.');return {date:'2026-12-25',baseline:clone(version),targets:{},meals:[],revision:0};}return {foods:[],recent:[],days:[]};}});w.cleanup(()=>controller.dispose());
 const content=document.querySelector('#portal');await controller.mount(content);
 assert.match(content.textContent,/Temporary day loading failure/);assert.ok(button('Try again'));
 fail=false;button('Try again').click();await until(()=>content.querySelector('.nut-home'),'Retry must restore the day.');assert.equal(reads,2);
 controller.dispose();fail=true;await controller.mount(content);assert.ok(content.querySelector('.notice.error'));
 fail=false;await controller.mount(content);assert.ok(content.querySelector('.nut-home'),'Reopening must retry a failed first load.');
});

test('nutrition renders translated calorie differences below and above the target',async t=>{
 const w=environment(t),plan=normalisePlan({...emptyPlan(),mode:'targets',targets:{kcal:2075},meals:[{id:'m',name:'Breakfast',ingredients:[{id:'i',food:{id:'oats',name:'Oats',nutrients:{kcal:370,protein:13,carbs:60,fat:7}},quantity:100,unit:'g'}]}]}),version={id:'v1',plan};
 const data={profile:{clientId:'a',preferences:{language:'fr'},guides:{}},current:{nutrition:version},personalPlans:[],reviews:[]},content=document.querySelector('#portal');
 setLanguage('fr');let quantity=100;
 const controller=createNutritionClient({getData:()=>data,initialDate:'2026-12-25',api:async action=>action==='day'?{date:'2026-12-25',nutritionVersion:2,source:{type:'coach',id:version.id},baseline:clone(version),targets:{kcal:2075},meals:[{...clone(plan.meals[0]),ingredients:[{...clone(plan.meals[0].ingredients[0]),quantity}]}],revision:1}:{foods:[],recent:[],days:[]}});w.cleanup(()=>controller.dispose());
 await controller.mount(content);assert.equal(content.querySelector('.nut-calorie-remaining').textContent,'1705 kcal restantes');
 controller.dispose();quantity=600;await controller.mount(content);assert.equal(content.querySelector('.nut-calorie-remaining').textContent,'145 kcal au-dessus de l’objectif');
});

test('Refresh reloads cached admin access data without clearing unsaved settings or references',async t=>{
 environment(t);t.mock.timers.enable({apis:['setInterval']});
 const f=intakeFixture(),inv=await f.invite('alex@example.com');f.clientId=inv.invite.clientId;
 const planner=createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF-1.7 fixture'),mail:{enqueue:async()=>{}}});
 const profile=await planner.store.profile(f.env,f.clientId);await planner.store.saveProfile(f.env,f.clientId,{...profile,enabled:true},'Coach',{admin:true});
 await planner.store.publish(f.env,{clientId:f.clientId,plan:normalisePlan(emptyPlan()),baseVersionId:null,requestId:uid()},'Coach','https://coaching.example');
 for(const href of ['/assets/admin/design/styles.css','/assets/admin/design/workflows.css','/assets/admin/design/workspace.css','/assets/admin/workspace.css','/assets/admin/reminders.css','/assets/admin/applications.css','/assets/planner/nutrition/nutrition.css','/assets/planner/nutrition/addendum.css']){const link=document.createElement('link');link.href=href;document.head.append(link);}
 location.hash='view=client&id='+f.clientId+'&tab=plans&planTab=portal';let keys=[],keyReads=0,referenceReads=0;
 const api=async(action,body={})=>{if(action==='admin/plans/passkeys'){keyReads++;return {passkeys:clone(keys)};}if(action==='admin/plans/day')referenceReads++;const result=await f.api(action,body,true);if(result.status>=400)throw Object.assign(new Error(result.body.code),result.body);return result.body;};
 await startAdmin({app:document.querySelector('#app'),api,downloadFile:async()=>{}});
 await until(()=>document.body.textContent.includes('No passkeys registered.'));
 const units=document.querySelector('select[aria-label="Client food units"]');assert.ok(units);units.value='oz';units.dispatchEvent(new Event('change',{bubbles:true}));
 keys=[{id:'new-key',label:'New QA passkey',created_at:f.now,revoked_at:null,last_used_at:null}];const before=keyReads;
 const identity=document.querySelector('.client-access .access-flow input[type=checkbox]');assert.ok(identity);identity.checked=true;
 await f.env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET whatsapp_phone=?1,whatsapp_verified_phone=?1,whatsapp_verified_at=?2 WHERE id=?3').bind('+4915204380224',f.now,f.clientId).run();
 button('Refresh').click();await until(()=>document.body.textContent.includes('New QA passkey'),'Refresh must fetch keys for the cached portal view.');
 assert.ok(keyReads>before);assert.equal(document.querySelector('select[aria-label="Client food units"]').value,'oz');
 assert.equal(document.querySelectorAll('.client-access').length,1);assert.equal(document.querySelector('.client-access .access-flow input[type=checkbox]').checked,true);assert.equal(document.querySelector('.access-progress li:first-child span').textContent,'Verified');
 // Open the references, choose a diary date and refresh the same client.
 button('References').click();const selector=document.querySelector('select[aria-label="Lower reference"]');assert.ok(selector);selector.value='diary';selector.dispatchEvent(new Event('change',{bubbles:true}));
 await until(()=>document.querySelector('input[aria-label="Reference diary date"]'));
 const date=document.querySelector('input[aria-label="Reference diary date"]');date.value='2026-12-24';date.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>referenceReads>0);await tick();
 const previous=referenceReads;button('Refresh').click();await until(()=>referenceReads>previous&&document.querySelector('input[aria-label="Reference diary date"]'),'The same client references must be fetched again.');
 assert.equal(document.querySelector('input[aria-label="Reference diary date"]').value,'2026-12-24');
});

test('a rejected check-in challenge preserves the draft and a fresh verified attempt submits once',async t=>{
 const w=environment(t);const f=intakeFixture(),inv=await f.invite();assert.equal((await f.api('submit',f.contract(inv.token))).status,201);
 const sent=await f.api('admin/checkins/send',{clientId:inv.invite.clientId,periodEnd:'2026-12-04',periodDays:7},true);assert.equal(sent.status,201);
 const token=f.newestToken(),view=(await f.api('view',{token})).body,local={data:null};let rejected=true,submissions=0,proofs=0,submitted=false;
 const widgets=[],warnings=[];w.document.documentElement.dataset.theme='oled';w.fetch=async()=>Response.json({siteKey:'public-fixture-key'});w.console.warn=(...args)=>warnings.push(args);
 w.turnstile={render(slot,options){assert.equal(options.action,'checkin');assert.equal(options.theme,'dark');assert.equal(options['refresh-expired'],'never');assert.equal(Object.hasOwn(options,'refresh-timeout'),false);widgets.push({slot,options});return widgets.length-1;},execute(id){queueMicrotask(()=>rejected?widgets[id].options['error-callback']('200500'):widgets[id].options.callback('local-fixture-token'));},remove(){}};
 w.eval(await readFile(new URL('../assets/turnstile.js',import.meta.url),'utf8'));
 const previous=Object.getOwnPropertyDescriptor(globalThis,'CoachingTurnstile');Object.defineProperty(globalThis,'CoachingTurnstile',{configurable:true,value:w.CoachingTurnstile});t.after(()=>{if(previous)Object.defineProperty(globalThis,'CoachingTurnstile',previous);else delete globalThis.CoachingTurnstile;});
 const api=async(action,body)=>{if(action==='begin-submission')proofs++;if(action==='submit')submissions++;const result=await f.api(action,body);if(result.status>=400)throw Object.assign(new Error(result.body.code),result.body);return result.body;};
 const form=await checkinForm({app:document.querySelector('#portal'),view,token,api,store:{load:async()=>null,save:async value=>{local.data=clone(value);},clear:async()=>{local.data=null;}},onSubmitted:()=>{submitted=true;}});w.cleanup(()=>form.dispose());
 for(const group of document.querySelectorAll('[role="radiogroup"]')){const radio=group.querySelectorAll('input')[3];radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));}
 const notes=document.querySelector('textarea[aria-label="Notes"]');assert.ok(notes);notes.value='Keep this check-in draft.';notes.dispatchEvent(new Event('input',{bubbles:true}));
 button('Submit check-in').click();await until(()=>document.body.textContent.includes('Security verification failed. Please try again.'));
 assert.equal(proofs,0);assert.equal(submissions,0);assert.equal(notes.value,'Keep this check-in draft.');assert.ok(local.data);assert.match(warnings[0][0],/"code":"200500"/);assert.equal(document.querySelector('.turnstile-slot'),null);
 rejected=false;button('Submit check-in').click();await until(()=>submitted,'A fresh fixture challenge should allow submission.');assert.equal(proofs,1);assert.equal(submissions,1);assert.equal(local.data,null);
});
