import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createReferrals} from '../server/referrals.js';
import {createApplicants} from '../server/applicants.js';
import {listClients} from '../server/onboarding-clients.js';
import {hash} from '../server/onboarding-core.js';
import {createClientDeletion} from '../server/client-deletion.js';

async function signed(f,email='client@example.com'){
 const invitation=await f.invite(email),body=f.contract(invitation.token);body.identity.email=email;body.identity.name=email.split('@')[0].replace(/[^a-z]/gi,' ')+' Example';
 const sent=await f.api('submit',body);assert.equal(sent.status,201,JSON.stringify(sent));
 return {...invitation,clientId:invitation.invite.clientId,result:sent.body};
}
test('a referral follows an ordinary enquiry into its separately issued contract without booking questions',async()=>{
 const f=intakeFixture(),referrer=await signed(f,'friend@example.com'),referrals=createReferrals({now:()=>f.now}),personal=await referrals.code(f.env,referrer.clientId),applicants=createApplicants({now:()=>f.now});
 assert.match(personal.url,/\/application\.html\?ref=MG-/);
 const applicant=await applicants.receive(f.env,{name:'New Applicant',email:'new@example.com',referralAttribution:{code:personal.code,capturedAt:f.now}},'normal-enquiry');
 assert.equal((await listClients(f.env,f.now)).applicants[0].referral_name,'friend Example');
 await applicants.review(f.env,{id:applicant.id,name:applicant.name,email:applicant.email,contactMethod:'whatsapp_messaging',contactOutcome:'happened',appointmentAt:null,nameChecked:true,emailChecked:true},'Coach');
 const invitation=await f.api('admin/invite',{applicantId:applicant.id,name:applicant.name,email:applicant.email,startDate:'2026-12-25',approve:true},true);assert.equal(invitation.status,201,JSON.stringify(invitation));
 const token=f.newestToken('new@example.com'),view=await f.api('view',{token});assert.equal(view.body.referral.saved,true);
 const contract=f.contract(token);contract.identity.email=applicant.email;contract.identity.name='New Applicant';assert.equal((await f.api('submit',contract)).status,201);
 assert.equal((await referrals.attribution(f.env,applicant.client_id)).confirmed,true);
 assert.equal((await referrals.dashboard(f.env)).claims.length,1);
 assert.equal((await referrals.summary(f.env,applicant.client_id)).balance,0,'capture/signing alone does not award usable credit');
});
test('admin can select a referrer before signing; explicit contract entry replaces pending first-link attribution',async()=>{
 const f=intakeFixture(),a=await signed(f,'first@example.com'),b=await signed(f,'second@example.com'),c=await f.invite('new@example.com'),r=createReferrals({now:()=>f.now}),aCode=await r.code(f.env,a.clientId),bCode=await r.code(f.env,b.clientId);
 const saved=await f.api('admin/referrals/save-attribution',{clientId:c.invite.clientId,referrerClientId:a.clientId,reason:'They told me during our call'},true);assert.equal(saved.status,200);
 assert.equal((await f.api('view',{token:c.token})).body.referral.saved,true);
 assert.equal((await f.api('invitation-referral',{token:c.token,code:bCode.code})).status,200);
 assert.equal((await r.attribution(f.env,c.invite.clientId)).code,bCode.code);
 await r.capture(f.env,c.invite.clientId,{code:aCode.code,capturedAt:f.now});assert.equal((await r.attribution(f.env,c.invite.clientId)).code,bCode.code);
 const body=f.contract(c.token);body.identity.email='new@example.com';body.identity.name='New Example';assert.equal((await f.api('submit',body)).status,201);
 assert.equal((await r.capture(f.env,c.invite.clientId,{code:aCode.code,capturedAt:f.now,explicit:true})).confirmed,true);
 assert.equal((await r.attribution(f.env,c.invite.clientId)).code,bCode.code);
});
test('questionnaire invitation exposes a stable share link before app installation and receipt exposes it after completion',async()=>{
 const f=intakeFixture(),client=await signed(f),sent=await f.api('admin/questionnaire',{clientId:client.clientId},true);assert.equal(sent.status,201);
 const token=f.newestToken(),view=await f.api('view',{token});assert.ok(view.body.referral.share.url);const first=view.body.referral.share.code;
 assert.equal((await f.api('view',{token})).body.referral.share.code,first);
 const result=await f.api('submit',{token,attempt:'a'.repeat(64),answers:{goals:'Build strength'},attachments:[],accurate:true});assert.equal(result.status,201,JSON.stringify(result));
 const receipt=await f.api('receipt',{receipt:result.body.receipt});assert.equal(receipt.body.referralShare.code,first);
});
test('client removal needs an authenticated preview, armed switch, matching email, and a fresh snapshot',async()=>{
 const f=intakeFixture(),client=await signed(f),preview=await f.api('admin/client-delete-preview',{clientId:client.clientId},true);assert.equal(preview.status,200);
 assert.equal((await f.api('admin/client-delete-confirm',{id:preview.body.id,email:'client@example.com'},true)).body.code,'deletion_safety_switch_required');
 assert.equal((await f.api('admin/client-delete-confirm',{id:preview.body.id,email:'wrong@example.com',safetySwitch:true},true)).body.code,'deletion_email_mismatch');
 assert.equal((await f.api('admin/client-delete-confirm',{id:preview.body.id,email:'client@example.com',safetySwitch:true})).status,401);
 await f.env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET updated_at=updated_at+1 WHERE id=?1').bind(client.clientId).run();
 assert.equal((await f.api('admin/client-delete-confirm',{id:preview.body.id,email:'client@example.com',safetySwitch:true},true)).body.code,'deletion_preview_changed');
});
test('removal revokes access, purges online coaching data, preserves signed evidence and does not touch another client',async()=>{
 const f=intakeFixture(),a=await signed(f),b=await signed(f,'other@example.com'),db=f.env.ONBOARDING_DB;
 await db.prepare("INSERT INTO planner_sessions(token_hash,client_id,created_at,expires_at,last_activity_at) VALUES(?1,?2,?3,?4,?3)").bind(await hash('a'.repeat(64)),a.clientId,f.now,f.now+86400000).run();
 await db.prepare("INSERT INTO planner_diaries(client_id,date,snapshot,revision,updated_at,updated_by) VALUES(?1,'2026-12-05','{}',1,?2,'Client')").bind(a.clientId,f.now).run();
 const signedRow=await db.prepare("SELECT id FROM onboarding_submissions WHERE client_id=?1 AND kind='contract'").bind(a.clientId).first(),original=f.objects.get('submissions/'+signedRow.id+'/record.json');
 const preview=await f.api('admin/client-delete-preview',{clientId:a.clientId},true),request={id:preview.body.id,email:'client@example.com',safetySwitch:true};
 const removed=await f.api('admin/client-delete-confirm',request,true);assert.equal(removed.status,200,JSON.stringify(removed));
 assert.equal((await listClients(f.env,f.now)).clients.some(c=>c.id===a.clientId),false);
 assert.equal((await listClients(f.env,f.now)).clients.some(c=>c.id===b.clientId),true);
 assert.equal(await db.prepare('SELECT * FROM planner_sessions WHERE client_id=?1').bind(a.clientId).first(),null);
 assert.equal(await db.prepare('SELECT * FROM planner_diaries WHERE client_id=?1').bind(a.clientId).first(),null);
 assert.deepEqual(f.objects.get('submissions/'+signedRow.id+'/record.json'),original);
 assert.equal((await f.api('receipt',{receipt:a.result.receipt})).status,410);
 assert.equal((await f.api('admin/client-status',{clientId:a.clientId,status:'active'},true)).status,404);
 assert.equal((await f.api('admin/client-delete-confirm',request,true)).status,200,'retry is idempotent');
});
test('active recurring billing and expired deletion previews cannot remove a client',async()=>{
 const f=intakeFixture(),a=await signed(f),db=f.env.ONBOARDING_DB;
 await db.prepare("INSERT INTO billing_accounts(client_id,mode,customer_id,subscription_id,coaching_start,offer,status,created_at,updated_at) VALUES(?1,'test','cus_example','sub_example','2026-12-25','{}','active',?2,?2)").bind(a.clientId,f.now).run();
 const preview=await f.api('admin/client-delete-preview',{clientId:a.clientId},true);assert.ok(preview.body.blockers.length);
 assert.equal((await f.api('admin/client-delete-confirm',{id:preview.body.id,email:'client@example.com',safetySwitch:true},true)).body.code,'deletion_billing_or_submission_active');
 await db.prepare("UPDATE billing_accounts SET status='canceled' WHERE client_id=?1").bind(a.clientId).run();
 const fresh=await f.api('admin/client-delete-preview',{clientId:a.clientId},true);f.setNow(f.now+5*60000);
 assert.equal((await f.api('admin/client-delete-confirm',{id:fresh.body.id,email:'client@example.com',safetySwitch:true},true)).body.code,'deletion_preview_expired');
});
test('public example pages load without database or invitations while real forms still require private credentials',async()=>{
 const f=intakeFixture();f.env.ASSETS={fetch:async()=>new Response('<html>form</html>',{headers:{'Content-Type':'text/html'}})};
 for(const path of ['/onboarding/example/contract','/onboarding/example/questionnaire','/onboarding/example/payment']){
  const response=await f.service.route(new Request('https://coaching.example'+path),{ASSETS:f.env.ASSETS});assert.equal(response.status,200);
 }
 assert.equal((await f.api('view',{})).status,410);
 assert.equal((await f.api('submit',{token:'e'.repeat(64),attempt:'a'.repeat(64)})).status,410);
});
test('a removed client’s code stops accepting new attribution; failed attachment cleanup retries without restoring their profile',async()=>{
 const f=intakeFixture(),client=await signed(f),r=createReferrals({now:()=>f.now}),personal=await r.code(f.env,client.clientId);
 await f.api('admin/questionnaire',{clientId:client.clientId},true);const token=f.newestToken(),submitted=await f.api('submit',{token,attempt:'a'.repeat(64),answers:{goals:'Build strength'},attachments:[],accurate:true});assert.equal(submitted.status,201);
 const questionnaire=await f.env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_submissions WHERE client_id=?1 AND kind='questionnaire'").bind(client.clientId).first(),key='submissions/'+questionnaire.id+'/record.json';assert.ok(f.objects.has(key));
 const preview=await f.api('admin/client-delete-preview',{clientId:client.clientId},true),original=f.env.ONBOARDING_FILES.delete;f.env.ONBOARDING_FILES.delete=async()=>{throw new Error('Temporary object-storage failure');};
 const removed=await f.api('admin/client-delete-confirm',{id:preview.body.id,email:'client@example.com',safetySwitch:true},true);assert.equal(removed.status,200);assert.equal(removed.body.filesPending,true);assert.ok(f.objects.has(key));
 assert.equal((await f.api('referral-check',{code:personal.code})).body.valid,false);
 f.env.ONBOARDING_FILES.delete=original;await createClientDeletion({now:()=>f.now}).cleanup(f.env);assert.equal(f.objects.has(key),false);assert.equal((await listClients(f.env,f.now)).clients.length,0);
});
