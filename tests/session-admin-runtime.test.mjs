import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:"import {startAdmin} from './assets/admin/app.js';window.startTestAdmin=startAdmin;",resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false,external:['/assets/*'],logLevel:'silent'});
const until=async predicate=>{for(let n=0;n<200;n++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Expected workspace state was not reached');};
async function environment(t){
 const errors=[],dom=new JSDOM('<!doctype html><html lang="en"><head></head><body><main id="app"></main></body></html>',{url:'https://coaching.example/admin',pretendToBeVisual:true,runScripts:'outside-only',virtualConsole:new VirtualConsole().on('jsdomError',error=>errors.push(error.message))}),w=dom.window,calls=[];
 w.structuredClone=structuredClone;w.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});w.HTMLElement.prototype.scrollIntoView=()=>{};w.fetch=async()=>Response.json({adminAuth:{accessEnabled:false}});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(value=''){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'));};
 for(const href of ['/assets/admin/design/styles.css','/assets/admin/design/workflows.css','/assets/admin/design/workspace.css','/assets/admin/workspace.css','/assets/admin/reminders.css','/assets/admin/applications.css','/assets/planner/nutrition/nutrition.css','/assets/planner/nutrition/addendum.css']){const link=w.document.createElement('link');link.href=href;w.document.head.append(link);}
 const client=(id,name)=>({id,name,email:id+'@example.com',lifecycle:'active',contractInvite:{created_at:Date.now()},invites:[],downloads:[],events:[],publishedPlanKinds:[]}),clients=[client('a','Alex Example'),client('b','Camille Example')];
 const api=async(action,body={})=>{calls.push({action,body});const responses={
  'admin/status':{},'admin/list':{clients,applicants:[]},'admin/checkins/list':{checkins:[],awaiting:[]},'admin/billing/dashboard':{accounts:[],invoices:[],metrics:{}},'admin/requests/list':{requests:[]},'admin/cancellations/list':{requests:[],followups:[]},'admin/plans/review-queue':{reviews:[]},'admin/plans/workspace-state':{followups:[],snoozes:[]},'admin/referrals/dashboard':{reviews:[]},'admin/retention-tasks':{tasks:[]},'admin/inbox/counts':{},'admin/plans/saved-plans':{plans:[],meals:[]},'admin/client':{},'admin/plans/portal-state':{},'admin/plans/activity':{events:[]},'admin/plans/onboarding-note':{note:'',revision:0},'admin/plans/bootstrap':{versions:[],profile:{}},'admin/plans/training-state':{sessions:[],bodyWeights:[]},'admin/plans/schedule-calendar':{days:[],calendar:{state:{actions:[]}}}};
  if(!(action in responses))throw Object.assign(new Error('Unmocked '+action),{status:422});return structuredClone(responses[action]);
 };
 w.eval(bundle.outputFiles[0].text);await w.startTestAdmin({app:w.document.querySelector('#app'),api,downloadFile:async()=>{}});
 const root=w.document.querySelector('#app'),button=(name,scope=root)=>[...scope.querySelectorAll('button')].find(node=>node.getAttribute('aria-label')===name||node.textContent.trim()===name),click=async(name,scope=root)=>{const node=button(name,scope);assert.ok(node,name);node.click();await new Promise(resolve=>setTimeout(resolve,10));};
 t.after(()=>dom.window.close());return {w,root,button,click,calls,errors,clients};
}

test('changing clients retains the current section, preserves filters, and does not reload the whole workspace',async t=>{
 const f=await environment(t);await f.click('Clients',f.root.querySelector('nav'));await f.click('Alex Example');await until(()=>f.root.querySelector('.client-profile-name h1'));
 await f.click('Activity',f.root.querySelector('.client-nav'));await until(()=>f.root.querySelector('[aria-label="Activity filter"]'));const filter=f.root.querySelector('[aria-label="Activity filter"]');filter.value='all';filter.dispatchEvent(new f.w.Event('change',{bubbles:true}));
 await f.click('Overview',f.root.querySelector('.client-nav'));await f.click('Activity',f.root.querySelector('.client-nav'));assert.equal(f.root.querySelector('[aria-label="Activity filter"]'),filter);assert.equal(filter.value,'all');
 const count=f.calls.length;await f.click('Activity',f.root.querySelector('.client-nav'));assert.equal(f.calls.length,count);
 await f.click('‹ Back to clients');await f.click('Camille Example');await until(()=>f.root.querySelector('.client-profile-name h1')?.textContent==='Camille Example');assert.ok(f.root.querySelector('[aria-label="Activity filter"]'));assert.equal(f.calls.filter(row=>row.action==='admin/list').length,1);assert.deepEqual(f.errors,[]);
});

test('workspace scroll and browser history restore the selected client section',async t=>{
 const f=await environment(t);await f.click('Clients',f.root.querySelector('nav'));await f.click('Alex Example');await until(()=>f.root.querySelector('.client-nav'));await f.click('Activity',f.root.querySelector('.client-nav'));const stage=f.root.querySelector('.workspace-stage');stage.scrollTop=312;
 await f.click('‹ Back to clients');await f.click('Alex Example');assert.equal(stage.scrollTop,312);assert.ok(f.root.querySelector('[aria-label="Activity filter"]'));
 f.w.history.back();await until(()=>f.root.querySelector('.client-directory'));f.w.history.forward();await until(()=>f.root.querySelector('[aria-label="Activity filter"]'));assert.equal(stage.scrollTop,312);assert.deepEqual(f.errors,[]);
});

test('an unsaved private note survives leaving the client profile',async t=>{
 const f=await environment(t);await f.click('Clients',f.root.querySelector('nav'));await f.click('Alex Example');await until(()=>f.root.querySelector('textarea[aria-label="Private onboarding note"]'));const input=f.root.querySelector('textarea[aria-label="Private onboarding note"]');input.value='Unsent note';input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
 await f.click('Activity',f.root.querySelector('.client-nav'));await f.click('Overview',f.root.querySelector('.client-nav'));assert.equal(f.root.querySelector('textarea[aria-label="Private onboarding note"]').value,'Unsent note');assert.equal(f.calls.filter(row=>row.action.endsWith('onboarding-note-save')).length,0);assert.deepEqual(f.errors,[]);
});

test('returning through the main navigation keeps the selected Check-ins tab',async t=>{
 const f=await environment(t);await f.click('Check-ins',f.root.querySelector('nav'));await f.click('Awaiting submission (0)');assert.ok(f.root.textContent.includes('No check-in invitations are awaiting submission.'));await f.click('Clients',f.root.querySelector('nav'));await f.click('Check-ins',f.root.querySelector('nav'));assert.ok(f.root.textContent.includes('No check-in invitations are awaiting submission.'));assert.equal(f.root.querySelector('.workspace-tabs .selected')?.textContent,'Awaiting submission (0)');
});

test('directory filters and search survive a redraw caused by new data',async t=>{
 const f=await environment(t);await f.click('Clients',f.root.querySelector('nav'));await f.click('Active',f.root.querySelector('[aria-label="Client status"]'));const search=f.root.querySelector('input[type=search]');search.value='Alex';search.dispatchEvent(new f.w.Event('input',{bubbles:true}));const old=f.root.querySelector('.client-directory');f.clients.push({...f.clients[0],id:'c',name:'Charlie'});
 await f.click('Refresh');await until(()=>f.root.querySelector('.client-directory')!==old);assert.equal(f.root.querySelector('input[type=search]').value,'Alex');assert.equal(f.root.querySelector('[aria-label="Client status"] .selected').textContent,'Active');assert.equal(f.root.querySelectorAll('.client-directory-name').length,1);
});
