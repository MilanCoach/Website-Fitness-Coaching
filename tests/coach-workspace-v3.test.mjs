import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {reminderTimestamp,reminderLocalParts,REMINDER_TEMPLATES} from '../assets/coaching/reminder-model.js';
import {taskSchedule} from '../assets/admin/task-schedule.js';
import {coachTranslationRows} from '../assets/admin/coach-copy.js';

const config=(changes={})=>({trigger:'date',offsetDays:0,intervalDays:7,cadence:'scheduled',time:'09:00',startAt:reminderTimestamp('2027-03-26','09:00'),endAt:null,maxOccurrences:null,endAfterDays:null,...changes});
const api=(f,input,admin=true)=>f.api('admin/plans/followup-save',input,admin);
const ok=result=>{assert.equal(result.status,200,JSON.stringify(result));return result.body;};

test('general tasks preserve private context and recur across DST with a bounded series',async()=>{
 const f=intakeFixture(),cfg=config({maxOccurrences:2}),first=ok(await api(f,{title:'Prepare next week',note:'Private context',dueAt:cfg.startAt,config:cfg,revision:0}));
 assert.equal(first.client_id,null);assert.equal(first.note,'Private context');assert.equal(first.config.intervalDays,7);
 f.setNow(cfg.startAt+1000);ok(await api(f,{id:first.id,revision:first.revision,title:first.title,dueAt:first.due_at,completed:true}));
 let rows=ok(await f.api('admin/plans/workspace-state',{},true)).followups;assert.equal(rows.length,2);const next=rows.find(row=>!row.completed_at);assert.deepEqual(reminderLocalParts(next.due_at),{date:'2027-04-02',time:'09:00'});assert.equal(next.ordinal,1);assert.equal(next.note,'Private context');
 f.setNow(next.due_at+1000);ok(await api(f,{id:next.id,revision:next.revision,completed:true}));rows=ok(await f.api('admin/plans/workspace-state',{},true)).followups;assert.equal(rows.length,2);assert.ok(rows.every(row=>row.completed_at));
 assert.equal((await api(f,{title:'Private',dueAt:cfg.startAt,revision:0},false)).status,401);
});

test('general task undo removes only the unused next occurrence; stale writes do not duplicate a series',async()=>{
 const f=intakeFixture(),cfg=config(),first=ok(await api(f,{title:'General',dueAt:cfg.startAt,config:cfg,revision:0}));f.setNow(cfg.startAt+1000);
 const responses=await Promise.all([api(f,{id:first.id,revision:1,completed:true}),api(f,{id:first.id,revision:1,completed:true})]);assert.deepEqual(responses.map(row=>row.status).sort(),[200,409]);
 let rows=ok(await f.api('admin/plans/workspace-state',{},true)).followups;assert.equal(rows.length,2);
 const done=rows.find(row=>row.id===first.id);ok(await api(f,{id:done.id,revision:done.revision,completed:false}));rows=ok(await f.api('admin/plans/workspace-state',{},true)).followups;assert.equal(rows.length,1);assert.equal(rows[0].completed_at,null);
 const paused=ok(await api(f,{id:rows[0].id,revision:rows[0].revision,enabled:false}));assert.equal(paused.enabled,false);assert.equal(paused.config.intervalDays,7);
 const invalid=await api(f,{id:paused.id,revision:paused.revision,config:{...cfg,intervalDays:0.5}});assert.equal(invalid.status,400);assert.equal(ok(await f.api('admin/plans/workspace-state',{},true)).followups[0].revision,paused.revision);
});

test('activation previews use civil Berlin dates, real pending items, event assumptions and actual recurrence limits',()=>{
 const now=reminderTimestamp('2027-03-25','12:00'),cfg=config();
 const dates=taskSchedule(cfg,{now}).dates.map(row=>reminderLocalParts(row.at));assert.deepEqual(dates.map(row=>row.date),['2027-03-26','2027-04-02','2027-04-09','2027-04-16','2027-04-23']);assert.ok(dates.every(row=>row.time==='09:00'));
 assert.equal(taskSchedule({...cfg,maxOccurrences:2},{now}).dates.length,2);
 assert.equal(taskSchedule({...cfg,endAt:reminderTimestamp('2027-04-02','23:59')},{now}).dates.length,2);
 const pending={status:'pending',ordinal:2,due_at:cfg.startAt,snoozed_until:reminderTimestamp('2027-03-30','10:00')};assert.equal(taskSchedule(cfg,{now,items:[pending]}).dates[0].at,pending.snoozed_until);
 assert.equal(taskSchedule({...cfg,cadence:'completion'},{now}).completionBased,true);
 const event=taskSchedule({...cfg,trigger:'plan_update',offsetDays:3,intervalDays:0},{now,exampleAt:reminderTimestamp('2027-03-27','09:00')});assert.equal(event.conditional,true);assert.equal(reminderLocalParts(event.dates[0].at).date,'2027-03-30');
 assert.equal(taskSchedule({...cfg,trigger:'plan_update',intervalDays:0},{now,exampleAt:cfg.startAt-1}).dates.length,0);
 assert.throws(()=>taskSchedule({...cfg,intervalDays:0.5},{now}));
});

