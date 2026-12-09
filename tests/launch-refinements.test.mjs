import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {emptyPlan,normalisePlan,clone,uid} from '../assets/planner/model.js';
import {mealPlanDifferences} from '../assets/planner/changes.js';
import {workflowGroups} from '../assets/admin/workflow.js';
import {validateTargets} from '../scripts/deploy-all.mjs';

test('authenticated admin traffic bypasses the public limiter while anonymous traffic stays limited',async()=>{
 const f=intakeFixture();let limited=0;f.env.REQUEST_LIMITER={limit:async()=>{limited++;return {success:false};}};
 assert.equal((await f.api('admin/list',{},true)).status,200);
 assert.equal((await f.api('admin/list')).status,401);
 assert.equal((await f.api('view',{token:'bad'})).status,429);
 assert.equal(limited,1);
});

test('required Access setup rejects the password fallback before a session can be created',async()=>{
 const f=intakeFixture();f.env.ONBOARDING_REQUIRE_ACCESS='true';
 const result=await f.api('admin/login',{password:f.env.ONBOARDING_ADMIN_PASSWORD});
 assert.equal(result.status,503);assert.equal(result.body.code,'admin_setup_required');
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM onboarding_admin_sessions').first()).n,0);
});

test('reviewing a document is persistent, idempotent and does not send anything to the client',async()=>{
 const f=intakeFixture(),inv=await f.invite(),accepted=await f.api('submit',f.contract(inv.token));
 assert.equal(accepted.status,201);const client=(await f.api('admin/list',{},true)).body.clients[0],id=client.contract.id,before=f.emails.length;
 assert.equal((await f.api('admin/document-reviewed',{id},true)).status,200);
 assert.equal((await f.api('admin/document-reviewed',{id},true)).status,200);
 const updated=(await f.api('admin/list',{},true)).body.clients[0];assert.deepEqual(updated.reviewedDocumentIds,[id]);
 assert.equal(updated.events.filter(event=>event.kind==='document_reviewed').length,1);assert.equal(f.emails.length,before);
});

test('issuing the next document completes the preceding contract review',async()=>{
 const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));
 assert.equal((await f.api('admin/questionnaire',{clientId:inv.invite.clientId},true)).status,201);
 const client=(await f.api('admin/list',{},true)).body.clients[0];assert.ok(client.reviewedDocumentIds.includes(client.contract.id));
});

test('document reviews, missing plans, awaiting questionnaires and change requests remain independent tasks',()=>{
 const contract={id:'contract',kind:'contract',created_at:1},questionnaire={id:'questionnaire',kind:'questionnaire',created_at:2};
 const client={id:'a',lifecycle:'active',contract,questionnaire,reviewedDocumentIds:['contract'],publishedPlanKinds:['training']};
 const groups=workflowGroups([client],[{id:'review',client_id:'a',submitted_at:3}]),count=id=>groups.find(group=>group.id===id).rows.length;
 assert.equal(count('contracts'),0);assert.equal(count('questionnaires'),1);assert.equal(count('training'),0);assert.equal(count('nutrition'),1);assert.equal(count('changes'),1);assert.equal(count('awaiting'),0);
 assert.equal(workflowGroups([{...client,questionnaire:null}]).find(group=>group.id==='awaiting').rows.length,1);
 assert.ok(workflowGroups([{...client,lifecycle:'left'}]).every(group=>group.rows.length===0));
});

test('a note beside a changed ingredient survives personal saves and review submission without changing the coach plan',async()=>{
 const f=intakeFixture(),inv=await f.invite(),service=createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF'),mail:{enqueue:async()=>{}}}),plan=emptyPlan();
 plan.meals=[{id:'breakfast',name:'Oats',ingredients:[{id:'oats',food:{id:'oats',name:'Oats',nutrients:{kcal:370}},quantity:80,unit:'g'}]}];
 const original=(await service.store.publish(f.env,{clientId:inv.invite.clientId,plan:normalisePlan(plan),baseVersionId:null,requestId:uid().replaceAll('-','')},'Coach','https://coaching.example')).version,copy=clone(original.plan);
 copy.meals[0].ingredients[0].quantity=100;const change=mealPlanDifferences(original.plan,copy)[0];copy.changeNotes={[change.key]:'I am hungry after breakfast.'};
 const saved=await service.diary.savePersonal(f.env,inv.invite.clientId,{baseVersionId:original.id,plan:copy,revision:0},'Client');assert.equal(saved.plan.changeNotes[change.key],'I am hungry after breakfast.');
 const request=await service.diary.submitReview(f.env,inv.invite.clientId,{baseVersionId:original.id,plan:saved.plan,note:'Please review'},'Client'),row=await f.env.ONBOARDING_DB.prepare('SELECT snapshot FROM planner_reviews WHERE id=?1').bind(request.id).first();
 assert.equal(mealPlanDifferences(original.plan,JSON.parse(row.snapshot))[0].note,'I am hungry after breakfast.');assert.equal((await service.store.latest(f.env,inv.invite.clientId,'nutrition')).plan.meals[0].ingredients[0].quantity,80);
});

test('deployment refuses shared client storage and live billing in the sandbox',()=>{
 const config=(name)=>({name,vars:{ONBOARDING_ORIGIN:'https://'+name+'.workers.dev',BILLING_ENVIRONMENT:name==='sandbox'?'test':'live'},d1_databases:[{binding:'ONBOARDING_DB',database_id:name+'-clients'},{binding:'ANALYTICS_DB',database_id:name+'-analytics'}],r2_buckets:[{binding:'ONBOARDING_FILES',bucket_name:name+'-files'}]}),live=config('live'),sandbox=config('sandbox');
 assert.doesNotThrow(()=>validateTargets(live,sandbox));const shared=clone(sandbox);shared.d1_databases=live.d1_databases;assert.throws(()=>validateTargets(live,shared),/separate/);sandbox.vars.BILLING_ENVIRONMENT='live';assert.throws(()=>validateTargets(live,sandbox),/test/);
});
