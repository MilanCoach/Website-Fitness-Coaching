import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {dialog,confirmPanel} from '../assets/admin/dialog.js';
import {privateNote,editContacts,followup,snooze,identityChecks,businessDefaults,archiveVerification} from '../assets/admin/workspace-tools.js';
import {renderClientPlans} from '../assets/admin/plans.js';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {emptyPlan,normalisePlan,uid} from '../assets/planner/model.js';
import {field} from '../assets/planner/ui.js';

const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
async function until(predicate){for(let i=0;i<1000;i++){if(predicate())return;await tick();}assert.fail('Control did not finish updating: '+document.body.textContent);}
const button=(text,root=document)=>[...root.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
function value(selector,text){const node=document.querySelector(selector);assert.ok(node,selector);node.value=text;node.dispatchEvent(new window.Event('input',{bubbles:true}));node.dispatchEvent(new window.Event('change',{bubbles:true}));return node;}
function submit(){[...document.querySelectorAll('dialog[open] form')].at(-1).dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));}
async function setup(t){
 const dom=new JSDOM('<!doctype html><body class="mg-workspace"><main></main></body>',{url:'https://coaching.example/admin'}),w=dom.window;
 for(const [key,val]of Object.entries({window:w,document:w.document,Node:w.Node,CustomEvent:w.CustomEvent,FormData:w.FormData,localStorage:w.localStorage,sessionStorage:w.sessionStorage,CSS:{escape:value=>value.replace(/[^\w-]/g,char=>'\\'+char)}}))Object.defineProperty(globalThis,key,{value:val,configurable:true,writable:true});
 w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(result=''){this.returnValue=result;this.open=false;this.dispatchEvent(new w.Event('close'));};
 const f=intakeFixture(),inv=await f.invite(),clientId=inv.invite.clientId,errors=[],messages=[],ctx={content:document.querySelector('main'),clients:[{id:clientId,name:'Client Example'}],status:{whatsappReady:false},workspaceState:{disposables:new Set()},dialog,confirmPanel,flash:message=>messages.push(message),error:error=>errors.push(error),refresh:async()=>{},toggleAppearance(){},go(){}};
 ctx.api=async(action,body={})=>{const result=await f.api(action,body,true);if(result.status>=400){const error=new Error(result.body.code);error.code=result.body.code;throw error;}return result.body;};
 t.after(()=>{for(const item of ctx.workspaceState.disposables)item.dispose();dom.window.close();});return {f,ctx,clientId,errors,messages};
}

test('contact, note and follow-up controls write real records and keep failed edits open',async t=>{
 const {f,ctx,clientId,errors}=await setup(t),note=privateNote(ctx,{clientId});document.body.append(note);await until(()=>note.querySelector('textarea'));
 value('textarea[aria-label="Private onboarding note"]','Remember the client’s preference');button('Save note',note).click();await until(()=>note.textContent.includes('Saved '));assert.equal((await ctx.api('admin/plans/onboarding-note',{clientId})).note,'Remember the client’s preference');
 const editing=editContacts(ctx,ctx.clients[0]);await until(()=>document.querySelector('#admin-input-name'));value('#admin-input-name','Updated Client');document.querySelector('#admin-input-identityVerified').checked=true;submit();await editing;assert.equal((await ctx.api('admin/plans/contact',{clientId})).client.name,'Updated Client');
 const creating=followup(ctx);await until(()=>document.querySelector('#admin-input-title'));value('#admin-input-title','Review training on Friday');value('#admin-input-date','2027-01-02');submit();await creating;const saved=(await ctx.api('admin/plans/workspace-state')).followups[0];assert.equal(saved.title,'Review training on Friday');
 ctx.workspaceRecords={snoozes:[]};const snoozing=snooze(ctx,{id:'followup:'+saved.id,title:saved.title});await until(()=>document.querySelector('#admin-input-date'));value('#admin-input-date','2027-01-03');submit();await snoozing;assert.ok((await ctx.api('admin/plans/workspace-state')).snoozes[0].until_at>f.now);assert.deepEqual(errors,[]);
});

test('identity, default settings and archive controls expose real persisted results',async t=>{
 const {ctx,clientId,errors}=await setup(t),identity=identityChecks(ctx,clientId);document.body.append(identity);await until(()=>identity.textContent.includes('No independent checks'));
 button('Record identity check',identity).click();await until(()=>document.querySelector('#admin-input-method'));value('#admin-input-method','Video call with client');document.querySelector('#admin-input-verified').checked=true;submit();await until(()=>identity.textContent.includes('Video call with client'));assert.equal((await ctx.api('admin/plans/identity-checks',{clientId})).checks.length,1);
 const defaults=businessDefaults(ctx);document.body.append(defaults);await until(()=>defaults.textContent.includes('Monthly fee:'));button('Edit defaults',defaults).click();await until(()=>document.querySelector('#admin-input-responseHours'));value('#admin-input-responseHours','36');submit();await until(()=>defaults.textContent.includes('Response window: 36 hours'));
 const archive=archiveVerification(ctx);document.body.append(archive);await until(()=>archive.textContent.includes('No dashboard verification'));button('Recheck Mac archive',archive).click();await until(()=>archive.textContent.includes('Queued — waiting for Mac sync'));assert.equal((await ctx.api('admin/plans/archive-status')).job.state,'queued');assert.deepEqual(errors,[]);
});

test('publication form issues its entered note and RIR without losing the previous version',async t=>{
 const {f,ctx,clientId,errors}=await setup(t),planner=createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF test'),mail:{enqueue:async()=>{}}}),plan=emptyPlan('training');plan.routines=[{id:'upper',name:'Upper',exercises:[{id:'bench',name:'Bench Press',setRows:[{reps:10}]}]}];
 const before=await planner.store.publish(f.env,{clientId,plan:normalisePlan(plan),requestId:uid()},'Coach','https://coaching.example'),originalAPI=ctx.api;
 ctx.api=async(action,body={})=>action==='admin/plans/publish'?(await (await planner.admin(f.env,'publish',body,'Coach','https://coaching.example')).json()):originalAPI(action,body);
 await renderClientPlans(ctx,ctx.clients[0],ctx.content,{kind:'training'});const rir=value('input[aria-label="Target RIR (repetitions left)"]','2');assert.equal(rir.max,'10');button('Publish plan').click();await until(()=>document.querySelector('textarea[aria-label="Publication note visible to the client"]'));
 value('textarea[aria-label="Publication note visible to the client"]','New target: keep two repetitions in reserve.');button('Issue version 2').click();await until(()=>[...document.querySelectorAll('h2')].some(node=>node.textContent==='Plan issued'));
 const versions=await planner.store.versions(f.env,clientId);assert.equal(versions.length,2);assert.equal(versions[0].publicationNote,'New target: keep two repetitions in reserve.');assert.equal(versions[0].plan.routines[0].exercises[0].rir,2);assert.equal(versions[1].id,before.version.id);assert.equal(Object.hasOwn(versions[1].plan.routines[0].exercises[0],'rir'),false);assert.deepEqual(errors,[]);
});

test('optional heart-rate fields reject impossible values before attempting to save',async t=>{
 await setup(t);let saved=null;const control=field('Average heart rate (optional, bpm)','',value=>saved=value,{type:'number',min:20,max:250,step:1});document.body.append(control);const input=value('input[aria-label="Average heart rate (optional, bpm)"]','260');assert.equal(input.checkValidity(),false);assert.equal(saved,null);value('input[aria-label="Average heart rate (optional, bpm)"]','130');assert.equal(input.checkValidity(),true);assert.equal(saved,'130');
});
