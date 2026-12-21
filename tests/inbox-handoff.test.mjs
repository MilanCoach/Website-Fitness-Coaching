import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createApplicants} from '../server/applicants.js';
import {createEnquiryInbox} from '../server/enquiry-inbox.js';

const details={name:'Alex Applicant',email:'alex@example.com',phone:'+33612345678',message:'My introduction.\n\nAnother paragraph.',contactMethod:'whatsapp_messaging'};
test('only the manually approved contract invitation hands the application to onboarding and preserves its identity',async()=>{
 const f=intakeFixture(),applicants=createApplicants({now:()=>f.now}),a=await applicants.receive(f.env,details,'manual-handoff'),enquiry=await createEnquiryInbox({now:()=>f.now}).receive(f.env,{...details,message:'A separate general question.'},'contact');
 const db=f.env.ONBOARDING_DB;
 for(const status of ['contacted','archived','new'])await f.api('admin/applications/update',{id:a.id,status,note:'Keep this note'},true);
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM coaching_clients').get().n,0,'Review and archive actions never create an onboarding client.');
 assert.equal((await f.api('admin/invite',{name:a.name,email:a.email,startDate:'2026-12-25'},true)).status,400);
 assert.equal((await f.api('admin/applications/list',{},true)).body.applications[0].status,'applicant');
 const sent=await f.api('admin/invite',{name:'Alex Reviewed',email:' ALEX@example.com '.trim(),startDate:'2026-12-25',approve:true},true);assert.equal(sent.status,201,JSON.stringify(sent.body));assert.equal(sent.body.clientId,a.client_id);
 const row=(await f.api('admin/applications/list',{},true)).body.applications[0];assert.equal(row.client_id,a.client_id);assert.equal(row.status,'invited');assert.equal(row.linked_client_status,'onboarding');assert.equal(row.review_status,'archived');assert.equal(row.note,'Keep this note');assert.equal(row.message,details.message);
 assert.equal((await f.api('admin/enquiries/list',{},true)).body.enquiries.find(r=>r.id===enquiry.id).review_status,'new','Contact messages are independent of contract invitations.');
 assert.deepEqual((await f.api('admin/inbox/counts',{},true)).body,{applications:0,enquiries:1,total:1});
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM coaching_clients').get().n,1);
 assert.equal((await f.api('admin/invite',{name:a.name,email:a.email,startDate:'2026-12-25',approve:true},true)).status,409,'A second invitation uses the existing client profile.');
});
test('an invitation from an existing client profile links the latest matching application without creating another client',async()=>{
 const f=intakeFixture(),inv=await f.invite(details.email),a=await createApplicants({now:()=>f.now}).receive(f.env,details,'existing-profile');
 await f.env.ONBOARDING_DB.prepare('INSERT INTO admin_notes(subject_id,note,revision,updated_at,updated_by) VALUES(?1,?2,1,?3,?4)').bind(a.client_id,'Application-only note',f.now,'Coach').run();
 await f.api('admin/revoke',{id:inv.invite.id},true);
 const sent=await f.api('admin/invite',{clientId:inv.invite.clientId,name:details.name,email:details.email,startDate:'2026-12-25',approve:true},true);assert.equal(sent.status,201,JSON.stringify(sent.body));
 const row=(await f.api('admin/applications/list',{},true)).body.applications[0];assert.equal(row.client_id,inv.invite.clientId);assert.equal(row.note,'Application-only note');assert.equal(row.status,'invited');assert.equal(f.env.ONBOARDING_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM coaching_clients').get().n,1);
});
