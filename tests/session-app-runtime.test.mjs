import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createGuidePractice} from '../assets/planner/guide-practice.js';

const bundle=await build({stdin:{contents:"import {startClient,api} from './assets/planner/client.js';window.startTestClient=startClient;window.clientTestApi=api;",resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false,external:['/assets/*'],logLevel:'silent'});
const until=async(predicate)=>{for(let n=0;n<200;n++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Expected interface state was not reached');};
async function environment(t,{failedActions=new Set(),fastRetries=false}={}){
 const errors=[],practice=createGuidePractice();practice.data.firstVisit=false;practice.data.profile.preferences.appGuide={version:4,status:'complete',topics:{}};
 const dom=new JSDOM('<!doctype html><html lang="en"><head></head><body><main id="portal"></main></body></html>',{url:'https://coaching.example/client',pretendToBeVisual:true,runScripts:'outside-only',virtualConsole:new VirtualConsole().on('jsdomError',error=>errors.push(error.message))});const w=dom.window,calls=[];
 w.structuredClone=structuredClone;w.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.AbortSignal.timeout=AbortSignal.timeout;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(value=''){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'));};
 if(fastRetries){const timer=w.setTimeout.bind(w);w.setTimeout=(fn,ms,...args)=>timer(fn,[500,1500,3000].includes(ms)?0:ms>=5000?100:ms,...args);}
 w.fetch=async(url,options={})=>{if(!String(url).startsWith('/api/onboarding/client/'))return Response.json({foods:[],groups:[]});const action=String(url).split('/').at(-1),body=JSON.parse(options.body||'{}');calls.push({action,body});if(failedActions.has(action))throw new TypeError('Simulated network failure');if(action==='notification-preferences')return Response.json({preferences:{},revision:1});return Response.json(await practice.request(action,body));};
 w.eval(bundle.outputFiles[0].text);await w.startTestClient();for(const dialog of w.document.querySelectorAll('dialog[open]'))dialog.close();
 const root=w.document.querySelector('#portal'),button=(label,scope=root)=>[...scope.querySelectorAll('button')].find(node=>node.getAttribute('aria-label')===label||node.textContent.trim()===label);
 const go=async label=>{const target=button(label,root.querySelector('.portal-nav'));assert.ok(target,label);target.click();await until(()=>root.querySelector('.client-portal')?.dataset.view===({'Check-ins':'checkins'}[label]||label.toLowerCase())&&w.document.querySelector('.portal-transition').hidden);};
 t.after(()=>{practice.dispose();dom.window.close();});return {w,dom,root,practice,calls,button,go,errors};
}

test('Home is complete before reveal, keeps its exact DOM and scroll, and navigation reuses startup reads',async t=>{
 const f=await environment(t),home=f.root.firstChild;assert.ok(f.root.querySelector('.home-weight'));f.root.scrollTop=265;
 for(const section of ['Nutrition','Training','Check-ins']){await f.go(section);await f.go('Home');assert.equal(f.root.firstChild,home);assert.equal(f.root.scrollTop,265);assert.ok(f.root.querySelector('.home-weight'));}
 const before=f.calls.length;await f.go('Home');assert.equal(f.calls.length,before);
 assert.equal(f.calls.filter(row=>row.action==='bootstrap').length,1);assert.equal(f.calls.filter(row=>row.action==='training-state').length,1);assert.equal(f.calls.filter(row=>row.action==='documents').length,1);assert.deepEqual(f.errors,[]);
});

test('Nutrition keeps the selected day and Training keeps its selected screen',async t=>{
 const f=await environment(t);await f.go('Nutrition');const days=[...f.root.querySelectorAll('.nut-week-day')],selected=days.find(node=>!node.disabled&&node.getAttribute('aria-selected')==='false');assert.ok(selected);selected.click();await until(()=>selected.getAttribute('aria-selected')==='true'||f.root.querySelector('.nut-week-day[aria-selected=true]')?.getAttribute('aria-label')===selected.getAttribute('aria-label'));
 const day=f.root.querySelector('.nut-week-day[aria-selected=true]').getAttribute('aria-label');await f.go('Home');await f.go('Nutrition');assert.equal(f.root.querySelector('.nut-week-day[aria-selected=true]').getAttribute('aria-label'),day);
 await f.go('Training');const more=f.root.querySelector('.training-top-actions button');assert.ok(more);more.click();await until(()=>f.w.document.querySelector('dialog[open]'));f.button('History',f.w.document.querySelector('dialog[open]')).click();await until(()=>f.root.querySelector('[data-screen=history]'));
 await f.go('Home');await f.go('Training');assert.ok(f.root.querySelector('[data-screen=history]'));assert.deepEqual(f.errors,[]);
});

test('Back and Forward restore app routes, and rapid repeated navigation settles on the last tab',async t=>{
 const f=await environment(t);await f.go('Nutrition');await f.go('Training');f.w.history.back();await until(()=>f.root.querySelector('.client-portal')?.dataset.view==='nutrition');f.w.history.forward();await until(()=>f.root.querySelector('.client-portal')?.dataset.view==='training');
 f.button('Nutrition',f.root.querySelector('.portal-nav')).click();f.button('Check-ins',f.root.querySelector('.portal-nav')).click();f.button('Home',f.root.querySelector('.portal-nav')).click();await until(()=>f.root.querySelector('.client-portal')?.dataset.view==='home'&&f.w.document.querySelector('.portal-transition').hidden);assert.equal(f.root.querySelector('.client-portal').dataset.view,'home');assert.deepEqual(f.errors,[]);
});

test('a submitted read is invalidated after a client edit without replaying the edit',async t=>{
 const f=await environment(t),state=await f.w.clientTestApi('training-state');const previous=state.bodyWeights.length;
 await f.w.clientTestApi('training-save',{kind:'weight',id:'local-test',revision:0,operationId:'one-operation',value:{date:'2026-12-26',recordedAt:Date.now(),valueKg:77}});
 assert.equal((await f.w.clientTestApi('training-state')).bodyWeights.length,previous+1);assert.equal(f.calls.filter(row=>row.action==='training-save').length,1);
});

test('Home cardio uses the Training form and reopening it restores an unfinished entry',async t=>{
 const f=await environment(t);f.button('Add Cardio').click();await until(()=>f.root.querySelector('.client-portal')?.dataset.view==='training'&&f.w.document.querySelector('dialog[open]'));
 const dialog=f.w.document.querySelector('dialog[open]'),input=dialog.querySelector('input[type=number]');assert.ok(input);input.value='23';input.dispatchEvent(new f.w.Event('input',{bubbles:true}));f.button('Close',dialog).click();await until(()=>!f.w.document.querySelector('dialog[open]'));
 const reopen=f.button('Log cardio');assert.ok(reopen,'The current cardio action must be accessible by its label');reopen.click();await until(()=>f.w.document.querySelector('dialog[open]'));await new Promise(resolve=>setTimeout(resolve,0));assert.equal(f.w.document.querySelector('dialog[open] input[type=number]').value,'23');assert.equal(f.calls.filter(row=>row.action==='training-save').length,0);assert.deepEqual(f.errors,[]);
});

test('a new app opening ignores the previous navigation fragment and starts on Home',async t=>{
 const f=await environment(t);await f.go('Training');assert.match(f.w.location.hash,/training/);await f.w.startTestClient();assert.equal(f.root.querySelector('.client-portal').dataset.view,'home');
});

test('a failed Home read leaves other sections usable and disappears automatically after recovery',async t=>{
 const failedActions=new Set(['training-state']),f=await environment(t,{failedActions,fastRetries:true});
 const notice=f.root.querySelector('[data-sync-notice]');assert.ok(notice);assert.equal(notice.hidden,false);assert.equal(notice.textContent,'Sync failed, retrying automatically');assert.equal(f.calls.filter(row=>row.action==='training-state').length,4);
 await f.go('Nutrition');assert.ok(f.root.querySelector('.nut-home'));failedActions.clear();await until(()=>f.calls.filter(row=>row.action==='training-state').length>4);await f.go('Home');await until(()=>f.root.querySelector('.home-weight'));assert.equal(f.root.querySelector('[data-sync-notice]').hidden,true);assert.equal([...f.root.querySelectorAll('button')].some(node=>/retry|try again/i.test(node.textContent)),false);
});

test('a check-in keeps its current form and unsent answers when leaving for Home',async t=>{
 const f=await environment(t);await f.go('Check-ins');f.button('Start check-in').click();await until(()=>f.root.querySelector('[data-checkin-id]'));const form=f.root.querySelector('[data-checkin-id]');const input=form.querySelector('textarea');assert.ok(input);input.value='Unsent answer';input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
 await f.go('Home');await f.go('Check-ins');assert.equal(f.root.querySelector('[data-checkin-id]'),form);assert.equal(input.value,'Unsent answer');assert.equal(f.calls.filter(row=>row.action==='form'&&row.body.formAction==='submit').length,0);
});

test('Home keeps its context after every menu section and Settings keeps its selected subpage',async t=>{
 const f=await environment(t),home=f.root.firstChild;f.root.scrollTop=180;
 for(const [label,view]of [['Updates','updates'],['Referrals','referrals'],['Documents','documents'],['Settings','settings']]){
  f.button('Home actions').click();await until(()=>f.w.document.querySelector('[role=menu]'));f.button(label,f.w.document.querySelector('[role=menu]')).click();await until(()=>f.root.querySelector('.client-portal')?.dataset.view===view&&f.w.document.querySelector('.portal-transition').hidden);
  if(view==='settings'){f.button('Units & nutrition').click();await until(()=>f.root.querySelector('[data-settings-screen=units]'));}
  await f.go('Home');assert.equal(f.root.firstChild,home);assert.equal(f.root.scrollTop,180);
 }
 f.button('Home actions').click();await until(()=>f.w.document.querySelector('[role=menu]'));f.button('Settings',f.w.document.querySelector('[role=menu]')).click();await until(()=>f.root.querySelector('[data-settings-screen=units]'));assert.deepEqual(f.errors,[]);
});