function dom(){
 const view=new JSDOM('<!doctype html><html><body class="mg-workspace"></body></html>',{url:'https://coaching.example/admin?lang=en'});
 for(const key of ['window','document','HTMLElement','HTMLDialogElement','Node','Event','CustomEvent','MouseEvent','KeyboardEvent'])Object.defineProperty(globalThis,key,{value:view.window[key],configurable:true,writable:true});
 globalThis.innerWidth=1280;globalThis.innerHeight=1000;globalThis.requestAnimationFrame=fn=>fn();
 view.window.HTMLElement.prototype.scrollIntoView=function(){};
 view.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};view.window.HTMLDialogElement.prototype.close=function(value=''){this.returnValue=value;this.open=false;this.dispatchEvent(new view.window.Event('close'));};
 return view;
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const input=(node,value,type='input')=>{node.value=value;node.dispatchEvent(new Event(type,{bubbles:true}));};
const press=(root,label)=>{const button=[...root.querySelectorAll('button')].find(row=>row.textContent===label);assert.ok(button,'Button '+label);button.click();};

test('approved task form submits client and general tasks, with one trigger selector and live dates',async()=>{
 const view=dom();try{
  const {editCoachTask}=await import('../assets/admin/task-editor.js'),calls=[],ctx={clients:[{id:'alex',name:'Alex',lifecycle:'active'}],workspaceRecords:{reminders:{templates:REMINDER_TEMPLATES,items:[]}},mutate:async(path,payload)=>{calls.push({path,payload});}};
  let pending=editCoachTask(ctx),box=document.querySelector('dialog');const ids=[...box.querySelectorAll('[id]')].map(node=>node.id);assert.equal(new Set(ids).size,ids.length,'unique dialog and field IDs');assert.equal(box.querySelectorAll('select[name=trigger]').length,1);assert.equal(box.querySelector('select[name=templateId]'),null);
  input(box.querySelector('[name=title]'),'Prepare the week');input(box.querySelector('[name=startDate]'),'2080-12-28');input(box.querySelector('[name=frequency]'),'7','change');input(box.querySelector('[name=note]'),'Keep this private');assert.equal(box.querySelectorAll('.coach-task-dates li').length,5);
  box.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await pending;assert.equal(calls[0].path,'admin/plans/followup-save');assert.equal(calls[0].payload.note,'Keep this private');assert.equal(calls[0].payload.config.intervalDays,7);
  pending=editCoachTask(ctx);box=document.querySelector('dialog');input(box.querySelector('[name=clientId]'),'alex','change');input(box.querySelector('[name=title]'),'Follow up with Alex');input(box.querySelector('[name=startDate]'),'2080-12-28');input(box.querySelector('[name=frequency]'),'custom','change');input(box.querySelector('[name=interval]'),'2');input(box.querySelector('[name=unit]'),'weeks','change');input(box.querySelector('[name=endMode]'),'count','change');input(box.querySelector('[name=maxOccurrences]'),'3');assert.equal(box.querySelectorAll('.coach-task-dates li').length,3);
  box.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await pending;assert.equal(calls[1].path,'admin/plans/reminder-rule-save');assert.equal(calls[1].payload.config.intervalDays,14);assert.equal(calls[1].payload.config.maxOccurrences,3);
  pending=editCoachTask(ctx);box=document.querySelector('dialog');input(box.querySelector('[name=clientId]'),'alex','change');press(box,'Did the adjustment help?');assert.equal(box.querySelector('[name=trigger]').value,'plan_update');assert.equal(box.querySelector('[name=frequency]').disabled,true);assert.match(box.querySelector('.coach-task-schedule').textContent,/Example dates/);box.close();await pending;
 }finally{view.window.close();}
});

