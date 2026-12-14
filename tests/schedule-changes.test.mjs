import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {pwaFixture,origin} from './pwa-fixture.mjs';
import {emptyPlan,uid} from '../assets/planner/model.js';
import {template,startWorkout,normaliseSession} from '../assets/training/model.js';
import {upgradeDay} from '../assets/planner/nutrition/core.js';
import {scheduleDate} from '../assets/planner/schedule-model.js';
import {scheduleCard} from '../assets/planner/schedule-card.js';
import {scheduledWorkouts,readScheduleCalendar} from '../server/schedule-calendar.js';

const timeZone='Europe/Berlin',today='2026-12-05',missed='2026-12-04';
async function fixture(){
 const f=await pwaFixture();f.setNow(Date.parse('2026-12-01T10:00Z'));const service=f.planner;
 const training=emptyPlan('training');training.routines=['a','b','c'].map((id,index)=>template({id,name:'Workout '+id,cardio:{minutes:(index+1)*10,activity:'Walking'},exercises:[{id:'ex-'+id,exerciseId:'mg:push-up',name:'Push-up',type:'bodyweight',setRows:[{id:'set-'+id,reps:10}]}]}));
 const trainingVersion=(await service.store.publish(f.env,{clientId:'client-a',plan:training,requestId:uid()},'Coach',origin)).version;
 const nutrition=emptyPlan();nutrition.dayTemplates=['a','b','c'].map(id=>({id,name:'Meals '+id,meals:[{id:'meal-'+id,name:'Meal '+id,ingredients:[]}],instructions:'Instructions '+id,supplementItems:[]}));nutrition.defaultTemplateId='a';nutrition.dayAssignments={[missed]:'a',[today]:'b','2026-12-06':'c'};
 await service.store.publish(f.env,{clientId:'client-a',plan:nutrition,requestId:uid()},'Coach',origin);
 const profile=await service.store.profile(f.env,'client-a');await service.store.saveProfile(f.env,'client-a',{...profile,preferences:{...profile.preferences,homeSchedule:{workouts:[{templateId:'a',weekdays:[5]},{templateId:'b',weekdays:[6]},{templateId:'c',weekdays:[0]}],cardio:{weeklyMinutes:60}}}},'Coach',{admin:true});
 f.setNow(Date.parse('2026-12-05T12:00Z'));
 const status=()=>service.scheduleChanges.state(f.env,'client-a',{timeZone});
 const preview=(choice,extra={})=>service.scheduleChanges.preview(f.env,'client-a',{timeZone,choice,noticeId:missed,...extra});
 async function apply(choice,extra={}){const reviewed=await preview(choice,extra),input={timeZone,choice,noticeId:missed,revision:reviewed.revision,operationId:uid(),previewToken:reviewed.token,...extra};return {input,result:await service.scheduleChanges.apply(f.env,'client-a',input)};}
 const save=(value,extra={})=>service.training.save(f.env,'client-a',{kind:'session',id:value.id,value,revision:value.revision||0,operationId:uid(),...extra},'client:client-a');
 return {...f,status,preview,apply,save,trainingVersion};
}
test('detection uses the client day, completed logs and historical prescription; dismiss and Keep never move or fabricate records',async()=>{
 const f=await fixture();f.setNow(Date.parse('2026-12-04T22:59:59Z'));assert.equal((await f.status()).notice,null);
 f.setNow(Date.parse('2026-12-04T23:00:00Z'));let state=await f.status();assert.equal(state.notice.date,missed);assert.equal(state.notice.entries[0].id,'a');assert.equal(state.workouts[0].id,'b');
 const snapshot=JSON.stringify(await f.planner.training.state(f.env,'client-a'));await f.apply('dismiss');assert.equal((await f.status()).notice,null);assert.equal(JSON.stringify(await f.planner.training.state(f.env,'client-a')),snapshot);
 const reopened=await f.planner.scheduleChanges.state(f.env,'client-a',{timeZone,manual:true});assert.equal(reopened.notice.status,'pending');
 const kept=await f.apply('keep',{manual:true});state=await f.status();assert.equal(state.confirmation.choice,'keep');assert.deepEqual(state.calendar.events,[]);assert.equal(state.workouts[0].id,'b');assert.equal((await f.planner.training.state(f.env,'client-a')).sessions.length,0);
 await f.apply('undo',{actionId:kept.result.actionId});assert.equal((await f.status()).notice.status,'pending');
 await assert.rejects(f.planner.scheduleChanges.apply(f.env,'client-b',kept.input),{code:'planner_conflict'});
});
test('one confirmed move shifts workouts, their cardio and meal templates together, is idempotent and preserves historical dates',async()=>{
 const f=await fixture(),before=await f.planner.diary.getDay(f.env,'client-a',missed,{timeZone}),checkin=await f.env.ONBOARDING_DB.prepare('SELECT checkin_next_date FROM coaching_clients WHERE id=?1').bind('client-a').first();
 const moved=await f.apply('move');assert.deepEqual(await f.planner.scheduleChanges.apply(f.env,'client-a',moved.input),moved.result);
 const state=await f.status();assert.equal(state.workouts[0].id,'a');assert.equal(state.workouts[0].template.cardio.minutes,10);assert.equal(state.upcoming[0].id,'b');assert.equal(state.upcoming[0].date,'2026-12-06');
 const day=upgradeDay(await f.planner.diary.getDay(f.env,'client-a',today,{timeZone}));assert.equal(day.source.templateId,'a');assert.equal(day.meals[0].id,'meal-a');assert.equal(day.foodConfirmed,false);
 assert.deepEqual(await f.planner.diary.getDay(f.env,'client-a',missed,{timeZone}),before);assert.deepEqual(await f.env.ONBOARDING_DB.prepare('SELECT checkin_next_date FROM coaching_clients WHERE id=?1').bind('client-a').first(),checkin);
 assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM nutrition_shopping_lists').first()).n,0);
 assert.deepEqual((await scheduledWorkouts(await f.planner.store.versions(f.env,'client-a'),await readScheduleCalendar(f.env,'client-a'),missed,timeZone)).map(row=>row.id),['a']);
 const undone=await f.apply('undo',{actionId:moved.result.actionId});assert.equal((await f.status()).workouts[0].id,'b');assert.equal(upgradeDay(await f.planner.diary.getDay(f.env,'client-a',today,{timeZone})).source.templateId,'b');assert.equal((await f.status()).notice.status,'pending');assert.equal(undone.result.choice,'undo');
});
test('edited and confirmed nutrition days require reviewed consent, and stale previews cannot overwrite new diary edits',async()=>{
 const f=await fixture();for(const date of [today,'2026-12-06']){const day=upgradeDay(await f.planner.diary.getDay(f.env,'client-a',date,{timeZone}));day.planNotes='Client edit '+date;day.confirmIntake=true;day.foodConfirmed=true;await f.planner.diary.saveDay(f.env,'client-a',{day,timeZone},'client:client-a');}
 const reviewed=await f.preview('move');assert.equal(reviewed.requiresNutritionConfirmation,true);assert.equal(reviewed.replacements.length,2);
 const input={timeZone,choice:'move',noticeId:missed,revision:reviewed.revision,operationId:uid(),previewToken:reviewed.token};
 await assert.rejects(f.planner.scheduleChanges.apply(f.env,'client-a',input),{code:'schedule_nutrition_confirmation_required'});assert.equal((await f.status()).calendar.events.length,0);
 let day=upgradeDay(await f.planner.diary.getDay(f.env,'client-a',today,{timeZone}));day.planNotes='A newer edit';await f.planner.diary.saveDay(f.env,'client-a',{day,timeZone},'client:client-a');
 await assert.rejects(f.planner.scheduleChanges.apply(f.env,'client-a',{...input,replaceNutrition:true}),{code:'schedule_preview_changed'});
 const moved=await f.apply('move',{replaceNutrition:true});day=await f.planner.diary.getDay(f.env,'client-a',today,{timeZone});assert.equal(day.source.templateId,'a');assert.equal(day.foodConfirmed,false);
 // A subsequent change on one affected diary must survive Undo; the other
 // unchanged diary is restored to its exact pre-move content.
 const future=upgradeDay(await f.planner.diary.getDay(f.env,'client-a','2026-12-06',{timeZone}));future.planNotes='Unrelated subsequent edit';await f.planner.diary.saveDay(f.env,'client-a',{day:future,timeZone},'client:client-a');
 await f.apply('undo',{actionId:moved.result.actionId});assert.equal((await f.planner.diary.getDay(f.env,'client-a',today,{timeZone})).planNotes,'A newer edit');assert.equal((await f.planner.diary.getDay(f.env,'client-a','2026-12-06',{timeZone})).planNotes,'Unrelated subsequent edit');
});
test('undo compensates only its move, retains subsequent moves and never rewrites an earlier calendar date',async()=>{
 const f=await fixture(),first=await f.apply('move');const second=await f.apply('move',{manual:true});
 assert.equal(scheduleDate(today,(await f.status()).calendar.events),'2026-12-03');await f.apply('undo',{actionId:first.result.actionId});assert.equal(scheduleDate(today,(await f.status()).calendar.events),missed);
 f.setNow(Date.parse('2026-12-06T12:00Z'));const past=await f.planner.diary.getDay(f.env,'client-a',today,{timeZone});await f.apply('undo',{actionId:second.result.actionId});const events=(await f.status()).calendar.events;assert.equal(scheduleDate(today,events),missed);assert.equal(scheduleDate('2026-12-06',events),'2026-12-06');assert.deepEqual(await f.planner.diary.getDay(f.env,'client-a',today,{timeZone}),past);
});
test('retrospective sessions use the historical template, keep their recorded date and resolve only after a saved completion',async()=>{
 const f=await fixture(),current=await f.planner.store.latest(f.env,'client-a','training');current.plan.routines[0].name='Revised today';await f.planner.store.publish(f.env,{clientId:'client-a',plan:current.plan,baseVersionId:current.id,requestId:uid()},'Coach',origin);
 const target=await f.planner.scheduleChanges.retrospective(f.env,'client-a',{timeZone,noticeId:missed});assert.equal(target.entry.versionId,f.trainingVersion.id);assert.equal(target.entry.template.name,'Workout a');assert.equal(target.date,missed);
 const value=startWorkout(target.entry,[],f.now);value.historicalDate=target.date;value.date=target.date;let saved=await f.save(value);assert.equal(saved.date,missed);assert.equal(saved.startedAt,f.now);assert.equal((await f.status()).notice.status,'pending');
 await assert.rejects(f.save({...saved,historicalDate:today}),{code:'training_historical_date_changed'});
 await f.save(saved,{deleted:true});assert.equal((await f.status()).notice.status,'pending');assert.equal((await f.status()).calendar.events.length,0);
 const retry=startWorkout(target.entry,[],f.now);retry.historicalDate=missed;retry.date=missed;saved=await f.save(retry);saved.status='complete';saved.completedAt=f.now+60000;saved.durationSeconds=60;saved=await f.save(saved);assert.equal(saved.date,missed);assert.equal(normaliseSession(saved).date,missed);assert.equal((await f.status()).notice,null);
 await assert.rejects(f.save({...retry,id:uid()}),{code:'training_retrospective_exists'});
});
test('notices persist unresolved across later days and a coach schedule edit cannot rewrite yesterday',async()=>{
 const f=await fixture();await f.status();f.setNow(Date.parse('2026-12-06T12:00Z'));assert.equal((await f.status()).notice.date,missed);
 const previous=await f.planner.store.profile(f.env,'client-a');await f.planner.store.saveProfile(f.env,'client-a',{...previous,preferences:{...previous.preferences,homeSchedule:{workouts:[{templateId:'c',weekdays:[5]}]}}},'Coach',{admin:true});
 const calendar=await readScheduleCalendar(f.env,'client-a'),versions=await f.planner.store.versions(f.env,'client-a');assert.deepEqual((await scheduledWorkouts(versions,calendar,missed,timeZone)).map(row=>row.id),['a']);
});
test('local midnight and DST use calendar days, including UTC+14 and UTC−10',async()=>{
 const f=await fixture();f.setNow(Date.parse('2026-12-04T10:30Z'));
 assert.equal((await f.planner.scheduleChanges.state(f.env,'client-a',{timeZone:'Pacific/Kiritimati'})).today,'2026-12-05');assert.equal((await f.planner.scheduleChanges.state(f.env,'client-a',{timeZone:'Pacific/Honolulu'})).today,'2026-12-04');
 assert.equal(scheduleDate('2026-03-29',[{effectiveDate:'2026-03-29',delta:1}]),'2026-03-28');assert.equal(scheduleDate('2026-10-25',[{effectiveDate:'2026-10-25',delta:1}]),'2026-10-24');
});
test('a late workout is stored on the client local day regardless of the server time zone',async()=>{
 const f=await fixture(),value=startWorkout(null,[],Date.parse('2026-12-05T07:30Z'));value.recordingTimeZone='America/Los_Angeles';
 const saved=await f.save(value);assert.equal(saved.date,missed);assert.equal(normaliseSession(saved).date,missed);
});
test('a diary written between review and the transaction leaves every schedule unchanged',async()=>{
 const f=await fixture(),day=upgradeDay(await f.planner.diary.getDay(f.env,'client-a',today,{timeZone}));await f.planner.diary.saveDay(f.env,'client-a',{day,timeZone},'client:client-a');
 const reviewed=await f.preview('move'),db=f.env.ONBOARDING_DB,batch=db.batch;
 db.batch=async statements=>{db.sqlite.prepare('UPDATE planner_diaries SET revision=revision+1 WHERE client_id=? AND date=?').run('client-a',today);db.batch=batch;return batch(statements);};
 const input={timeZone,choice:'move',noticeId:missed,revision:reviewed.revision,operationId:uid(),previewToken:reviewed.token,replaceNutrition:true};
 await assert.rejects(f.planner.scheduleChanges.apply(f.env,'client-a',input),{code:'planner_conflict'});
 assert.deepEqual((await f.status()).calendar.events,[]);assert.equal((await f.planner.diary.getDay(f.env,'client-a',today,{timeZone})).source.templateId,'b');assert.equal(await db.prepare('SELECT id FROM planner_schedule_operations WHERE client_id=?1 AND id=?2').bind('client-a',input.operationId).first(),null);
});
test('detection catches intervening days after an absence and shows the confirmation before the next pending notice',async()=>{
 const f=await fixture();await f.status();f.setNow(Date.parse('2026-12-08T12:00Z'));let state=await f.status();assert.equal(state.notice.date,missed);
 await f.apply('keep');state=await f.status();assert.equal(state.confirmation.choice,'keep');await f.apply('close');state=await f.status();assert.equal(state.notice.date,today);assert.equal(state.notice.status,'pending');
});
test('Home card has no initial selection, keeps the logging link in the description, and confirms only the selected option',async()=>{
 const f=await fixture(),status=await f.status(),dom=new JSDOM('<body><main></main></body>'),previous=globalThis.document,previousNode=globalThis.Node;globalThis.document=dom.window.document;globalThis.Node=dom.window.Node;
 try{
  const calls=[],card=scheduleCard(status,{api:async(action,body)=>{calls.push({action,body});return action==='schedule-preview'?{revision:status.revision,token:'token',requiresNutritionConfirmation:false}:{ok:true};},refresh:async()=>{},openRetrospective:async()=>calls.push({action:'log'})});document.querySelector('main').append(card);
  const radios=card.querySelectorAll('input[type=radio]'),confirm=card.querySelector('.home-schedule-confirm');assert.equal([...radios].some(row=>row.checked),false);assert.equal(confirm.disabled,true);assert.equal(card.querySelector('.home-schedule-forgot').parentElement.className,'home-schedule-description');
  card.querySelector('.home-schedule-forgot').click();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls.map(row=>row.action),['log']);calls.length=0;
  radios[1].checked=true;radios[1].dispatchEvent(new dom.window.Event('change'));assert.equal(confirm.disabled,false);confirm.click();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls.map(row=>row.action),['schedule-preview','schedule-apply']);assert.equal(calls[1].body.choice,'move');
 }finally{globalThis.document=previous;globalThis.Node=previousNode;dom.window.close();}
});
