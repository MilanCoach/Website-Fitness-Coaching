import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {safe} from '../assets/planner/ui.js';
import {setLanguage} from '../assets/i18n/core.js';
import {nutritionText} from '../assets/planner/nutrition/locale.js';
import {adminText} from '../assets/admin/text.js';
import {mountWorkspace} from '../assets/admin/workspace.js';
import {quickFind} from '../assets/admin/workspace-data.js';
import {bookingFixture} from './booking-management-fixture.mjs';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createHandler} from '../server/worker.js';
import {createEnquiryInbox} from '../server/enquiry-inbox.js';
import {DEFAULT_CALL_CANCELLATION} from '../assets/coaching/call-cancellation.js';

function environment(t,html,cleanup=[]){
 const dom=new JSDOM('<!doctype html><body>'+html+'</body>',{url:'https://coaching.example/admin'}),w=dom.window;
 const globals={window:w,document:w.document,Node:w.Node,navigator:w.navigator,sessionStorage:w.sessionStorage,requestAnimationFrame:fn=>fn()};
 const previous=new Map(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const [key,value]of Object.entries(globals))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 t.after(()=>{for(const dispose of cleanup.reverse())dispose();dom.window.close();for(const [key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
 return w;
}

for(const inline of [true,false])test('localized '+(inline?'inline errors':'toasts')+' clear on retry and retain another action error',async t=>{
 environment(t,inline?'<main class="portal-content"></main>':'<main></main>');
 t.mock.timers.enable({apis:['setTimeout']});
 for(const language of ['de','fr','sr']){
  document.querySelectorAll('[role=alert]').forEach(node=>node.remove());setLanguage(language);
  let failed=true;const save=safe(()=>{if(failed)throw new Error('Check the highlighted field.');return 'saved';});
  await save();const message=nutritionText('Check the highlighted field.',language);
  assert.notEqual(message,'Check the highlighted field.');assert.equal(document.querySelector('[role=alert]').textContent,message);
  await safe(()=>{throw new Error('Private unrelated error');})();
  failed=false;assert.equal(await save(),'saved');
  assert.deepEqual([...document.querySelectorAll('[role=alert]')].map(node=>node.textContent),['Private unrelated error']);
 }
});

test('translated navigation keeps the Inbox count, onboarding in the client directory and old application routes',t=>{
 const cleanup=[];environment(t,'<main id="root"></main>',cleanup);
 const make=tag=>document.createElement(tag),shell=make('div'),sidebar=make('aside'),main=make('main'),content=make('div'),nav=make('nav'),footer=make('div'),session=make('span');
 document.querySelector('#root').append(shell);shell.append(sidebar,main);main.append(content);sidebar.append(nav,footer);
 const ctx={content,workspaceState:{},clients:[{id:'one',name:'Settings',lifecycle:'onboarding'}],applicants:[{id:'application-one',name:'Private name',review_status:'new'}],inboxCounts:{applications:1,enquiries:2,total:3},checkinData:{checkins:[],awaiting:[]},planReviews:[],requests:{pauses:[],cancellations:[]},workspaceRecords:{},billing:{invoices:[],accounts:[]},referralData:{},retentionTasks:[],go(){},refresh(){}};
 const workspace=mountWorkspace({shell,sidebar,main,content,nav,footer,getContext:()=>ctx,signOut(){},session});cleanup.push(()=>workspace.dispose());
 workspace.remember({view:'inbox'});
 for(const language of ['en','de','fr','sr']){
  setLanguage(language);
  const inbox=nav.querySelector('button[aria-label="'+adminText('Inbox',language)+'"]'),onboarding=nav.querySelector('button[aria-label="'+adminText('Onboarding',language)+'"]');
  assert.ok(inbox);assert.equal(inbox.getAttribute('aria-current'),'page');assert.equal(inbox.querySelector('.count').textContent,'3');
  assert.equal(onboarding,null,'Onboarding is a filter of the single Clients directory.');assert.ok(nav.querySelector('button[aria-label="'+adminText('Clients',language)+'"]'));
  assert.ok(quickFind(ctx,adminText('Inbox',language)).some(row=>row.route.view==='inbox'));
 }
 workspace.remember({view:'applicant',id:'application-one'});
 assert.equal(nav.querySelector('[aria-current="page"]').getAttribute('aria-label'),adminText('Inbox'));
 delete ctx.inboxCounts;workspace.redraw();assert.equal(nav.querySelector('[aria-current="page"] .count').textContent,'1');
});

test('localized contact receipts retain the brief owner alert and exact enquiry deep link',async()=>{
 const f=bookingFixture();f.env.ONBOARDING_ORIGIN='https://coaching.example';
 const handler=createHandler({fetch:f.fetch,now:()=>f.now}),details={name:'Nora Example',email:'nora@example.com',message:'Private paragraphs.\n\nKeep these words.',website:'',language:'fr'};
 const response=await handler(f.request('/api/contact',details),f.env);assert.equal(response.status,202);
 const [row]=(await createEnquiryInbox({now:()=>f.now}).list(f.env)).enquiries;assert.equal(row.message,details.message);
 const owner=f.emails.find(mail=>mail.to===f.env.MAIL_TO),receipt=f.emails.find(mail=>mail.to===details.email);
 assert.ok(owner);assert.ok(receipt);assert.match(receipt.body,/<html lang="fr">/);
 assert.match(owner.body,new RegExp('view=inbox&amp;tab=enquiries&amp;id='+row.id));
 assert.doesNotMatch(JSON.stringify(owner),/Private paragraphs|Keep these words|nora@example/);
});

test('French audio bookings keep their Inbox link and locale through a blank-message cancellation and retry',async()=>{
 const f=bookingFixture(),intake=intakeFixture();Object.assign(f.env,{ONBOARDING_ORIGIN:'https://coaching.example',ONBOARDING_FILES:intake.env.ONBOARDING_FILES,ONBOARDING_ADMIN_PASSWORD:intake.env.ONBOARDING_ADMIN_PASSWORD});
 const details={name:'Alex Audio',email:'audio@example.com',phone:'+33612345678',message:'Private booking note',website:'',contactMethod:'whatsapp_audio',start:new Date(f.now+864e5).toISOString(),timeZone:'Europe/Berlin',language:'fr'};
 const booked=await f.api('/api/book',details);assert.equal(booked.status,201,JSON.stringify(booked.body));
 const application=f.env.ONBOARDING_DB.sqlite.prepare('SELECT id FROM coaching_applicants').get(),owner=f.emails.find(mail=>mail.to===f.env.MAIL_TO),guest=f.emails.find(mail=>mail.to===details.email);
 assert.ok(application);assert.match(owner.body,new RegExp('view=applications&amp;id='+application.id));
 assert.doesNotMatch(JSON.stringify(owner),/Private booking note|audio@example/);assert.match(guest.body,/<html lang="fr">/);assert.match(guest.body,/WhatsApp/);
 const managed=f.env.ANALYTICS_DB.sqlite.prepare('SELECT id FROM managed_bookings').get();
 assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT language FROM managed_booking_languages WHERE managed_id=?').get(managed.id).language,'fr');
 const body={managedId:managed.id,attempt:crypto.randomUUID(),reason:'  \n ',inviteToReschedule:true};
 const request=()=>new Request('https://coaching.example/api/onboarding/admin/cancel-call',{method:'POST',headers:{Origin:'https://coaching.example','Content-Type':'application/json',Authorization:'Bearer '+f.env.ONBOARDING_ADMIN_PASSWORD},body:JSON.stringify(body)});
 assert.equal((await f.handle(request(),f.env)).status,200);assert.equal((await f.handle(request(),f.env)).status,200);
 const cancellations=f.emails.filter(mail=>mail.to===details.email&&mail.subject==='Ton appel a été annulé');assert.equal(cancellations.length,1);
 assert.match(cancellations[0].body,/<html lang="fr">/);assert.ok(cancellations[0].body.includes(DEFAULT_CALL_CANCELLATION));
 assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT reason FROM booking_change_operations').get().reason,DEFAULT_CALL_CANCELLATION);assert.equal(f.events.size,0);
});