test('reminders remain grouped and indented, with five direct actions and editable paused general tasks',async()=>{
 const view=dom();try{const {renderReminders}=await import('../assets/admin/reminders.js'),root=document.createElement('main');document.body.append(root);const cfg=config(),ctx={content:root,clients:[{id:'alex',name:'Alex',email:'alex@example.test',lifecycle:'active',whatsapp_phone:'+4915204380224'}],workspaceState:{},workspaceRecords:{snoozes:[],followups:[{id:'general',title:'General note',due_at:Date.now()-1,enabled:true}],reminders:{rules:[{id:'rule',client_id:'alex',title:'Contact Alex',config:cfg,enabled:true}],items:[{id:'item',rule_id:'rule',client_id:'alex',title:'Contact Alex',note:'Context',status:'pending',due_at:Date.now()-1,revision:1}],templates:[]}},go(){},mutate:async()=>{},error:assert.fail};renderReminders(ctx);
  assert.equal(root.querySelectorAll('.reminder-client-group').length,2);assert.equal(root.querySelectorAll('.coach-reminder-items>.reminder-card').length,2);const client=root.querySelector('[data-reminder-id=item]');assert.equal(client.querySelectorAll('.reminder-actions>*').length,5);assert.match(client.querySelector('a').href,/web.whatsapp.com/);
  ctx.workspaceRecords.followups[0].enabled=false;root.replaceChildren();renderReminders(ctx,{tab:'paused'});assert.equal(root.querySelectorAll('.reminder-card').length,1);assert.match(root.textContent,/General note/);assert.match(root.textContent,/Enable/);
 }finally{view.window.close();}
});

test('coach gestures update the real draft and undo SI values, bulk groups, workout moves and set order',async()=>{
 const view=dom();try{
  const {programmeEditor}=await import('../assets/training/editor.js'),{emptyPlan}=await import('../assets/planner/model.js');const plan=emptyPlan('training');plan.routines=[{id:'upper',name:'Upper',exercises:[{id:'press',name:'Bench Press',exerciseId:'press-definition',type:'weighted',setRows:[{id:'p1',weightKg:50,reps:8},{id:'p2',weightKg:55,reps:8}]},{id:'row',name:'Cable Row',exerciseId:'row-definition',type:'weighted',setRows:[{id:'r1',weightKg:40,reps:10}]}]},{id:'lower',name:'Lower',exercises:[]}];let saves=0;const root=programmeEditor({plan,language:'en',weightUnit:'lb',changed:()=>saves++});document.body.append(root);
  assert.equal(root.querySelectorAll('.coach-workout-option').length,2);assert.equal(root.querySelectorAll('.training-exercise-body[hidden]').length,0);const load=root.querySelector('[data-exercise-id=press] [data-value=weightKg]');input(load,'100');assert.ok(Math.abs(plan.routines[0].exercises[0].setRows[0].weightKg-45.359237)<1e-8);press(root,'Undo');await tick();assert.equal(plan.routines[0].exercises[0].setRows[0].weightKg,50);press(root,'Redo');await tick();assert.ok(Math.abs(plan.routines[0].exercises[0].setRows[0].weightKg-45.359237)<1e-8);
  for(const key of ['press','row'])root.querySelector('[data-exercise-id='+key+'] .training-exercise-heading').dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true}));press(root,'Superset');await tick();assert.equal(plan.routines[0].exercises[0].group,plan.routines[0].exercises[1].group);assert.ok(plan.routines[0].exercises[0].group);press(root,'Duplicate selection');await tick();assert.equal(plan.routines[0].exercises.length,4);assert.equal(new Set(plan.routines[0].exercises.flatMap(row=>[row.id,...row.setRows.map(set=>set.id)])).size,10);press(root,'Undo');await tick();assert.equal(plan.routines[0].exercises.length,2);
  root.querySelector('[data-exercise-id=press] .training-drag-handle').dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,altKey:true,key:'ArrowDown'}));assert.equal(plan.routines[0].exercises[1].id,'press');press(root,'Undo');await tick();
  root.querySelector('[data-set-id=p1] .coach-set-grip').dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,altKey:true,key:'ArrowDown'}));assert.equal(plan.routines[0].exercises[0].setRows[1].id,'p1');press(root,'Undo');await tick();
  root.querySelector('[data-coach-workout=upper] .coach-workout-grip').dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,altKey:true,key:'ArrowDown'}));assert.equal(plan.routines[1].id,'upper');assert.match(root.querySelector('.coach-workout-title').textContent,/Upper/);assert.ok(saves>=8);
 }finally{view.window.close();}
});

test('all newly introduced copy has explicit German, French and Serbian translations',()=>{for(const [key,translations]of Object.entries(coachTranslationRows)){assert.equal(translations.length,3,key);assert.ok(translations.every(value=>typeof value==='string'&&value.length),key);}});

