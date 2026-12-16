import {fail,hash} from './onboarding-core.js';
import {validate} from './planner-store.js';
import {clone,uid,dateRange} from '../assets/planner/model.js';
import {addCalendarDays,workoutLogged} from '../assets/planner/schedule-model.js';
import {readScheduleCalendar,scheduledWorkouts,calendarPrescription,zonedDay} from './schedule-calendar.js';
import {upgradeDay} from '../assets/planner/nutrition/core.js';

const validId=value=>typeof value==='string'&&/^[a-zA-Z0-9_:-]{1,160}$/.test(value);
export function createScheduleChanges({now=()=>Date.now(),store,diary}){
 const db=env=>env.ONBOARDING_DB;
 const zone=input=>{const value=input.timeZone||'UTC';validate(()=>new Intl.DateTimeFormat('en',{timeZone:value}).format(now()));return value;};
 async function sessions(env,id){return ((await db(env).prepare("SELECT snapshot FROM training_items WHERE client_id=?1 AND kind='session' AND deleted=0 ORDER BY id").bind(id).all()).results||[]).map(row=>JSON.parse(row.snapshot));}
 async function load(env,id,input){const timeZone=zone(input),today=zonedDay(now(),timeZone),calendar=await readScheduleCalendar(env,id),versions=await store.versions(env,id),logs=await sessions(env,id);return {calendar,versions,logs,timeZone,today};}
 const remaining=(notice,logs)=>notice.entries.filter(entry=>!workoutLogged(logs,notice.date,entry.id));
 async function detect(env,id,input){
  for(let attempt=0;attempt<5;attempt++){
   const context=await load(env,id,input),{calendar,versions,logs,timeZone,today}=context,before=JSON.stringify(calendar.state),yesterday=addCalendarDays(today,-1);
   // Opening an unfinished workout never resolves a notice; only saved,
   // completed sessions do. Persist resolution so deleting a log cannot
   // resurrect a previously resolved notification.
   for(const notice of calendar.state.notices)if(notice.status==='pending'&&notice.entries.length&&!remaining(notice,logs).length)notice.status='resolved';
   const first=calendar.state.lastCheckedDate&&calendar.state.lastCheckedDate<yesterday?addCalendarDays(calendar.state.lastCheckedDate,1):yesterday;
   for(let date=first;date<=yesterday;date=addCalendarDays(date,1))if(!calendar.state.notices.some(row=>row.id===date)){
    const entries=(await scheduledWorkouts(versions,calendar,date,timeZone)).filter(entry=>!workoutLogged(logs,date,entry.id));
    if(entries.length)calendar.state.notices.push({id:date,date,entries,status:'pending'});
   }
   if(!calendar.state.lastCheckedDate||calendar.state.lastCheckedDate<yesterday)calendar.state.lastCheckedDate=yesterday;
   if(before===JSON.stringify(calendar.state))return context;
   const result=await db(env).prepare('INSERT INTO planner_schedule_state(client_id,revision,snapshot,operation_id,updated_at) VALUES(?1,1,?2,?3,?4) ON CONFLICT(client_id) DO UPDATE SET revision=planner_schedule_state.revision+1,snapshot=excluded.snapshot,operation_id=excluded.operation_id,updated_at=excluded.updated_at WHERE planner_schedule_state.revision=?5 RETURNING revision').bind(id,JSON.stringify(calendar.state),uid(),now(),calendar.revision).first();
   if(result){calendar.revision=result.revision;return context;}
  }
  fail('planner_conflict',409);
 }
 async function view(context,input={}){
  const {calendar,versions,logs,timeZone,today}=context,state=calendar.state,yesterday=addCalendarDays(today,-1);
  let notice=state.notices.find(row=>row.id===state.activeNoticeId&&row.date<today&&!row.closed&&['pending','confirmed'].includes(row.status))||state.notices.find(row=>row.date<today&&row.status==='pending')||[...state.notices].reverse().find(row=>row.date<today&&row.status==='confirmed'&&!row.closed)||null;
  if(input.manual){notice=state.notices.find(row=>row.date===yesterday)||{id:yesterday,date:yesterday,status:'pending',manual:true,entries:await scheduledWorkouts(versions,calendar,yesterday,timeZone)};if(['dismissed','resolved'].includes(notice.status))notice={...notice,status:'pending',manual:true};}
  const action=notice?.actionId?state.actions.find(row=>row.id===notice.actionId&&!row.undone):null;
  const upcoming=[];for(let offset=1;offset<=7;offset++){const date=addCalendarDays(today,offset);upcoming.push(...await scheduledWorkouts(versions,calendar,date,timeZone));}
  return {revision:calendar.revision,today,timeZone,calendar:{events:calendar.events,history:calendar.history},notice:notice?{...notice,entries:remaining(notice,logs)}:null,confirmation:action||null,workouts:await scheduledWorkouts(versions,calendar,today,timeZone),upcoming,schedule:calendarPrescription(calendar,today,timeZone).schedule};
 }
 async function state(env,id,input={}){return view(await detect(env,id,input),input);}
 async function target(context,input){
  const {calendar,versions,timeZone,today}=context;
  const existing=calendar.state.notices.find(row=>row.id===input.noticeId);
  if(existing&&existing.status==='pending'&&existing.date<today)return existing;
  const yesterday=addCalendarDays(today,-1);
  if(input.manual===true&&input.noticeId===yesterday)return {...existing,id:yesterday,date:yesterday,status:'pending',manual:true,entries:existing?.entries||await scheduledWorkouts(versions,calendar,yesterday,timeZone)};
  fail('schedule_notice_unavailable',409);
 }
 async function futureDiaries(env,id,today){return (await db(env).prepare('SELECT date,revision,snapshot FROM planner_diaries WHERE client_id=?1 AND date>=?2 ORDER BY date').bind(id,today).all()).results||[];}
 async function prepare(env,id,input,context){
  if(!['keep','move','dismiss','undo','close'].includes(input.choice))fail('invalid_request');
  const {calendar,today,timeZone}=context,next=clone(calendar.state),rows=await futureDiaries(env,id,today),profile=await store.profile(env,id);let notice,original=null,changes=[];
  if(input.choice==='undo'){
   original=next.actions.find(row=>row.id===input.actionId&&!row.undone);if(!original)fail('schedule_undo_unavailable',409);
   notice=next.notices.find(row=>row.id===original.noticeId);if(!notice)fail('schedule_notice_unavailable',409);
   const receipt=await db(env).prepare('SELECT detail FROM planner_schedule_operations WHERE client_id=?1 AND id=?2').bind(id,original.id).first();if(!receipt)fail('schedule_undo_unavailable',409);
   if(original.choice==='move'){
    next.events.push({id:input.operationId||'preview',effectiveDate:today,delta:-1,undoOf:original.id});
    for(const saved of JSON.parse(receipt.detail).diaries||[]){const row=rows.find(row=>row.date===saved.date);if(row&&row.revision===saved.afterRevision&&row.snapshot===saved.afterSnapshot)changes.push({date:row.date,revision:row.revision,before:row.snapshot,day:JSON.parse(saved.before)});}
   }
   original.undone=true;notice.status='pending';next.activeNoticeId=notice.id;delete notice.actionId;delete notice.closed;
  }else if(input.choice==='close'){
   notice=next.notices.find(row=>row.id===input.noticeId);if(!notice)fail('schedule_notice_unavailable',409);notice.closed=true;
  }else{
   const current=await target(context,input);notice=next.notices.find(row=>row.id===current.id);if(!notice){notice=clone(current);next.notices.push(notice);}
   if(input.choice==='dismiss')notice.status='dismissed';
   else{
    const action={id:input.operationId||'preview',noticeId:notice.id,choice:input.choice,effectiveDate:today,confirmedAt:now(),undone:false};next.actions.push(action);notice.status='confirmed';notice.actionId=action.id;notice.closed=false;next.activeNoticeId=notice.id;
    if(input.choice==='move'){
     next.events.push({id:action.id,effectiveDate:today,delta:1});
     const moved={...calendar,state:next,events:next.events};
     for(const row of rows){
      try{const before=await diary.prescribedDay(env,id,row.date,{timeZone,calendar}),after=await diary.prescribedDay(env,id,row.date,{timeZone,calendar:moved});
       // Every saved diary is protected, including notes, quantities and an
       // explicitly cleared day. Only changed prescriptions need replacing.
       const fingerprint=day=>JSON.stringify([day.planId,day.assignedTemplateId,upgradeDay(day).supplementEntries]);
       if(fingerprint(before)!==fingerprint(after))changes.push({date:row.date,revision:row.revision,before:row.snapshot,day:upgradeDay(after)});
      }catch(error){if(error.code!=='nutrition_plan_required')throw error;}
     }
    }
   }
  }
  for(const change of changes){change.day.revision=change.revision+1;delete change.day.updatedAt;change.afterSnapshot=JSON.stringify(change.day);}
  const guard=JSON.stringify(rows.map(row=>[row.date,row.revision]));
  const token=await hash(JSON.stringify({revision:calendar.revision,today,timeZone,choice:input.choice,noticeId:notice.id,actionId:input.actionId||null,profileRevision:profile.revision,versions:context.versions.map(row=>row.id),guard,logs:context.logs.map(row=>[row.id,row.revision])}));
  return {next,changes,guard,profileRevision:profile.revision,token,notice,original};
 }
 async function preview(env,id,input){
  const context=await detect(env,id,input),prepared=await prepare(env,id,input,context);
  return {revision:context.calendar.revision,token:prepared.token,replacements:prepared.changes.map(row=>({date:row.date,revision:row.revision})),requiresNutritionConfirmation:input.choice==='move'&&prepared.changes.length>0};
 }
 async function apply(env,id,input,actor='client:'+id){
  if(!validId(input.operationId))fail('training_operation_required');
  const payloadHash=await hash(JSON.stringify(input)),old=await db(env).prepare('SELECT * FROM planner_schedule_operations WHERE client_id=?1 AND id=?2').bind(id,input.operationId).first();
  if(old){if(old.payload_hash!==payloadHash)fail('sync_operation_reused',409);return JSON.parse(old.response);}
  const context=await detect(env,id,input),{calendar,today}=context;
  if(input.revision!==calendar.revision)fail('planner_conflict',409);
  const prepared=await prepare(env,id,input,context),{next,changes,guard,profileRevision,token}=prepared;
  if(input.previewToken!==token)fail('schedule_preview_changed',409);
  if(input.choice==='move'&&changes.length&&input.replaceNutrition!==true)fail('schedule_nutrition_confirmation_required',409);
  const response={ok:true,actionId:input.operationId,effectiveDate:today,choice:input.choice,revision:calendar.revision+1},detail={diaries:changes.map(row=>({date:row.date,before:row.before,afterRevision:row.day.revision,afterSnapshot:row.afterSnapshot}))};
  if(input.choice==='undo'){const original=next.actions.find(row=>row.id===input.actionId);if(original){original.undoneBy=actor;original.undoneAt=now();}}
  // The initial CAS validates the entire future diary set, including newly
  // created rows. All following writes are gated on that CAS in one D1 batch.
  const gate="COALESCE((SELECT revision FROM planner_profiles WHERE client_id=?1),0)=?6 AND (SELECT json_group_array(json_array(date,revision)) FROM (SELECT date,revision FROM planner_diaries WHERE client_id=?1 AND date>=?7 ORDER BY date))=?8 AND (SELECT COALESCE(MAX(revision),0) FROM planner_schedule_history WHERE client_id=?1)=?9 AND (SELECT json_group_array(id) FROM (SELECT id FROM planner_versions WHERE client_id=?1 ORDER BY kind,sequence DESC))=?10 AND (SELECT json_group_array(json_array(id,revision)) FROM (SELECT id,revision FROM training_items WHERE client_id=?1 AND kind='session' AND deleted=0 ORDER BY id))=?11";
  const statements=[db(env).prepare('INSERT INTO planner_schedule_state(client_id,revision,snapshot,operation_id,updated_at) SELECT ?1,1,?2,?3,?4 WHERE '+gate+' ON CONFLICT(client_id) DO UPDATE SET revision=planner_schedule_state.revision+1,snapshot=excluded.snapshot,operation_id=excluded.operation_id,updated_at=excluded.updated_at WHERE planner_schedule_state.revision=?5 AND '+gate).bind(id,JSON.stringify(next),input.operationId,now(),calendar.revision,profileRevision,today,guard,Math.max(0,...calendar.history.map(row=>row.revision)),JSON.stringify(context.versions.map(row=>row.id)),JSON.stringify(context.logs.map(row=>[row.id,row.revision])))];
  for(const row of changes){
   statements.push(db(env).prepare('UPDATE planner_diaries SET snapshot=?1,revision=revision+1,updated_at=?2,updated_by=?3 WHERE client_id=?4 AND date=?5 AND revision=?6 AND EXISTS(SELECT 1 FROM planner_schedule_state WHERE client_id=?4 AND operation_id=?7)').bind(row.afterSnapshot,now(),actor,id,row.date,row.revision,input.operationId));
   statements.push(db(env).prepare('INSERT INTO planner_diary_history(id,client_id,date,revision,snapshot,actor,created_at) SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS(SELECT 1 FROM planner_schedule_state WHERE client_id=?2 AND operation_id=?8)').bind(uid(),id,row.date,row.day.revision,row.afterSnapshot,actor,now(),input.operationId));
  }
  statements.push(db(env).prepare('INSERT INTO planner_schedule_operations(client_id,id,payload_hash,response,detail,created_at) SELECT ?1,?2,?3,?4,?5,?6 WHERE EXISTS(SELECT 1 FROM planner_schedule_state WHERE client_id=?1 AND operation_id=?2) ON CONFLICT DO NOTHING').bind(id,input.operationId,payloadHash,JSON.stringify(response),JSON.stringify(detail),now()));
  statements.push(db(env).prepare('INSERT INTO planner_events(id,client_id,subject_id,kind,actor,created_at,detail) SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS(SELECT 1 FROM planner_schedule_state WHERE client_id=?2 AND operation_id=?3) ON CONFLICT(id) DO NOTHING').bind('schedule:'+id+':'+input.operationId,id,input.operationId,'schedule_'+input.choice,actor,now(),JSON.stringify({actionId:input.actionId||input.operationId})));
  await db(env).batch(statements);
  const saved=await db(env).prepare('SELECT payload_hash,response FROM planner_schedule_operations WHERE client_id=?1 AND id=?2').bind(id,input.operationId).first();if(!saved)fail('planner_conflict',409);if(saved.payload_hash!==payloadHash)fail('sync_operation_reused',409);return JSON.parse(saved.response);
 }
 async function retrospective(env,id,input){
  const context=await detect(env,id,input),existing=context.calendar.state.notices.find(row=>row.id===input.noticeId);if(existing?.entries.length&&!remaining(existing,context.logs).length)return {resolved:true};
  const notice=await target(context,input),entry=remaining(notice,context.logs)[0];if(!entry)return {resolved:true};
  validate(()=>dateRange(notice.date,notice.date));return {entry,date:notice.date,noticeId:notice.id};
 }
 async function overrideContext(env,id,input){
  validate(()=>dateRange(input.fromDate,input.fromDate));validate(()=>dateRange(input.toDate,input.toDate));
  const context=await load(env,id,input);if(input.fromDate<context.today||input.toDate<context.today||input.fromDate===input.toDate)fail('schedule_future_date_required');
  const entries=await scheduledWorkouts(context.versions,context.calendar,input.fromDate,context.timeZone),entry=entries.find(row=>row.id===input.templateId);
  if(!entry||workoutLogged(context.logs,input.fromDate,entry.id))fail('schedule_workout_unavailable',409);
  if((context.calendar.state.overrides||[]).some(row=>!row.undone&&row.templateId===entry.id&&(row.fromDate===input.fromDate||row.toDate===input.fromDate)))fail('schedule_override_exists',409);
  if((await scheduledWorkouts(context.versions,context.calendar,input.toDate,context.timeZone)).some(row=>row.id===entry.id)||workoutLogged(context.logs,input.toDate,entry.id))fail('schedule_target_occupied',409);
  const token=await hash(JSON.stringify({revision:context.calendar.revision,fromDate:input.fromDate,toDate:input.toDate,entry,logs:context.logs.map(row=>[row.id,row.revision])}));
  return {...context,entry,token};
 }
 async function overridePreview(env,id,input){const c=await overrideContext(env,id,input);return {revision:c.calendar.revision,token:c.token,workout:c.entry.template.name,fromDate:input.fromDate,toDate:input.toDate};}
 async function saveOverrideState(env,id,context,next,operationId,actor,kind,payload){
  const response={ok:true,revision:context.calendar.revision+1},payloadHash=await hash(JSON.stringify(payload)),gate="(SELECT json_group_array(json_array(id,revision)) FROM (SELECT id,revision FROM training_items WHERE client_id=?1 AND kind='session' AND deleted=0 ORDER BY id))=?6 AND (SELECT json_group_array(id) FROM (SELECT id FROM planner_versions WHERE client_id=?1 ORDER BY kind,sequence DESC))=?7 AND (SELECT COALESCE(MAX(revision),0) FROM planner_schedule_history WHERE client_id=?1)=?8";
  const statements=[db(env).prepare('INSERT INTO planner_schedule_state(client_id,revision,snapshot,operation_id,updated_at) SELECT ?1,1,?2,?3,?4 WHERE '+gate+' AND (?5=0 OR EXISTS(SELECT 1 FROM planner_schedule_state WHERE client_id=?1 AND revision=?5)) ON CONFLICT(client_id) DO UPDATE SET revision=planner_schedule_state.revision+1,snapshot=excluded.snapshot,operation_id=excluded.operation_id,updated_at=excluded.updated_at WHERE planner_schedule_state.revision=?5 AND '+gate).bind(id,JSON.stringify(next),operationId,now(),context.calendar.revision,JSON.stringify(context.logs.map(row=>[row.id,row.revision])),JSON.stringify(context.versions.map(row=>row.id)),Math.max(0,...context.calendar.history.map(row=>row.revision))),
   db(env).prepare('INSERT INTO planner_schedule_operations(client_id,id,payload_hash,response,detail,created_at) SELECT ?1,?2,?3,?4,?5,?6 WHERE EXISTS(SELECT 1 FROM planner_schedule_state WHERE client_id=?1 AND operation_id=?2) ON CONFLICT DO NOTHING').bind(id,operationId,payloadHash,JSON.stringify(response),'{}',now()),
   db(env).prepare('INSERT INTO planner_events(id,client_id,subject_id,kind,actor,created_at,detail) SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS(SELECT 1 FROM planner_schedule_state WHERE client_id=?2 AND operation_id=?3)').bind(uid(),id,operationId,kind,actor,now(),JSON.stringify({operationId}))];
  await db(env).batch(statements);const saved=await db(env).prepare('SELECT payload_hash,response FROM planner_schedule_operations WHERE client_id=?1 AND id=?2').bind(id,operationId).first();if(!saved)fail('planner_conflict',409);if(saved.payload_hash!==payloadHash)fail('sync_operation_reused',409);return JSON.parse(saved.response);
 }
 async function override(env,id,input,actor){
  if(!validId(input.operationId))fail('training_operation_required');const previous=await db(env).prepare('SELECT payload_hash,response FROM planner_schedule_operations WHERE client_id=?1 AND id=?2').bind(id,input.operationId).first();if(previous){if(previous.payload_hash!==await hash(JSON.stringify(input)))fail('sync_operation_reused',409);return JSON.parse(previous.response);}const c=await overrideContext(env,id,input);if(c.calendar.revision!==input.revision||c.token!==input.previewToken)fail('schedule_preview_changed',409);
  const next=clone(c.calendar.state);next.overrides??=[];next.overrides.push({id:input.operationId,templateId:input.templateId,fromDate:input.fromDate,toDate:input.toDate,entry:c.entry,createdAt:now(),createdBy:actor});
  return saveOverrideState(env,id,c,next,input.operationId,actor,'coach_workout_moved',input);
 }
 async function undoOverride(env,id,input,actor){
  const c=await load(env,id,input);if(c.calendar.revision!==input.revision)fail('planner_conflict',409);const next=clone(c.calendar.state),row=(next.overrides||[]).find(row=>row.id===input.id&&!row.undone);
  if(!row||row.fromDate<c.today||row.toDate<c.today||workoutLogged(c.logs,row.toDate,row.templateId))fail('schedule_undo_unavailable',409);row.undone=true;row.undoneBy=actor;row.undoneAt=now();
  return saveOverrideState(env,id,c,next,uid(),actor,'coach_workout_move_undone',input);
 }
 return {state,preview,apply,retrospective,overridePreview,override,undoOverride};
}
