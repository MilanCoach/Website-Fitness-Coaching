import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {emptyPlan,normalisePlan,uid} from '../assets/planner/model.js';
import {taskQueue,quickFind,clientRoute} from '../assets/admin/workspace-data.js';

async function fixture(){const f=intakeFixture(),inv=await f.invite('alex@example.com'),clientId=inv.invite.clientId,planner=createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF-1.7 fixture'),mail:{enqueue:async()=>{}}});return {...f,clientId,planner};}

test('oldest work compares seconds, milliseconds and ISO dates using the date the work arrived',()=>{
 const stamp=date=>Date.parse('2026-12-'+date+'T12:00:00Z');
 const ctx={clients:[],applicants:[{id:'future-call',name:'Alex',created_at:stamp('09'),appointment_at:stamp('30')}],planReviews:[{id:'undated',kind:'nutrition',submitted_at:'invalid'}],checkinData:{checkins:[{submission_id:'review',created_at:stamp('12'),week_start:'2026-12-01',week_end:'2026-12-07'}],awaiting:[]},billing:{accounts:[],invoices:[{id:'early',status:'open',amountRemaining:20000,created:stamp('08')/1000}]},requests:{pauses:[],cancellations:[]},referralData:{reviews:[{id:'later',kind:'credit',created_at:'2026-12-18T12:00:00Z',status:'open'}]}};
 const tasks=taskQueue(ctx);
 assert.deepEqual(tasks.map(row=>row.id),['invoice:early','applicant:future-call','checkin:review','referral:later','request:nutrition:undated']);
 assert.deepEqual(tasks.slice(0,4).map(row=>row.stamp),['08','09','12','18'].map(stamp));
 assert.equal(tasks[1].appointmentAt,stamp('30'));assert.equal(tasks[1].stamp,stamp('09'));
 assert.equal(tasks.at(-1).stamp,0);
});

test('coach calendar reads include existing shifts without detecting missed workouts or writing client state',async()=>{
 const f=await fixture(),plan=emptyPlan('training');plan.routines=[{id:'upper',name:'Upper',exercises:[]}];await f.planner.store.publish(f.env,{clientId:f.clientId,plan:normalisePlan(plan),baseVersionId:null,requestId:uid()},'Coach','https://coaching.example');
 const profile=await f.planner.store.profile(f.env,f.clientId);profile.preferences.homeSchedule={weightDaily:true,workouts:[{templateId:'upper',weekdays:[1]}],cardio:{}};await f.planner.store.saveProfile(f.env,f.clientId,profile,'Coach',{admin:true});
 const before=f.env.ONBOARDING_DB.sqlite.prepare('SELECT * FROM planner_schedule_state').all();const result=await f.api('admin/plans/schedule-calendar',{clientId:f.clientId,start:'2026-12-05',end:'2026-12-18',timeZone:'Europe/Berlin'},true);assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.body.days.length,14);assert.deepEqual(result.body.days.filter(row=>row.workouts.length).map(row=>row.date),['2026-12-07','2026-12-14']);assert.deepEqual(f.env.ONBOARDING_DB.sqlite.prepare('SELECT * FROM planner_schedule_state').all(),before);
 assert.equal((await f.api('admin/plans/schedule-calendar',{clientId:f.clientId,start:'2026-01-01',end:'2026-12-31'},true)).status,400);
 assert.equal((await f.api('admin/plans/schedule-calendar',{start:'2026-12-05',end:'2026-12-06'},true)).status,400);
 assert.equal((await f.api('admin/plans/schedule-calendar',{clientId:'missing',start:'2026-12-05',end:'2026-12-06'},true)).status,404);
 assert.equal((await f.api('admin/plans/schedule-calendar',{clientId:f.clientId,start:'2026-12-05',end:'2026-12-06'})).status,401);
});