test('the programme-level title participates in the same undo history as exercise edits',async()=>{
 const view=dom();try{const {planEditor}=await import('../assets/planner/editor.js'),{emptyPlan}=await import('../assets/planner/model.js');const plan=emptyPlan('training');plan.title='Original title';plan.routines=[{id:'one',name:'Upper',exercises:[]}];const root=planEditor({plan,language:'en',changed(){}});document.body.append(root);input(root.querySelector('[aria-label="Plan title"]'),'Changed title');assert.equal(plan.title,'Changed title');press(root,'Undo');await tick();assert.equal(plan.title,'Original title');}finally{view.window.close();}
});

test('editing a later general occurrence preserves the original recurrence start and duration',async()=>{
 const view=dom();try{const {editCoachTask}=await import('../assets/admin/task-editor.js'),cfg=config({startAt:reminderTimestamp('2080-01-01','09:00'),endAfterDays:30}),row={id:'later',title:'Weekly preparation',note:'Before',config:cfg,due_at:reminderTimestamp('2080-01-15','09:00'),ordinal:2,revision:1,enabled:true};let saved;const ctx={clients:[],workspaceRecords:{reminders:{templates:[],items:[]}},mutate:async(path,payload)=>{saved=payload;}};const pending=editCoachTask(ctx,{followup:row}),box=document.querySelector('dialog');input(box.querySelector('[name=note]'),'Edited private context');box.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await pending;assert.equal(saved.config.startAt,cfg.startAt);assert.equal(saved.config.endAfterDays,30);assert.equal(saved.dueAt,row.due_at);assert.equal(saved.note,'Edited private context');}finally{view.window.close();}
});

test('exercise dots and context clicks expose the same compact commands and real selection actions',async()=>{
 const view=dom();try{
  const {programmeEditor}=await import('../assets/training/editor.js'),{emptyPlan}=await import('../assets/planner/model.js');const plan=emptyPlan('training');plan.routines=[{id:'one',name:'Upper',exercises:[{id:'press',name:'Press',type:'weighted',setRows:[{id:'p1',weightKg:50,reps:8}]},{id:'row',name:'Row',type:'weighted',setRows:[{id:'r1',weightKg:40,reps:10}]}]}];const root=programmeEditor({plan,language:'en',changed(){}});document.body.append(root);
  let dots=root.querySelector('[data-exercise-id=press] [data-coach-exercise-menu]');dots.click();let menu=document.querySelector('[role=menu]');assert.ok(menu);assert.equal(document.querySelector('dialog'),null);const labels=[...menu.querySelectorAll('button')].map(row=>row.firstChild.textContent);assert.ok(labels.includes('Duplicate selection'));assert.equal([...menu.querySelectorAll('button')].find(row=>row.firstChild.textContent==='Superset').disabled,true);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(document.querySelector('[role=menu]'),null);assert.equal(document.activeElement,dots);
  root.querySelector('[data-exercise-id=press]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:1200,clientY:900}));menu=document.querySelector('[role=menu]');assert.deepEqual([...menu.querySelectorAll('button')].map(row=>row.firstChild.textContent),labels);[...menu.querySelectorAll('button')].find(row=>row.firstChild.textContent==='Duplicate selection').click();await tick();assert.equal(plan.routines[0].exercises.length,3);assert.equal(new Set(plan.routines[0].exercises.map(row=>row.id)).size,3);press(root,'Undo');await tick();assert.equal(plan.routines[0].exercises.length,2);
  for(const key of ['press','row'])root.querySelector('[data-exercise-id='+key+'] .training-exercise-heading').dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true}));root.querySelector('[data-exercise-id=press] [data-coach-exercise-menu]').click();menu=document.querySelector('[role=menu]');const group=[...menu.querySelectorAll('button')].find(row=>row.firstChild.textContent==='Superset');assert.equal(group.disabled,false);group.click();await tick();assert.ok(plan.routines[0].exercises[0].group);assert.equal(plan.routines[0].exercises[0].group,plan.routines[0].exercises[1].group);
 }finally{view.window.close();}
});

test('compact menu keyboard movement skips unavailable actions and closes outside',async()=>{
 const view=dom();try{const {coachMenu}=await import('../assets/training/coach-menu.js'),anchor=document.createElement('button');document.body.append(anchor);coachMenu({anchor,title:'Actions',items:[{label:'First',run(){}},{label:'Unavailable',disabled:true,run(){}},{label:'Last',run(){}}]});assert.equal(document.activeElement.textContent,'First');document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));assert.equal(document.activeElement.textContent,'Last');document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));assert.equal(document.activeElement.textContent,'First');document.body.dispatchEvent(new view.window.Event('pointerdown',{bubbles:true}));assert.equal(document.querySelector('[role=menu]'),null);}finally{view.window.close();}
});
