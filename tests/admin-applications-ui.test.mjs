import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {renderApplications} from '../assets/admin/applications.js';
import {renderInbox} from '../assets/admin/inbox.js';
import {DEFAULT_CALL_CANCELLATION} from '../assets/coaching/call-cancellation.js';

const first={id:'application-emma',name:'Emma Fischer',email:'emma.fischer+coaching@example.com',whatsapp_phone:'+49 151 23456789',contact_method:'whatsapp_messaging',created_at:1797849240000,review_status:'new',status:'new',booking_state:'not_required',message:'A first paragraph.\n\nA second paragraph, with <img src=x onerror=alert(1)> written as text.',goals:'I want to feel stronger.\nThree training sessions each week.',time_zone:'Europe/Berlin',note:'Keep this private note.'};
const second={id:'application-lucas',name:'Lucas Weber',email:'lucas@example.com',whatsapp_phone:'',contact_method:'video',created_at:1797768720000,review_status:'contacted',status:'reviewed',appointment_at:1797944400000,meeting_url:'https://zoom.example/meeting',booking_state:'confirmed',message:'I work shifts and want a training routine.',goals:'',time_zone:'Europe/Berlin',note:''};
const third={id:'application-nora',name:'Nora Laurent',email:'nora@example.com',whatsapp_phone:'+49 176 23456789',contact_method:'whatsapp_audio',created_at:1797671280000,review_status:'archived',status:'new',booking_state:'cancelled',message:'Please contact me next month.',goals:'',time_zone:'Europe/Berlin',note:''};
const event=type=>new window.Event(type,{bubbles:true});
async function until(predicate){for(let i=0;i<100;i++){if(await predicate())return;await new Promise(resolve=>setImmediate(resolve));}assert.fail('Expected application UI state did not appear.');}

