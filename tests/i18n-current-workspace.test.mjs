import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {setLanguage} from '../assets/i18n/core.js';
import {adminText} from '../assets/admin/text.js';
import {renderClientAccess} from '../assets/admin/access.js';
import {declineApplication} from '../assets/admin/application-actions.js';
import {inviteClient} from '../assets/admin/clients.js';
import {mountWorkspace,renderDesk} from '../assets/admin/workspace.js';
import {claimSession} from '../assets/session-owner.js';
import {extract} from '../scripts/lib/ui-text-audit.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await tick();}assert.fail('Expected local UI state did not appear.');}
function page(t){
 const dom=new JSDOM('<!doctype html><html><body><main></main></body></html>',{url:'https://test.invalid/admin',pretendToBeVisual:true}),saved=new Map();
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,Node:dom.window.Node,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,FormData:dom.window.FormData,localStorage:dom.window.localStorage,sessionStorage:dom.window.sessionStorage,requestAnimationFrame:callback=>callback()})){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 dom.window.matchMedia=()=>({matches:false});dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new dom.window.Event('close'));};
 t.after(()=>{dom.window.close();for(const [key,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
 return document.querySelector('main');
}

test('the current access screen keeps its three setup stages and machine values in all translated languages',async t=>{
 const root=page(t),client={id:'client-current-access',name:'Training',whatsapp_phone:'+49123456789',portalSetups:[]},calls=[],errors=[],profile={enabled:true,preferences:{language:'en',massUnit:'g',weightUnit:'kg'}};
 const ctx={api:async(action,body)=>{calls.push({action,body});if(action==='admin/plans/devices')return {devices:[]};if(action==='admin/plans/passkeys')return {passkeys:[{id:'one',label:'Save',created_at:1798192800000}]};if(action==='admin/plans/identity-checks')return {checks:[]};throw new Error('Unexpected API '+action);},error:error=>errors.push(error),refresh:async()=>{},flash(){}};
 for(const language of ['de','fr','sr']){
  setLanguage(language,{persist:false});root.replaceChildren();renderClientAccess(ctx,client,root,{profile:structuredClone(profile)});
  await until(()=>root.querySelector('.access-progress li:last-child').classList.contains('access-ready'));
  assert.equal(root.querySelectorAll('.access-progress li').length,3);assert.equal(root.querySelectorAll('.access-flow > section').length,2);assert.ok(root.querySelector('#access-whatsapp'));
  assert.equal(root.querySelector('.access-progress').getAttribute('aria-label'),adminText('App setup progress'));
  assert.ok(root.textContent.includes(adminText('Prepare verification message')));assert.ok(root.textContent.includes(adminText('Separate setup code')));
  assert.ok([...root.querySelectorAll('.listrow strong')].some(node=>node.textContent==='Save'));
  assert.equal(root.querySelector('select[aria-label="'+adminText('Client food units')+'"]').value,'g');
  assert.equal(root.querySelector('select[aria-label="'+adminText('Client training weight units')+'"]').value,'kg');
  assert.equal(root.querySelector('.access-preferences textarea'),null);
 }
 assert.deepEqual(errors,[]);assert.ok(calls.every(call=>call.body.clientId===client.id));assert.equal(profile.preferences.language,'en');
});

test('the work desk separates future appointments from the chronological waiting dates',t=>{
 const content=page(t);setLanguage('en',{persist:false});t.mock.method(Date,'now',()=>Date.parse('2026-12-25T12:00Z'));
 const ctx={content,clients:[],applicants:[{id:'call',name:'Alex',created_at:Date.parse('2026-12-09T12:00Z'),appointment_at:Date.parse('2026-12-30T12:00Z')}],checkinData:{checkins:[],awaiting:[]},planReviews:[],requests:{pauses:[],cancellations:[]},billing:{accounts:[],invoices:[{id:'old',status:'open',amountRemaining:20000,created:Date.parse('2026-12-08T12:00Z')/1000}]},workspace:{recent:[]},workspaceState:{desk:{owner:'coach',kind:'All work',query:'',task:null,sort:'Priority'}},go(){},invite(){}};
 renderDesk(ctx);assert.equal([...content.querySelectorAll('.heading button')].filter(row=>row.textContent==='Add task').length,1);assert.equal(content.querySelector('.workspace-future-tools'),null);const tasks=[...content.querySelectorAll('[data-task-id]')];
 assert.deepEqual(tasks.map(row=>row.dataset.taskId),['invoice:old','applicant:call']);
 assert.match(tasks[1].textContent,/Appointment: 30 Dec/);assert.match(tasks[1].textContent,/Waiting since 9 Dec/);assert.doesNotMatch(tasks[1].textContent,/Waiting since 30 Dec/);
});

test('the current account menu changes language while retaining its actions and five useful recent views',t=>{
 const root=page(t),make=tag=>document.createElement(tag),shell=make('div'),sidebar=make('aside'),main=make('div'),content=make('div'),nav=make('nav'),footer=make('div'),session=make('span');root.append(shell);shell.append(sidebar,main);main.append(content);sidebar.append(nav,footer);
 const clients=Array.from({length:7},(_,i)=>({id:String(i),name:i===0?'Settings':'Client '+i,email:'person'+i+'@example.invalid'}));let signedOut=0;
 const ctx={clients,applicants:[],planReviews:[],checkinData:{checkins:[],awaiting:[]},requests:{pauses:[],cancellations:[]},billing:{invoices:[],accounts:[]},workspaceRecords:{},retentionTasks:[],go(){},refresh(){},page:{view:'overview'}};
 setLanguage('en',{persist:false});const workspace=mountWorkspace({shell,sidebar,main,content,nav,footer,getContext:()=>ctx,signOut:()=>signedOut++,session});
 try{
 assert.equal(footer.querySelector('.workspace-account-name').textContent,'Milan Grubor');assert.equal(footer.querySelector('.workspace-account-role').textContent,'Admin');assert.equal(footer.querySelector('.workspace-account-toggle').getAttribute('aria-expanded'),'false');
 for(const client of clients)workspace.remember({view:'client',id:client.id});assert.equal(workspace.recent.length,5);assert.equal(sidebar.querySelectorAll('.recent-work-link').length,5);
 for(const language of ['fr','de','sr']){
  setLanguage(language,{persist:false});assert.equal(footer.querySelector('.workspace-settings-toggle').getAttribute('aria-label'),adminText('Settings'));
  assert.equal(footer.querySelector('.workspace-signout').textContent,adminText('Sign out'));assert.equal(footer.querySelector('.workspace-account-menu button').textContent,adminText('Sign out'));
 }
 assert.ok([...sidebar.querySelectorAll('.recent-work-link')].some(node=>node.textContent.includes('Client 6')));footer.querySelector('.workspace-signout').click();assert.equal(signedOut,1);
 }finally{workspace.dispose();}
});

test('a private decline keeps the current declined state and the author’s note verbatim',async t=>{
 page(t);setLanguage('fr',{persist:false});const calls=[],note='Save Training — my own words';
 const ctx={dialog:async(title,description,fields,label,submit)=>{assert.equal(title,adminText('Do not invite {value1}').replace('{value1}','Training'));assert.equal(fields[0].value,note);assert.equal(fields[0].name,'note');await submit({note});},api:async(action,body)=>calls.push({action,body}),refresh:async()=>{}};
 await declineApplication(ctx,{id:'application-one',name:'Training',note});assert.deepEqual(calls,[{action:'admin/applications/update',body:{id:'application-one',status:'declined',note}}]);
});

test('inviting a contacted applicant retains the current identity checks and private-note update',async t=>{
 page(t);setLanguage('fr',{persist:false});const calls=[],note='Save Training — private words';
 const applicant={id:'application-one',name:'Training',email:'client@example.invalid',note,contact_method:'whatsapp_messaging',name_checked:true,email_checked:true,whatsapp_phone:'+49123456789',whatsapp_verified_at:1798192800000};
 const values={name:applicant.name,email:applicant.email,monthly:'200',offerType:'regular',startDate:'2027-01-18',phone:applicant.whatsapp_phone,nameChecked:true,emailChecked:true,privateNote:note,personalMessage:'My own message',paymentExempt:false};
 const ctx={dialog:async(title,description,fields,label,submit)=>{assert.equal(fields.find(field=>field.name==='privateNote').value,note);assert.equal(fields.find(field=>field.name==='name').value,'Training');assert.equal(fields.find(field=>field.name==='nameChecked').label,adminText('I have checked the name.'));await submit(values);},api:async(action,body)=>{calls.push({action,body});return {};},refresh:async()=>{},flash(){}};
 await inviteClient(ctx,null,applicant);
 assert.deepEqual(calls.map(call=>call.action),['admin/applicant-review','admin/applications/update','admin/invite']);
 assert.equal(calls[0].body.nameChecked,true);assert.equal(calls[0].body.emailChecked,true);assert.equal(calls[0].body.contactOutcome,'happened');assert.equal(calls[1].body.note,note);assert.equal(calls[2].body.applicantId,applicant.id);assert.equal(calls[2].body.offer.monthlyMinor,20000);assert.equal(calls[2].body.personalMessage,values.personalMessage);
});

test('the current single-session owner still hands ownership to the second tab without a focus reclaim',()=>{
 const channels=new Map(),storage=new Map();const make=()=>{const win=new EventTarget();win.document=new EventTarget();win.crypto=crypto;win.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};win.BroadcastChannel=class{constructor(key){this.key=key;const peers=channels.get(key)||new Set();peers.add(this);channels.set(key,peers);}postMessage(value){for(const other of channels.get(this.key))if(other!==this)other.onmessage?.({data:value});}close(){channels.get(this.key).delete(this);}};return win;};
 const win=make(),other=make();let replaced=0;const first=claimSession('translation-regression',()=>replaced++,{win}),second=claimSession('translation-regression',()=>assert.fail('New owner replaced'),{win:other});
 assert.equal(replaced,1);assert.equal(first.active,false);assert.equal(second.active,true);win.dispatchEvent(new Event('focus'));first.dispose();assert.equal(second.active,true);second.dispose();
});

test('raw display labels are also detected through imported helper aliases',()=>{
 const source="import {panel as schedulePanel} from '../planner/ui.js';schedulePanel('Recurring schedule & activity',()=>{});";
 assert.ok(extract(source,'assets/admin/records.js').entries.some(row=>row.text==='Recurring schedule & activity'));
});
