import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {intakeFixture} from './onboarding-fixture.mjs';
import {emptyPlan,normalisePlan,uid} from '../assets/planner/model.js';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {reminderTimestamp,reminderAfterDays,whatsappWebLink,normaliseReminderConfig} from '../assets/coaching/reminder-model.js';
import {taskQueue} from '../assets/admin/workspace-data.js';

async function fixture(){const f=intakeFixture(),inv=await f.invite();return Object.assign(f,{clientId:inv.invite.clientId,planner:createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF test'),mail:{enqueue:async()=>{}}})});}
const api=(f,action,input={})=>f.api('admin/plans/'+action,input,true);
const ok=result=>{assert.equal(result.status,200,JSON.stringify(result));return result.body;};
const state=async f=>ok(await api(f,'reminders'));
const save=async(f,overrides={})=>ok(await api(f,'reminder-rule-save',{clientId:f.clientId,title:'Check how the change worked',note:'Ask about their actual experience.',revision:0,config:{trigger:'date',startAt:f.now,time:'09:00',offsetDays:0,intervalDays:0,cadence:'completion'},...overrides}));
const act=async(f,item,action,extra={})=>ok(await api(f,'reminder-item',{id:item.id,revision:item.revision,action,...extra}));

test('migration preserves existing client follow-ups, completed history and snoozes without duplicating them',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("CREATE TABLE coaching_clients(id TEXT PRIMARY KEY,deleted_at INTEGER);CREATE TABLE admin_followups(id TEXT PRIMARY KEY,client_id TEXT,title TEXT,due_at INTEGER,completed_at INTEGER,revision INTEGER,updated_at INTEGER,updated_by TEXT);CREATE TABLE admin_task_snoozes(task_id TEXT PRIMARY KEY,until_at INTEGER);INSERT INTO coaching_clients VALUES('a',NULL);INSERT INTO admin_followups VALUES('one','a','Follow up',100,NULL,1,1,'Coach'),('two','a','Already done',50,75,1,1,'Coach'),('general',NULL,'General',10,NULL,1,1,'Coach');INSERT INTO admin_task_snoozes VALUES('followup:one',150);");
  db.exec(readFileSync(new URL('../migrations/onboarding/0026_admin_reminders.sql',import.meta.url),'utf8'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM admin_reminder_items').get().n,2);assert.equal(db.prepare("SELECT snoozed_until FROM admin_reminder_items WHERE id='legacy-one'").get().snoozed_until,150);assert.equal(db.prepare("SELECT status FROM admin_reminder_items WHERE id='legacy-two'").get().status,'done');assert.deepEqual(db.prepare('SELECT id FROM admin_followups').all().map(row=>row.id),['general']);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM admin_task_snoozes').get().n,0);
 }finally{db.close();}
});

test('onboarding stays unconfigured until activation; template edits preserve individual values',async()=>{
 const f=await fixture(),initial=await state(f);assert.equal(initial.rules.length,0);assert.equal(initial.items.length,0);assert.equal(initial.templates.length,12);
 const template=initial.templates.find(t=>t.id==='contact'),rule=await save(f,{templateId:template.id,config:{...template.config,startAt:f.now,intervalDays:17}});
 ok(await api(f,'reminder-template-save',{...template,title:'Contact preferences, revised',config:{...template.config,intervalDays:28}}));
 const result=await state(f);assert.equal(result.rules[0].config.intervalDays,17);assert.equal(result.rules[0].id,rule.id);assert.equal(result.templates.find(t=>t.id==='contact').config.intervalDays,28);
 const other=await f.invite('other@example.com');assert.ok(result.rules.every(r=>r.client_id!==other.invite.clientId));
});

test('one-off reminders persist, have explicit completion and support undo',async()=>{
 const f=await fixture(),rule=await save(f);let data=await state(f);assert.equal(data.items.length,1);const item=data.items[0];assert.equal(item.rule_id,rule.id);assert.equal(item.status,'pending');
 assert.equal((await state(f)).items.length,1);
 const done=await act(f,item,'done');assert.equal(done.status,'done');assert.equal(done.completed_at,f.now);assert.equal((await state(f)).items.length,1);
 const reopened=await act(f,done,'reopen');assert.equal(reopened.status,'pending');assert.equal(reopened.completed_at,null);
 assert.equal((await api(f,'reminder-item',{id:item.id,revision:item.revision,action:'done'})).status,409);
});

test('recurring reminders create one next occurrence and undo removes an untouched successor',async()=>{
 const f=await fixture();await save(f,{config:{trigger:'date',startAt:f.now,time:'09:00',intervalDays:21,cadence:'completion',maxOccurrences:3}});
 const first=(await state(f)).items[0];f.setNow(f.now+3*86400000);const done=await act(f,first,'done');let result=await state(f);assert.equal(result.items.length,2);const next=result.items.find(i=>i.status==='pending');assert.equal(next.due_at,reminderAfterDays(f.now,21,'09:00'));
 await act(f,done,'reopen');result=await state(f);assert.equal(result.items.length,1);assert.equal(result.items[0].status,'pending');
});

test('undo preserves a successor that was already used; restoring or moving a reminder clears its snooze',async()=>{
 const f=await fixture();await save(f,{config:{trigger:'date',startAt:f.now,time:'09:00',intervalDays:7}});
 const first=(await state(f)).items[0],done=await act(f,first,'done'),next=(await state(f)).items.find(i=>i.status==='pending'),snoozed=await act(f,next,'snooze',{at:f.now+8*86400000});
 assert.equal((await api(f,'reminder-item',{id:done.id,revision:done.revision,action:'reopen'})).status,409);assert.equal((await state(f)).items.length,2);
 const restored=await act(f,snoozed,'restore');assert.equal(restored.snoozed_until,0);
 const again=await act(f,restored,'snooze',{at:f.now+8*86400000}),moved=await act(f,again,'reschedule',{at:f.now+2*86400000});assert.equal(moved.snoozed_until,0);assert.equal(moved.due_at,f.now+2*86400000);
});

test('fixed schedules skip missed cycles while completion-based schedules count from done',async()=>{
 const f=await fixture(),started=f.now;
 await save(f,{title:'Fixed',config:{trigger:'date',startAt:started,time:'09:00',intervalDays:7,cadence:'scheduled'}});
 await save(f,{title:'From done',config:{trigger:'date',startAt:started,time:'09:00',intervalDays:7,cadence:'completion'}});
 const first=(await state(f)).items;f.setNow(started+20*86400000);for(const item of first)await act(f,item,'done');
 const next=(await state(f)).items.filter(i=>i.status==='pending');assert.equal(next.length,2);assert.equal(next.find(i=>i.title==='Fixed').due_at,reminderTimestamp('2026-12-26','09:00'));assert.equal(next.find(i=>i.title==='From done').due_at,reminderTimestamp('2027-01-01','09:00'));
});

test('duration and occurrence limits stop future reminders; skipped opportunities remain in history',async()=>{
 const f=await fixture();await save(f,{config:{trigger:'date',startAt:f.now,time:'09:00',intervalDays:7,maxOccurrences:1}});
 const first=(await state(f)).items[0];await act(f,first,'skip');assert.equal((await state(f)).items.length,1);
 await save(f,{config:{trigger:'date',startAt:f.now,time:'09:00',intervalDays:7,endAfterDays:2}});const second=(await state(f)).items.find(i=>i.status==='pending');await act(f,second,'done');assert.equal((await state(f)).items.filter(i=>i.status==='pending').length,0);
});

test('snooze and edits persist, stale rule/template writes cannot change data',async()=>{
 const f=await fixture(),rule=await save(f),item=(await state(f)).items[0],at=f.now+86400000;
 await act(f,item,'snooze',{at});assert.equal((await state(f)).items[0].snoozed_until,at);
 const edited=ok(await api(f,'reminder-rule-save',{id:rule.id,clientId:f.clientId,revision:rule.revision,title:'A personal reminder',note:'Specific context',config:rule.config,enabled:false}));assert.equal(edited.revision,2);assert.equal((await state(f)).rules[0].enabled,false);
 assert.equal((await api(f,'reminder-rule-save',{id:rule.id,clientId:f.clientId,revision:rule.revision,title:'Stale overwrite',config:rule.config})).status,409);assert.equal((await state(f)).rules[0].title,'A personal reminder');
 const template=(await state(f)).templates[0];ok(await api(f,'reminder-template-save',template));assert.equal((await api(f,'reminder-template-save',template)).status,409);
});

test('first plan and adjustment reminders use real publications and deduplicate refreshes',async()=>{
 const f=await fixture();await save(f,{title:'First plan',config:{trigger:'first_plan',startAt:f.now,offsetDays:2,time:'09:00'}});await save(f,{title:'Adjustment',config:{trigger:'plan_update',startAt:f.now,offsetDays:1,time:'09:00'}});assert.equal((await state(f)).items.length,0);
 const plan=normalisePlan(emptyPlan()),first=await f.planner.store.publish(f.env,{clientId:f.clientId,plan,requestId:uid()},'Coach','https://coaching.example');let result=await state(f);assert.equal(result.items.length,1);assert.equal(result.items[0].source.key,'plan:'+first.version.id);assert.equal(result.items[0].due_at,reminderTimestamp('2026-12-07','09:00'));
 await f.planner.store.publish(f.env,{clientId:f.clientId,plan,baseVersionId:first.version.id,requestId:uid()},'Coach','https://coaching.example');result=await state(f);assert.equal(result.items.length,2);assert.equal((await state(f)).items.length,2);
});

test('first workout follows completed records; meals and external conversations stay date-based',async()=>{
 const f=await fixture();await save(f,{config:{trigger:'first_workout',startAt:f.now,offsetDays:1,time:'09:00'}});assert.equal((await state(f)).items.length,0);
 f.env.ONBOARDING_DB.sqlite.prepare("INSERT INTO training_items(client_id,kind,id,snapshot,revision,state,date,deleted,updated_at,operation_id) VALUES(?,'session',?,?,1,'active','2026-12-05',0,?,?)").run(f.clientId,'first',JSON.stringify({name:'Upper',completedAt:f.now}),f.now,uid());assert.equal((await state(f)).items.length,0);
 f.env.ONBOARDING_DB.sqlite.prepare("UPDATE training_items SET state='complete' WHERE id='first'").run();const item=(await state(f)).items[0];assert.equal(item.source.key,'workout:first');assert.equal(item.due_at,reminderTimestamp('2026-12-06','09:00'));
 await act(f,item,'done');f.env.ONBOARDING_DB.sqlite.prepare("UPDATE training_items SET updated_at=updated_at+1000 WHERE id='first'").run();assert.equal((await state(f)).items.length,1);
});

test('completed weekly reviews create contextual reminders, with no cross-client leakage',async()=>{
 const f=await fixture(),other=await f.invite('second@example.com');await save(f,{config:{trigger:'checkin_review',startAt:f.now,offsetDays:2,time:'09:00'}});
 const insert=f.env.ONBOARDING_DB.sqlite.prepare('INSERT INTO coaching_checkins(submission_id,client_id,week_start,week_end,created_at,reviewed_at) VALUES(?,?,?,?,?,?)');
 insert.run(uid(),other.invite.clientId,'2026-11-29','2026-12-05',f.now,f.now);assert.equal((await state(f)).items.length,0);
 const id=uid();insert.run(id,f.clientId,'2026-11-29','2026-12-05',f.now,f.now);const item=(await state(f)).items[0];assert.equal(item.source.route.id,id);assert.equal(item.client_id,f.clientId);
});

test('left clients do not generate reminders and admin-only endpoints reject clients',async()=>{
 const f=await fixture();await save(f,{config:{trigger:'date',startAt:f.now,time:'09:00',intervalDays:7}});f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='left' WHERE id=?").run(f.clientId);assert.equal((await state(f)).items.length,0);
 assert.equal((await f.api('admin/plans/reminders')).status,401);assert.equal((await f.api('admin/plans/reminder-rule-save',{clientId:f.clientId})).status,401);
 assert.equal((await api(f,'reminder-rule-save',{clientId:f.clientId,title:'No',revision:0,config:{trigger:'date',startAt:f.now}})).status,409);
});

test('calendar-day reminders preserve Berlin time over DST and reject malformed values',()=>{
 assert.equal(reminderAfterDays(reminderTimestamp('2027-03-27','09:00'),1,'09:00'),reminderTimestamp('2027-03-28','09:00'));
 assert.equal(reminderAfterDays(reminderTimestamp('2027-03-27','09:00'),1,'09:00')-reminderTimestamp('2027-03-27','09:00'),23*3600000);
 assert.throws(()=>reminderTimestamp('2027-03-28','02:30'));assert.throws(()=>normaliseReminderConfig({trigger:'date',startAt:1,intervalDays:-1}));assert.throws(()=>normaliseReminderConfig({trigger:'first_workout',startAt:1,intervalDays:7}));
});

test('WhatsApp opens only the international phone number, without a message payload',()=>{
 const url=whatsappWebLink('+49 1520 4380224');assert.equal(url,'https://web.whatsapp.com/send?phone=4915204380224');assert.deepEqual([...new URL(url).searchParams.keys()],['phone']);assert.equal(whatsappWebLink('015204380224'),null);assert.equal(whatsappWebLink('+49 123?text=hello'),null);assert.equal(whatsappWebLink(''),null);
});

test('work desk includes due reminders, excludes upcoming or paused items, and shows completed history',()=>{
 const client={id:'a',name:'Alex',lifecycle:'active'},rule={id:'r',client_id:'a',enabled:true},now=Date.now(),item={id:'i',client_id:'a',rule_id:'r',title:'Reach out',note:'A personal reason',due_at:now-1000,status:'pending'},ctx={clients:[client],applicants:[],planReviews:[],checkinData:{checkins:[],awaiting:[]},requests:{pauses:[],cancellations:[]},billing:{accounts:[],invoices:[]},workspaceRecords:{reminders:{rules:[rule],items:[item]}}};
 assert.equal(taskQueue(ctx).filter(t=>t.kind==='Reminders').length,1);item.due_at=now+86400000;assert.equal(taskQueue(ctx).filter(t=>t.kind==='Reminders').length,0);item.due_at=now-1000;rule.enabled=false;assert.equal(taskQueue(ctx).filter(t=>t.kind==='Reminders').length,0);item.status='done';assert.equal(taskQueue(ctx).find(t=>t.kind==='Reminders').done,true);
 ctx.workspaceRecords.reminders={rules:[],items:[]};assert.equal(taskQueue(ctx).find(t=>t.reminderSetup).title,'Set up personal reminders');
});

test('active clients get the standard set once, with useful frequencies and no immediate recurring backlog',async()=>{
 const f=await fixture();f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='active' WHERE id=?").run(f.clientId);
 let data=await state(f);assert.equal(data.rules.length,6);assert.ok(data.rules.every(r=>r.enabled));
 assert.deepEqual(data.rules.map(r=>r.template_id).sort(),['adjustment','contact','first-plan','first-workout','meal-trial','quiet-week']);
 assert.equal(data.rules.find(r=>r.template_id==='quiet-week').config.intervalDays,7);assert.equal(data.rules.find(r=>r.template_id==='contact').config.intervalDays,21);assert.ok(data.items.every(i=>i.due_at>f.now));
 await Promise.all([state(f),state(f)]);data=await state(f);assert.equal(data.rules.length,6);
 const rule=data.rules.find(r=>r.template_id==='contact');ok(await api(f,'reminder-rule-save',{id:rule.id,clientId:f.clientId,title:rule.title,note:rule.note,revision:rule.revision,config:{...rule.config,intervalDays:17},enabled:false}));
 const latest=await state(f);assert.equal(latest.rules.find(r=>r.id===rule.id).enabled,false);assert.equal(latest.rules.find(r=>r.id===rule.id).config.intervalDays,17);
});

test('standard template choices apply to later clients without changing existing client overrides',async()=>{
 const f=await fixture();f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='active' WHERE id=?").run(f.clientId);let data=await state(f);const contact=data.templates.find(t=>t.id==='contact');
 ok(await api(f,'reminder-template-save',{...contact,config:{...contact.config,intervalDays:28}}));
 const progress=data.templates.find(t=>t.id==='progress');ok(await api(f,'reminder-template-save',{...progress,standard:true}));
 const next=await f.invite('defaults-next@example.com');f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='active' WHERE id=?").run(next.invite.clientId);data=await state(f);
 assert.equal(data.rules.find(r=>r.client_id===f.clientId&&r.template_id==='contact').config.intervalDays,21);assert.equal(data.rules.find(r=>r.client_id===next.invite.clientId&&r.template_id==='contact').config.intervalDays,28);assert.equal(data.rules.filter(r=>r.client_id===next.invite.clientId).length,7);
});

test('first training plan and first meal plan have independent default triggers',async()=>{
 const f=await fixture();f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='active' WHERE id=?").run(f.clientId);await state(f);
 await f.planner.store.publish(f.env,{clientId:f.clientId,plan:normalisePlan(emptyPlan()),requestId:uid()},'Coach','https://coaching.example');let data=await state(f);const meal=data.items.find(i=>data.rules.find(r=>r.id===i.rule_id)?.template_id==='meal-trial');assert.ok(meal);assert.equal(meal.due_at,reminderTimestamp('2026-12-08','09:00'));assert.equal(data.items.filter(i=>data.rules.find(r=>r.id===i.rule_id)?.template_id==='first-plan').length,0);
 const plan=emptyPlan('training');plan.routines=[{id:'upper',name:'Upper',exercises:[]}];await f.planner.store.publish(f.env,{clientId:f.clientId,plan:normalisePlan(plan),requestId:uid()},'Coach','https://coaching.example');data=await state(f);assert.equal(data.items.find(i=>data.rules.find(r=>r.id===i.rule_id)?.template_id==='first-plan').due_at,reminderTimestamp('2026-12-06','09:00'));
});

test('auto setup preserves an existing copy of a template and ignores ended clients',async()=>{
 const f=await fixture(),custom=await save(f,{templateId:'contact',config:{trigger:'date',startAt:f.now,time:'09:00',intervalDays:11},enabled:false});f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='active' WHERE id=?").run(f.clientId);
 let data=await state(f);assert.equal(data.rules.length,6);assert.equal(data.rules.filter(r=>r.template_id==='contact').length,1);assert.equal(data.rules.find(r=>r.id===custom.id).config.intervalDays,11);assert.equal(data.rules.find(r=>r.id===custom.id).enabled,false);
 const ended=await f.invite('ended-defaults@example.com');f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='left' WHERE id=?").run(ended.invite.clientId);data=await state(f);assert.equal(data.rules.filter(r=>r.client_id===ended.invite.clientId).length,0);
});