test('coach day references retain real diary revisions and unlogged states',async()=>{
 const f=await fixture(),plan=emptyPlan();plan.mode='targets';plan.targets.kcal=2400;await f.planner.store.publish(f.env,{clientId:f.clientId,plan:normalisePlan(plan),baseVersionId:null,requestId:uid()},'Coach','https://coaching.example');
 const input={clientId:f.clientId,date:'2026-12-05',timeZone:'Europe/Berlin'},first=await f.api('admin/plans/day',input,true);assert.equal(first.status,200);assert.equal(first.body.revision,0);assert.equal(first.body.complete,false);assert.equal(first.body.targets.kcal,2400);assert.equal(f.env.ONBOARDING_DB.sqlite.prepare('SELECT COUNT(*) AS n FROM planner_diaries').get().n,0);
 await f.planner.diary.saveDay(f.env,f.clientId,{day:first.body},'client:'+f.clientId);const saved=await f.api('admin/plans/day',input,true);assert.equal(saved.body.revision,1);assert.equal(saved.body.complete,false);assert.equal((await f.api('admin/plans/day',input)).status,401);const activity=await f.api('admin/plans/activity',{clientId:f.clientId},true);assert.equal(activity.status,200);assert.ok(activity.body.events.some(row=>row.kind==='plan_published'));assert.equal((await f.api('admin/plans/activity',{clientId:f.clientId})).status,401);
});

test('coach training views omit persistent client pins and unfinished client drafts',async()=>{
 const f=await fixture();await f.planner.training.save(f.env,f.clientId,{kind:'pin',id:'press',operationId:uid(),revision:0,value:{note:'Private device preference'}},'client:'+f.clientId);
 const raw=await f.planner.training.state(f.env,f.clientId);assert.equal(raw.pins.length,1);
 const result=await f.api('admin/plans/training-state',{clientId:f.clientId},true);assert.equal(result.status,200);assert.deepEqual(result.body.pins,[]);assert.deepEqual(result.body.drafts,[]);assert.equal(JSON.stringify(result.body).includes('Private device preference'),false);
});

test('custom-food editing uses actual revision metadata and rejects stale updates',async()=>{
 const f=await fixture(),food={name:'Coach oats',source:'Coach custom food',nutrients:{kcal:370},conversions:{}};const saved=await f.api('admin/plans/save-food',{food},true);assert.equal(saved.status,200,JSON.stringify(saved));const listed=await f.api('admin/plans/foods',{},true),entry=listed.body.entries.find(row=>row.id===saved.body.food.id);assert.equal(entry.revision,1);assert.equal(entry.food.name,'Coach oats');
 const updated=await f.api('admin/plans/save-food',{id:entry.id,revision:entry.revision,food:{...entry.food,name:'Oats renamed'}},true);assert.equal(updated.status,200);assert.equal(updated.body.revision,2);assert.equal((await f.api('admin/plans/save-food',{id:entry.id,revision:1,food:entry.food},true)).status,409);
});

test('work queue preserves manual delivery, document reviews and both plan-request routes',()=>{
 const now=Date.now(),client={id:'a',name:'Alex Morgan',email:'alex@example.com',lifecycle:'active',contract:{id:'contract',created_at:now},questionnaire:{id:'q',created_at:now},reviewedDocumentIds:[],publishedPlanKinds:['training','nutrition'],whatsapp_phone:'+491234',whatsapp_verified_at:null,portalSetups:[{id:'setup',code_requested_at:now,code_expires_at:now+60000}],downloads:[{id:'download',manual_requested_at:now,expires_at:now+60000}]};
 const ctx={clients:[client],applicants:[],planReviews:[{id:'training-request',client_id:'a',kind:'training'},{id:'nutrition-request',client_id:'a',kind:'nutrition'}],checkinData:{checkins:[],awaiting:[{id:'checkin',client_id:'a',week:{start:'2026-12-01',end:'2026-12-07'},delivery_channel:'whatsapp_manual'}]},billing:{accounts:[],invoices:[]},requests:{pauses:[],cancellations:[]}},tasks=taskQueue(ctx);
 for(const action of ['verify','setup','download','checkin-message'])assert.ok(tasks.some(row=>row.action===action));assert.equal(tasks.filter(row=>row.document).length,2);assert.equal(tasks.find(row=>row.id==='request:training:training-request').route.trainingTab,'requests');assert.equal(tasks.find(row=>row.id==='request:nutrition:nutrition-request').route.planTab,'requests');
 assert.deepEqual(quickFind(ctx,'alex training')[0].route,clientRoute('a','training'));assert.equal(quickFind(ctx,'alex billing')[0].detail,'Billing');assert.equal(quickFind(ctx,'does not exist').length,0);
});