async function setup(t,initial=[first,second,third],kind='applications'){
 const resultKey=kind==='enquiries'?'enquiry':'application';
 const dom=new JSDOM('<!doctype html><body class="mg-workspace"><main></main></body>',{url:'https://coaching.example/admin#view=applications'}),w=dom.window;
 const globals={window:w,document:w.document,Node:w.Node,Event:w.Event,CustomEvent:w.CustomEvent,FormData:w.FormData,HTMLElement:w.HTMLElement,requestAnimationFrame:fn=>setTimeout(fn,0)};
 const previous=new Map(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const [key,value]of Object.entries(globals))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(value){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 const root=w.document.querySelector('main'),calls=[],confirmations=[],errors=[],flashes=[];let rows=structuredClone(initial),confirmation=false,failSave=false;
 const ctx={content:root,workspaceState:{},api:async(action,input={})=>{
  calls.push({action,input:structuredClone(input)});
  if(action==='admin/'+kind+'/list')return {[kind]:structuredClone(rows)};
  if(action==='admin/'+kind+'/update'){
   if(failSave)throw new Error('Connection interrupted. Please try again.');
   const row=rows.find(item=>item.id===input.id);assert.ok(row,'The update refers to an existing application.');
   if(input.status!==undefined)row.review_status=input.status;
   if(input.note!==undefined)row.note=input.note;
   return {[resultKey]:structuredClone(row)};
  }
  if(action==='admin/'+kind+'/delete'){rows=rows.filter(row=>row.id!==input.id);return {ok:true};}
  throw new Error('Unexpected API action '+action);
 },confirmPanel:async(title,content,label)=>{confirmations.push({title,text:content.textContent,label});return confirmation;},flash:message=>flashes.push(message),error:error=>errors.push(error),invalidateViews(){},refresh:async()=>{},go:async()=>{}};
 const render=async(page={view:'applications'})=>{root.replaceChildren();await renderApplications(ctx,page,{enquiry:kind==='enquiries'});};
 t.after(()=>{dom.window.close();for(const [key,descriptor]of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}});
 await render();
 return {ctx,root,calls,confirmations,errors,flashes,render,rows:()=>rows,setConfirmation:value=>confirmation=value,failSave:value=>failSave=value};
}
const action=(root,name)=>root.querySelector('[data-application-action="'+name+'"]');
const choose=async(root,id)=>{root.querySelector('[data-application-id="'+id+'"]').click();await until(()=>root.querySelector('.applications-detail')?.textContent.includes(id==='application-emma'?'Emma Fischer':id==='application-lucas'?'Lucas Weber':'Nora Laurent'));};

test('contact details use native email and WhatsApp links and reject unsafe contact values',async t=>{
 const {root,ctx,render}=await setup(t);
 const links=[...root.querySelectorAll('.applications-detail a.applications-contact-link')],email=links.find(link=>link.protocol==='mailto:'),whatsapp=links.find(link=>link.href.startsWith('https://wa.me/'));
 assert.ok(email,'Email is a tappable native mail link.');
 assert.equal(decodeURIComponent(email.getAttribute('href').slice(7)),first.email);
 assert.equal(whatsapp?.getAttribute('href'),'https://wa.me/4915123456789');
 assert.ok(whatsapp.textContent.includes(first.whatsapp_phone),'The submitted phone number remains visible.');
 assert.ok(email.textContent.includes(first.email),'The submitted email remains visible.');
 ctx.api=async()=>({applications:[{...first,email:'emma@example.com\r\nbcc:other@example.com',whatsapp_phone:'javascript:alert(1)'}]});
 await render();
 assert.equal(root.querySelectorAll('.applications-detail a.applications-contact-link').length,0,'Malformed contact values cannot become actionable URLs.');
});

test('all submitted prose stays readable, multiline and safe while bookings retain their context',async t=>{
 const {root}=await setup(t),messages=[...root.querySelectorAll('.applications-detail .applications-message')];
 assert.equal(messages.length,2,'The common message and WhatsApp introduction have separate reading blocks.');
 assert.ok(messages.some(node=>node.textContent===first.message));
 assert.ok(messages.some(node=>node.textContent===first.goals));
 assert.equal(root.querySelector('.applications-detail img'),null,'Submitted markup is displayed as literal text.');
 assert.notEqual(messages[0].closest('section'),messages[1].closest('section'),'The two responses have separate labels and sections.');
 await choose(root,second.id);
 const detail=root.querySelector('.applications-detail');
 assert.match(detail.textContent,/Video call/);
 assert.match(detail.textContent,/Confirmed|confirmed/);
 assert.match(detail.textContent,/Europe\/Berlin/);
 assert.ok(detail.querySelector('a[href="https://zoom.example/meeting"]'),'The saved call link remains accessible.');
});

test('search and status filters work and archive Undo restores the previous contacted status',async t=>{
 const {root,calls,rows}=await setup(t);
 const search=root.querySelector('#applications-search');search.value='lucas@example.com';search.dispatchEvent(event('input'));
 assert.equal(root.querySelectorAll('[data-application-id]').length,1);assert.equal(root.querySelector('[data-application-id]').dataset.applicationId,second.id);
 search.value='';search.dispatchEvent(event('input'));
 root.querySelector('[data-application-filter="contacted"]').click();
 assert.equal(root.querySelectorAll('[data-application-id]').length,1);assert.match(root.querySelector('.applications-detail').textContent,/Lucas Weber/);
 action(root,'archive').click();await until(()=>rows().find(row=>row.id===second.id).review_status==='archived');
 assert.ok(calls.some(call=>call.action==='admin/applications/update'&&call.input.id===second.id&&call.input.status==='archived'));
 await until(()=>action(root,'undo')&&!action(root,'undo').disabled);const undo=action(root,'undo');assert.ok(undo,'Archiving offers an immediate Undo.');undo.click();
 await until(()=>rows().find(row=>row.id===second.id).review_status==='contacted'&&action(root,'archive')&&!action(root,'archive').disabled);
 root.querySelector('[data-application-filter="archived"]').click();assert.equal(root.querySelectorAll('[data-application-id]').length,1);assert.equal(root.querySelector('[data-application-id]').dataset.applicationId,third.id);
 await until(()=>action(root,'restore')&&!action(root,'restore').disabled);action(root,'restore').click();await until(()=>rows().find(row=>row.id===third.id).review_status!=='archived');
});

test('delete names the applicant, sends nothing on cancellation, and removes only the confirmed application',async t=>{
 const {root,calls,confirmations,setConfirmation,rows}=await setup(t);
 const deleteButton=action(root,'delete');assert.ok(deleteButton,'Delete is a standalone visible control.');
 deleteButton.click();await until(()=>confirmations.length===1);
 assert.match(confirmations[0].title+' '+confirmations[0].text,/Emma Fischer/);assert.equal(confirmations[0].label,'Delete application');
 assert.equal(calls.filter(call=>call.action==='admin/applications/delete').length,0);
 assert.equal(rows().length,3);
 setConfirmation(true);action(root,'delete').click();await until(()=>rows().length===2);
 assert.deepEqual(calls.filter(call=>call.action==='admin/applications/delete').map(call=>call.input),[{id:first.id}]);
 assert.ok(rows().some(row=>row.id===second.id));assert.equal(root.querySelector('[data-application-id="'+first.id+'"]'),null);
});

test('unsaved notes survive refresh and a failed save, then save the retained draft',async t=>{
 const {root,render,failSave,rows,errors}=await setup(t);
 const draft='Follow up about the shift schedule.\nAsk what training has felt like.';
 const input=root.querySelector('#applications-note');input.value=draft;input.dispatchEvent(event('input'));
 await render();assert.equal(root.querySelector('#applications-note').value,draft,'Refreshing the page retains its unsaved draft.');
 failSave(true);action(root,'save-note').click();await until(()=>errors.length||root.textContent.includes('Connection interrupted'));
 assert.equal(root.querySelector('#applications-note').value,draft);assert.equal(rows()[0].note,first.note);
 failSave(false);action(root,'save-note').click();await until(()=>rows()[0].note===draft);
 await render();assert.equal(root.querySelector('#applications-note').value,draft);
});


test('email application links select their record across filters and refresh preserves a later selection',async t=>{
 const {root,render}=await setup(t);
 root.querySelector('[data-application-filter="new"]').click();
 const search=root.querySelector('#applications-search');search.value='emma';search.dispatchEvent(event('input'));
 await render({view:'applications',id:third.id});
 assert.match(root.querySelector('.applications-detail').textContent,/Nora Laurent/);
 assert.equal(root.querySelector('[data-application-filter="archived"]').getAttribute('aria-pressed'),'true');
 assert.equal(root.querySelector('#applications-search').value,'');
 await render({view:'applications',id:first.id});
 assert.match(root.querySelector('.applications-detail').textContent,/Emma Fischer/);
 await choose(root,second.id);
 await render({view:'applications',id:first.id});
 assert.match(root.querySelector('.applications-detail').textContent,/Lucas Weber/,'A dashboard refresh does not return to the original email link after another applicant was selected.');
});

test('enquiries use the same reading layout with native email, manual Replied and an independent archive',async t=>{
 const enquiry={id:'enquiry-one',name:'Nora Contact',email:'nora@example.com',message:'A question.\n\nA second paragraph.',review_status:'new',created_at:Date.now(),note:''};
 const {root,ctx,calls,rows}=await setup(t,[enquiry],'enquiries');
 assert.ok(root.querySelector('a[href="mailto:nora@example.com"]'));assert.equal(root.querySelectorAll('a[href^="https://wa.me/"]').length,0);assert.equal(root.querySelector('.applications-message').textContent,enquiry.message);
 action(root,'replied').click();await until(()=>rows()[0].review_status==='replied'&&action(root,'archive')&&!action(root,'archive').disabled);
 action(root,'archive').click();await until(()=>rows()[0].review_status==='archived'&&action(root,'undo')&&!action(root,'undo').disabled);action(root,'undo').click();await until(()=>rows()[0].review_status==='replied');
 assert.ok(calls.every(call=>!call.action.includes('applications')));
 root.replaceChildren();ctx.inboxCounts={applications:2,enquiries:1};await renderInbox(ctx,{view:'inbox',tab:'enquiries',id:enquiry.id});assert.equal(root.querySelector('h1').textContent,'Inbox');assert.equal(root.querySelector('[data-inbox-tab="enquiries"]').getAttribute('aria-pressed'),'true');assert.ok(root.querySelector('.applications-detail').textContent.includes('Nora Contact'));
});
test('upcoming call cancellation previews the shared default and prevents deletion until cancelled',async t=>{
 const upcoming={...second,managed_id:'managed-call',appointment_at:Date.now()+86400000};const {root,ctx,calls,confirmations,setConfirmation,rows}=await setup(t,[upcoming]);
 let dialogFields;ctx.dialog=async(title,note,fields)=>{dialogFields=fields;return {reason:' \n ',inviteToReschedule:true};};
 const original=ctx.api;ctx.api=async(action,input)=>{if(action==='admin/cancel-call'){calls.push({action,input});rows()[0].booking_state='cancelled';return {ok:true};}return original(action,input);};
 action(root,'delete').click();await until(()=>root.textContent.includes('Cancel the upcoming call'));assert.equal(confirmations.length,0);assert.equal(calls.some(c=>c.action==='admin/applications/delete'),false);
 action(root,'cancel-call').click();await until(()=>confirmations.length===1);assert.ok(confirmations[0].text.includes(DEFAULT_CALL_CANCELLATION));assert.equal(dialogFields.find(f=>f.name==='reason').required,false);assert.equal(calls.some(c=>c.action==='admin/cancel-call'),false);
 setConfirmation(true);action(root,'cancel-call').click();await until(()=>rows()[0].booking_state==='cancelled'&&!action(root,'cancel-call'));
 assert.equal(calls.find(c=>c.action==='admin/cancel-call').input.reason,DEFAULT_CALL_CANCELLATION);
 action(root,'delete').click();await until(()=>rows().length===0);
});
