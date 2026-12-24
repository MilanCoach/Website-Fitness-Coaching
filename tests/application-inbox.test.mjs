import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {bookingFixture,mailLink,tokenFrom} from './booking-management-fixture.mjs';
import {createApplicants} from '../server/applicants.js';
import {createApplicationInbox} from '../server/application-inbox.js';
import {createHandler} from '../server/worker.js';
import {random} from '../server/onboarding-core.js';

const origin='https://coaching.example';
const details={name:'Alex Example',email:'alex@example.com',phone:'+33612345678',message:'First line.\n\nSecond line: <b>my own words</b>.',goals:'Build strength.\nTrain consistently.',obstacles:'Limited time.',contactMethod:'whatsapp_messaging',timeZone:'Europe/Berlin'};
async function seed(f,key='inbox-request'){return createApplicants({now:()=>f.now}).receive(f.env,details,key);}
const rows=async f=>(await f.api('admin/applications/list',{},true)).body.applications;
function publicFixture(){
  const f=bookingFixture();f.env.ONBOARDING_ORIGIN=origin;f.env.MAIL_FROM='coach@example.com';
  const handler=createHandler({fetch:f.fetch,now:()=>f.now,turnstileVerify:async()=>true});
  const api=async(path,body,headers={})=>{const response=await handler(f.request(path,body,headers),f.env);return {status:response.status,body:await response.json()};};
  return {...f,handler,api};
}
test('the Applications API requires admin authentication and same-origin POSTs',async()=>{
  const f=intakeFixture(),a=await seed(f);
  for(const action of ['list','update','delete'])assert.equal((await f.api('admin/applications/'+action,{id:a.id,status:'contacted'})).status,401);
  assert.equal((await f.api('admin/applications/delete',{id:a.id},true,{Origin:'https://other.example'})).status,403);
  const response=await f.service.route(new Request(origin+'/api/onboarding/admin/applications/delete',{headers:{Authorization:'Bearer '+f.env.ONBOARDING_ADMIN_PASSWORD}}),f.env);
  assert.equal(response.status,405);assert.equal((await rows(f)).length,1);
});
test('submitted paragraphs survive coach edits and inbox updates; a later public retry supplies the latest wording',async()=>{
  const f=intakeFixture(),a=await seed(f),applicants=createApplicants({now:()=>f.now});
  await applicants.review(f.env,{id:a.id,name:'Edited Name',email:'edited@example.com',contactMethod:'video',appointmentAt:null,contactOutcome:'',nameChecked:true,emailChecked:true},'Coach');
  const first=(await rows(f))[0];assert.equal(first.message,details.message);assert.equal(first.goals,details.goals);assert.equal(first.obstacles,details.obstacles);assert.equal(first.submitted.name,details.name);assert.equal(first.name,'Edited Name');assert.equal(first.submission_available,true);
  const saved=await f.api('admin/applications/update',{id:a.id,status:'contacted',note:'Private note.\nAnother paragraph.'},true);assert.equal(saved.status,200);assert.equal(saved.body.application.note,'Private note.\nAnother paragraph.');assert.equal(saved.body.application.review_status,'contacted');assert.equal(saved.body.application.contact_outcome,'happened');
  const retryMessage='Changed retry wording.\n\nStill my own paragraphs.',retryGoals='Other wording.\nSecond line.';
  await applicants.receive(f.env,{...details,message:retryMessage,goals:retryGoals},'inbox-request');
  const last=(await rows(f))[0];assert.equal(last.message,retryMessage);assert.equal(last.goals,retryGoals);assert.equal(last.review_status,'contacted');assert.equal((await rows(f)).length,1);
  assert.equal((await f.api('admin/invite',{applicantId:a.id,name:a.name,email:a.email,startDate:'2026-12-25',approve:true},true)).status,409,'inbox statuses do not bypass the existing onboarding checks');
});
test('archive remembers its previous status across reloads and invalid inbox edits are rejected',async()=>{
  const f=intakeFixture(),a=await seed(f);
  await f.api('admin/applications/update',{id:a.id,status:'contacted'},true);
  await f.api('admin/applications/update',{id:a.id,status:'archived'},true);
  await f.api('admin/applications/update',{id:a.id,status:'archived'},true);
  const archived=(await rows(f))[0];assert.equal(archived.archived_from,'contacted');assert.equal(archived.review_status,'archived');
  await f.api('admin/applications/update',{id:a.id,status:archived.archived_from},true);
  assert.equal((await rows(f))[0].review_status,'contacted');
  assert.equal((await f.api('admin/applications/update',{id:a.id,status:'invited'},true)).status,400);
  assert.equal((await f.api('admin/applications/update',{id:a.id,note:'x'.repeat(20001)},true)).status,400);
  assert.equal((await f.api('admin/applications/update',{id:'missing',status:'new'},true)).status,404);
  assert.equal((await rows(f))[0].review_status,'contacted');
});
test('delete removes application content and its private note and stays deleted when a booking retry arrives',async()=>{
  const f=intakeFixture(),a=await seed(f),db=f.env.ONBOARDING_DB;
  await db.prepare('INSERT INTO admin_notes(subject_id,note,revision,updated_at,updated_by) VALUES(?1,?2,1,?3,?)').bind(a.client_id,'Application-only note',f.now,'Coach').run();
  assert.equal((await rows(f))[0].note,'Application-only note');
  const remove=()=>f.api('admin/applications/delete',{id:a.id},true);
  assert.equal((await remove()).status,200);assert.equal((await remove()).status,200);assert.deepEqual(await rows(f),[]);
  assert.equal(await db.prepare('SELECT * FROM admin_notes WHERE subject_id=?1').bind(a.client_id).first(),null);
  await createApplicants({now:()=>f.now}).booked(f.env,'inbox-request',{...details,start:'2026-12-06T12:00:00Z'},{booking:{booking_id:'late-booking'},managedId:'late-managed'});
  const tombstone=await db.prepare('SELECT * FROM coaching_applicants WHERE id=?1').bind(a.id).first();
  assert.equal(tombstone.status,'deleted');assert.equal(tombstone.name,'');assert.equal(tombstone.email,'');assert.equal(tombstone.whatsapp_phone,null);assert.equal(tombstone.submission_json,'{}');assert.equal(tombstone.managed_id,null);assert.deepEqual(await rows(f),[]);
});
test('deleting an invited application preserves its actual client, signed contract, invoice and client note',async()=>{
  const f=intakeFixture(),a=await seed(f),db=f.env.ONBOARDING_DB,applicants=createApplicants({now:()=>f.now});
  await applicants.review(f.env,{id:a.id,name:a.name,email:a.email,contactMethod:'video',contactOutcome:'happened',appointmentAt:null,nameChecked:true,emailChecked:true},'Coach');
  assert.equal((await f.api('admin/invite',{applicantId:a.id,name:a.name,email:a.email,startDate:'2026-12-25',approve:true},true)).status,201);
  const token=f.newestToken(a.email),body=f.contract(token);body.identity.email=a.email;body.identity.name=a.name;
  assert.equal((await f.api('submit',body)).status,201);
  await db.prepare("INSERT INTO billing_snapshots(kind,id,mode,client_id,status,amount,currency,created_at,data,updated_at) VALUES('invoice','invoice-inbox-test','test',?1,'paid',18000,'eur',?2,'{}',?2)").bind(a.client_id,f.now).run();
  await db.prepare('INSERT INTO admin_notes(subject_id,note,revision,updated_at,updated_by) VALUES(?1,?2,1,?3,?4)').bind(a.client_id,'Keep this client note',f.now,'Coach').run();
  assert.equal((await rows(f))[0].status,'invited');
  const contract=await db.prepare('SELECT * FROM onboarding_submissions WHERE client_id=?1').bind(a.client_id).first(),bytes=f.objects.get('submissions/'+contract.id+'/record.json');
  assert.equal((await f.api('admin/applications/delete',{id:a.id},true)).status,200);
  assert.ok(await db.prepare('SELECT * FROM coaching_clients WHERE id=?1').bind(a.client_id).first());assert.deepEqual(await db.prepare('SELECT * FROM onboarding_submissions WHERE id=?1').bind(contract.id).first(),contract);assert.deepEqual(f.objects.get('submissions/'+contract.id+'/record.json'),bytes);
  assert.ok(await db.prepare("SELECT * FROM billing_snapshots WHERE id='invoice-inbox-test'").first());assert.equal((await db.prepare('SELECT note FROM admin_notes WHERE subject_id=?1').bind(a.client_id).first()).note,'Keep this client note');
});
test('WhatsApp submissions persist full text and send one brief admin alert linking directly to the application',async()=>{
  const f=publicFixture(),key='messaging-inbox-retry',body={...details,website:''};
  for(let i=0;i<2;i++)assert.equal((await f.api('/api/application',body,{'Idempotency-Key':key})).status,202);
  const applications=(await createApplicationInbox({now:()=>f.now}).list(f.env)).applications;assert.equal(applications.length,1);assert.equal(applications[0].message,details.message);assert.equal(applications[0].goals,details.goals);
  const alerts=f.emails.filter(m=>m.to===f.env.MAIL_TO);assert.equal(alerts.length,1);assert.match(alerts[0].body,new RegExp('/admin#view=applications&amp;id='+applications[0].id));assert.doesNotMatch(JSON.stringify(alerts[0]),/First line|my own words|Build strength|alex@example/);
});
test('confirmed calls have one alert, update with rescheduling and block deletion until cancellation',async()=>{
  const f=publicFixture(),start=f.future(1).start;
  const held=await f.api('/api/booking/hold',{ownerToken:random(),start});assert.equal(held.status,200);
  const submitted=await f.api('/api/book',{...details,contactMethod:'video',start,holdToken:held.body.holdToken,website:''},{'Idempotency-Key':'video-inbox'});assert.equal(submitted.status,202);
  assert.equal(f.emails.filter(m=>m.to===f.env.MAIL_TO).length,0,'unverified bookings do not alert the coach');
  const token=f.emails.find(m=>m.subject==='Confirm your booking').body.match(/#token=([a-f0-9]{64})/)[1];
  for(let i=0;i<2;i++)assert.equal((await f.api('/api/booking/verify',{token})).status,201);
  const inbox=createApplicationInbox({now:()=>f.now}),a=(await inbox.list(f.env)).applications[0],alerts=f.emails.filter(m=>m.to===f.env.MAIL_TO);
  assert.equal(alerts.length,1);assert.match(alerts[0].body,new RegExp('id='+a.id));assert.doesNotMatch(JSON.stringify(alerts[0]),/First line|my own words|alex@example/);assert.equal(a.booking_state,'confirmed');assert.equal(a.time_zone,'Europe/Berlin');assert.equal(a.message,details.message);
  const confirmation=f.emails.find(m=>m.subject==='Your call with Milan is booked'),guestToken=tokenFrom(mailLink(confirmation,'Change the time')),next=f.future(2).start;
  assert.equal((await f.api('/api/booking/reschedule',{token:guestToken,start:next,timeZone:'Pacific/Auckland'},{'Idempotency-Key':'inbox-reschedule'})).status,200);
  const moved=(await inbox.list(f.env)).applications[0];assert.equal(moved.appointment_at,Date.parse(next));assert.equal(moved.time_zone,'Pacific/Auckland');assert.equal(moved.submitted.timeZone,'Europe/Berlin');assert.equal(moved.message,details.message);
  const booking=await f.env.ANALYTICS_DB.prepare('SELECT * FROM managed_bookings').first(),eventCount=f.events.size;
  await assert.rejects(inbox.remove(f.env,{id:a.id}),{code:'application_has_upcoming_call',status:409});assert.deepEqual(await f.env.ANALYTICS_DB.prepare('SELECT * FROM managed_bookings').first(),booking);assert.equal(f.events.size,eventCount);assert.equal(f.rooms.size,1);
  const owner=f.newestLinks().ownerToken;assert.equal((await f.api('/api/booking/cancel',{token:owner,password:f.env.BOOKING_ADMIN_PASSWORD,reason:'',inviteToReschedule:true})).status,200);
  assert.equal((await inbox.list(f.env)).applications[0].booking_state,'cancelled');await inbox.remove(f.env,{id:a.id});assert.deepEqual((await inbox.list(f.env)).applications,[]);assert.equal(f.events.size,0);assert.equal(f.rooms.size,0);
});
test('WhatsApp audio call alerts deep-link too, while the general contact form stays separate',async()=>{
  const f=publicFixture(),start=f.future(1).start,held=await f.api('/api/booking/hold',{ownerToken:random(),start});
  await f.api('/api/book',{...details,contactMethod:'whatsapp_audio',start,holdToken:held.body.holdToken,website:''});
  const token=f.emails.find(m=>m.subject==='Confirm your booking').body.match(/#token=([a-f0-9]{64})/)[1];assert.equal((await f.api('/api/booking/verify',{token})).status,201);
  const a=(await createApplicationInbox({now:()=>f.now}).list(f.env)).applications[0],alert=f.emails.find(m=>m.to===f.env.MAIL_TO);assert.match(alert.body,new RegExp('id='+a.id));assert.doesNotMatch(JSON.stringify(alert),/First line|alex@example|33612345678/);
  assert.equal((await f.api('/api/contact',{name:'Contact Person',email:'question@example.com',message:'A separate general question.',website:''})).status,202);
  const contact=f.emails.filter(m=>m.to===f.env.MAIL_TO).at(-1);assert.doesNotMatch(contact.body,/#view=applications/);assert.equal((await createApplicationInbox({now:()=>f.now}).list(f.env)).applications.length,1);
});
