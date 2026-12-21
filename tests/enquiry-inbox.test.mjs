import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {bookingFixture,isBookingMail} from './booking-management-fixture.mjs';
import {createEnquiryInbox} from '../server/enquiry-inbox.js';
import {createHandler} from '../server/worker.js';
import {DEFAULT_CALL_CANCELLATION} from '../assets/coaching/call-cancellation.js';
import {EMAIL_TEMPLATES} from '../server/email-templates.js';

const details={name:'Nora Example',email:'nora@example.com',message:'First paragraph.\n\nSecond paragraph: <b>my words</b>.',website:''};
test('enquiries require admin auth and preserve paragraphs, private notes and archive status',async()=>{
 const f=intakeFixture(),inbox=createEnquiryInbox({now:()=>f.now}),a=await inbox.receive(f.env,details,'question-1');
 for(const action of ['list','update','delete'])assert.equal((await f.api('admin/enquiries/'+action,{id:a.id,status:'replied'})).status,401);
 assert.equal((await f.api('admin/enquiries/delete',{id:a.id},true,{Origin:'https://other.example'})).status,403);
 const list=()=>f.api('admin/enquiries/list',{},true);
 assert.equal((await list()).body.enquiries[0].message,details.message);
 assert.equal((await f.api('admin/enquiries/update',{id:a.id,status:'replied',note:'Private\n\nFollow-up'},true)).status,200);
 await f.api('admin/enquiries/update',{id:a.id,status:'archived'},true);await f.api('admin/enquiries/update',{id:a.id,status:'archived'},true);
 const archived=(await list()).body.enquiries[0];assert.equal(archived.archived_from,'replied');assert.equal(archived.note,'Private\n\nFollow-up');
 assert.equal((await f.api('admin/enquiries/update',{id:a.id,status:'contacted'},true)).status,400);
 assert.equal((await f.api('admin/enquiries/update',{id:a.id,note:'x'.repeat(20001)},true)).status,400);
 await f.api('admin/enquiries/update',{id:a.id,status:archived.archived_from},true);
 assert.equal((await list()).body.enquiries[0].review_status,'replied');
 assert.deepEqual((await f.api('admin/inbox/counts',{},true)).body,{applications:0,enquiries:0,total:0});
});
test('public contact submissions store once before a brief owner alert and never create clients or applications',async()=>{
 const f=bookingFixture();f.env.ONBOARDING_ORIGIN='https://coaching.example';const handler=createHandler({fetch:f.fetch,now:()=>f.now});
 const send=async(body=details,key='contact-key')=>{const response=await handler(f.request('/api/contact',body,{'Idempotency-Key':key}),f.env);return {status:response.status,body:await response.json()};};
 for(let i=0;i<2;i++)assert.equal((await send()).status,202);
 const inbox=createEnquiryInbox({now:()=>f.now}),rows=(await inbox.list(f.env)).enquiries;assert.equal(rows.length,1);assert.equal(rows[0].message,details.message);
 const alerts=f.emails.filter(m=>m.to===f.env.MAIL_TO);assert.equal(alerts.length,1);assert.match(alerts[0].body,new RegExp('view=inbox&amp;tab=enquiries&amp;id='+rows[0].id));assert.doesNotMatch(JSON.stringify(alerts[0]),/First paragraph|nora@example|my words/);
 assert.equal(f.env.ONBOARDING_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM coaching_clients').get().n,0);assert.equal(f.env.ONBOARDING_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM coaching_applicants').get().n,0);
 assert.equal((await send({...details,message:'A different question.'})).status,409);
 await inbox.remove(f.env,{id:rows[0].id});f.setNow(f.now+86400001);assert.equal((await send()).status,202);assert.deepEqual((await inbox.list(f.env)).enquiries,[]);assert.equal(f.emails.filter(m=>m.to===f.env.MAIL_TO).length,1);
 const tombstone=f.env.ONBOARDING_DB.sqlite.prepare('SELECT * FROM coaching_enquiries').get();for(const key of ['name','email','message','note'])assert.equal(tombstone[key],'');
});
test('a contact storage failure sends no misleading owner alert, and expired enquiries are cleaned',async()=>{
 const f=bookingFixture(),handler=createHandler({fetch:f.fetch,now:()=>f.now});delete f.env.ONBOARDING_DB;
 const response=await handler(f.request('/api/contact',details),f.env);assert.equal(response.status,503);assert.equal(f.emails.length,0);
 const g=intakeFixture(),inbox=createEnquiryInbox({now:()=>g.now});await inbox.receive(g.env,details,'expire');g.setNow(g.now+90*86400000);assert.deepEqual((await inbox.list(g.env)).enquiries,[]);await inbox.cleanup(g.env);assert.equal(g.env.ONBOARDING_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM coaching_enquiries').get().n,0);
});
for(const reason of [undefined,'',' \n '])test('blank cancellation input uses the shared default: '+JSON.stringify(reason),async()=>{
 const f=bookingFixture(),intake=intakeFixture();Object.assign(f.env,{ONBOARDING_FILES:intake.env.ONBOARDING_FILES,ONBOARDING_ADMIN_PASSWORD:intake.env.ONBOARDING_ADMIN_PASSWORD,ONBOARDING_ORIGIN:'https://coaching.example'});
 await f.book();const row=f.env.ANALYTICS_DB.sqlite.prepare('SELECT id FROM managed_bookings').get(),body={managedId:row.id,attempt:crypto.randomUUID(),reason,inviteToReschedule:true};
 const request=()=>new Request('https://coaching.example/api/onboarding/admin/cancel-call',{method:'POST',headers:{Origin:'https://coaching.example','Content-Type':'application/json',Authorization:'Bearer '+f.env.ONBOARDING_ADMIN_PASSWORD},body:JSON.stringify(body)});
 assert.equal((await f.handle(request(),f.env)).status,200);assert.equal((await f.handle(request(),f.env)).status,200);
 const sent=f.emails.filter(m=>isBookingMail(m,EMAIL_TEMPLATES.bookingCancelledGuest));assert.equal(sent.length,1);assert.ok(sent[0].body.includes(DEFAULT_CALL_CANCELLATION));assert.equal(f.events.size,0);assert.equal(f.rooms.size,0);
 assert.equal(f.env.ANALYTICS_DB.sqlite.prepare('SELECT reason FROM booking_change_operations').get().reason,DEFAULT_CALL_CANCELLATION);
});
