import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {random,hash} from '../server/onboarding-core.js';
import {activateReadyClients} from '../server/client-lifecycle.js';
async function profile(f,id){await f.env.ONBOARDING_DB.prepare("INSERT OR IGNORE INTO planner_profiles(client_id,enabled,preferences,guides,updated_at,updated_by) VALUES (?1,1,'{}','{}',?2,'Coach')").bind(id,f.now).run();}
async function session(f,id){const token=random();await f.env.ONBOARDING_DB.prepare('INSERT INTO planner_sessions(token_hash,client_id,created_at,expires_at,last_activity_at) VALUES (?1,?2,?3,?4,?3)').bind(await hash(token),id,f.now,f.now+10*86400000).run();return {Cookie:'mg_client='+token};}
test('past documents stay scoped to the signed-in client and departure allows downloads for exactly seven days',async()=>{
 const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));await profile(f,inv.invite.clientId);
 const other=await f.invite('other@example.com'),otherBody=f.contract(other.token);otherBody.identity.email='other@example.com';await f.api('submit',otherBody);
 const headers=await session(f,inv.invite.clientId),own=(await f.env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_submissions WHERE client_id=?1 AND kind='contract'").bind(inv.invite.clientId).first()).id,otherId=(await f.env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_submissions WHERE client_id=?1 AND kind='contract'").bind(other.invite.clientId).first()).id;
 const list=await f.api('client/documents',{clientId:other.invite.clientId},false,headers);assert.equal(list.status,200);assert.deepEqual(list.body.documents.map(row=>row.id),[own]);assert.ok(list.body.documents[0].files.every(file=>file.id!=='record'&&!('key'in file)));
 for(const body of [{id:otherId,file:'document'},{id:own,file:'record'}])assert.equal((await f.service.route(f.request('client/document-file',body,false,headers),f.env)).status,404);
 const left=await f.api('admin/client-status',{clientId:inv.invite.clientId,status:'left'},true),until=left.body.status.portal_access_until;assert.equal(left.status,200);assert.equal(until,f.now+7*86400000);
 assert.equal((await f.api('client/day-save',{},false,headers)).body.code,'client_downloads_only');
 assert.equal((await f.service.route(f.request('client/document-file',{id:own,file:'document'},false,headers),f.env)).status,200);
 f.setNow(until-1);const fresh=await session(f,inv.invite.clientId);assert.equal((await f.api('client/bootstrap',{},false,fresh)).status,200);f.setNow(until);assert.equal((await f.api('client/documents',{},false,fresh)).status,401);
});
test('automatic activation needs paid, completed onboarding and respects a manual onboarding override',async()=>{
 const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));const id=inv.invite.clientId;
 await f.env.ONBOARDING_DB.prepare("INSERT INTO onboarding_submissions(id,invite_id,client_id,kind,name,email,created_at,manifest_key,receipt_hash,receipt_expires_at,request_hash,result_key) VALUES('test-questionnaire','test-questionnaire-invite',?1,'questionnaire','Client Example','client@example.com',?2,'test-manifest','test-receipt',?3,'test-request','test-result')").bind(id,f.now,f.now+100000).run();
 await activateReadyClients(f.env,f.now,id);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT status FROM coaching_clients WHERE id=?1').bind(id).first()).status,'onboarding');
 await f.env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET payment_status='paid' WHERE client_id=?1 AND kind='contract'").bind(id).run();
 await f.api('admin/client-status',{clientId:id,status:'onboarding'},true);await activateReadyClients(f.env,f.now,id);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT status FROM coaching_clients WHERE id=?1').bind(id).first()).status,'onboarding');
 await f.api('admin/client-status',{clientId:id,status:'automatic'},true);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT status FROM coaching_clients WHERE id=?1').bind(id).first()).status,'active');
});
test('withdrawal is recorded immediately and verified without automatically altering the contract or issuing a refund',async()=>{
 const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));const stamp=f.now;
 const result=await f.api('cancellation',{attempt:random(),name:'Client Example',email:'client@example.com',reference:'1:1 fitness coaching',type:'withdrawal'});assert.equal(result.status,201);assert.match(result.body.statement,/Withdrawal submitted/);
 const token=f.emails.findLast(mail=>mail.body?.includes('#verify=')).body.match(/#verify=([a-f0-9]{64})/)[1];f.setNow(stamp+1000);
 const verified=await f.api('cancellation-verify',{token});assert.equal(verified.status,200);assert.equal(verified.body.reviewRequired,true);const row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellations WHERE id=?1').bind(result.body.id).first();assert.equal(row.received_at,stamp);assert.equal(row.authenticated,1);assert.equal(row.status,'received');assert.equal(row.operation_id,null);
 f.setNow(stamp+86400000);assert.equal((await f.api('cancellation-verify',{token})).status,410);
});
