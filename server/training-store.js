import {normaliseHomeEntry} from '../assets/planner/home-model.js';
import {fail,hash,clean} from './onboarding-core.js';
import {template,normaliseSession,exerciseDefinition,notes,editedMarkers,copy,summary,csv,day} from '../assets/training/model.js';
import {matchExercise} from '../assets/training/catalogue.js';

const kinds=['session','template','draft','exercise','pin','settings','request','weight','cardio'];
const validId=value=>typeof value==='string'&&value.length<=150&&/^[\p{L}\p{N}_.: -]+$/u.test(value);
const rowValue=row=>row?{...JSON.parse(row.snapshot),id:row.id,revision:row.revision,deleted:!!row.deleted,updatedAt:row.updated_at}:null;
export function createTraining({now=()=>Date.now(),store}={}){
 const db=env=>env.ONBOARDING_DB;
 async function item(env,clientId,kind,id){return rowValue(await db(env).prepare('SELECT * FROM training_items WHERE client_id=?1 AND kind=?2 AND id=?3').bind(clientId,kind,id).first());}
 async function programme(env,clientId){
  const versions=(await store.versions(env,clientId)).filter(version=>version.kind==='training'),current=versions[0]||null,active=[],past=[],known=new Set();
  for(const version of versions)for(const routine of version.plan.routines){
   const snapshot=template(routine,version.plan.language),templateVersion=await hash(JSON.stringify(snapshot)),key=snapshot.id+':'+templateVersion;if(known.has(key))continue;known.add(key);
   const entry={id:snapshot.id,kind:'coach',versionId:version.id,templateVersion,programme:version.title,sequence:version.sequence,publishedAt:version.publishedAt,template:snapshot};
   (version.id===current.id?active:past).push(entry);
  }
  return {programme:current?{id:current.id,title:current.title,sequence:current.sequence,publicationNote:current.publicationNote,instructions:current.plan.instructions}:null,coachTemplates:active,pastTemplates:past.filter(old=>!active.some(entry=>entry.id===old.id&&entry.templateVersion===old.templateVersion))};
 }
 async function state(env,clientId){
  const rows=(await db(env).prepare('SELECT * FROM training_items WHERE client_id=?1 ORDER BY updated_at DESC,id').bind(clientId).all()).results||[],all=rows.map(row=>({kind:row.kind,value:rowValue(row)}));
  const of=kind=>all.filter(row=>row.kind===kind&&!row.value.deleted).map(row=>row.value);
  const legacyRows=((await db(env).prepare('SELECT snapshot FROM planner_workout_sets WHERE client_id=?1 ORDER BY date,identity').bind(clientId).all()).results||[]).map(row=>{const set=JSON.parse(row.snapshot);return {...set,exerciseId:matchExercise(set.exercise)?.id||'legacy:'+String(set.exercise||'').trim().toLowerCase()};});
  const adopted=new Set(all.filter(row=>row.kind==='session').flatMap(row=>row.value.legacyIdentities||[])),legacy=legacyRows.filter(row=>!adopted.has(row.identity));
  return {...await programme(env,clientId),sessions:of('session'),bodyWeights:of('weight'),cardioLogs:of('cardio'),templates:of('template'),archivedTemplates:all.filter(row=>row.kind==='template'&&row.value.deleted).map(row=>row.value),drafts:of('draft'),exercises:of('exercise'),pins:of('pin'),requests:of('request'),settings:of('settings')[0]||{id:'settings',revision:0,defaultRestSeconds:90,restEnabled:true,distanceUnit:'km'},legacy,tombstones:all.filter(row=>row.value.deleted).map(row=>({kind:row.kind,id:row.value.id,revision:row.value.revision}))};
 }
 function protect(snapshot,reference){
  snapshot.notes={...notes(snapshot.notes),coach:reference?.notes?.coach||''};
  for(const exercise of snapshot.exercises||[]){const old=reference?.exercises?.find(row=>row.id===exercise.id);exercise.notes={...notes(exercise.notes),coach:old?.notes?.coach||''};if(old){if(old.rir!=null)exercise.rir=old.rir;else delete exercise.rir;exercise.instructions=copy(old.instructions||{});exercise.alternatives=copy(old.alternatives||[]);}}
 }
 async function prepareValue(env,clientId,input,actor){
  if(actor!=='client:'+clientId&&input.kind!=='exercise')fail('training_logs_read_only',403);
  const {kind,id}=input;if(!kinds.includes(kind)||!validId(id))fail('training_invalid',400);
  const previous=await item(env,clientId,kind,id),expected=input.revision??0;if(!Number.isInteger(expected)||expected<0||expected!==(previous?.revision||0))fail('planner_conflict',409);
  const value=input.value||{},deleted=input.deleted===true;let snapshot;
  if(kind==='weight'||kind==='cardio'){snapshot={id,...normaliseHomeEntry(kind,value,now())};
  }else if(kind==='session'){
   snapshot=normaliseSession({...value,id});if(previous?.status==='complete'&&snapshot.status!=='complete')fail('training_completed',409);
   if(previous&&JSON.stringify(snapshot.source)!==JSON.stringify(previous.source))fail('training_source_changed',409);
   if(previous?.historicalDate&&snapshot.historicalDate!==previous.historicalDate)fail('training_historical_date_changed',409);
   if(snapshot.historicalDate&&!deleted){const duplicate=await db(env).prepare("SELECT id FROM training_items WHERE client_id=?1 AND kind='session' AND deleted=0 AND date=?2 AND id<>?3 AND json_extract(snapshot,'$.source.kind')='coach' AND json_extract(snapshot,'$.source.id')=?4 AND (state='complete' OR json_extract(snapshot,'$.historicalDate') IS NOT NULL)").bind(clientId,snapshot.date,id,snapshot.source?.id||'').first();if(duplicate)fail('training_retrospective_exists',409);}
   if(previous?.startingTemplate)snapshot.startingTemplate=copy(previous.startingTemplate);
   let reference=previous;
   if(!previous&&snapshot.source?.kind==='coach'){const base=await store.version(env,snapshot.source.versionId,clientId);const routine=base.plan.routines.find(row=>row.id===snapshot.source.id);if(!routine)fail('template_not_found',404);reference=template(routine,base.plan.language);if(snapshot.source.templateVersion!==await hash(JSON.stringify(reference)))fail('training_source_changed',409);}
   else if(!previous&&snapshot.source?.kind==='personal')reference=await item(env,clientId,'template',snapshot.source.id);
   protect(snapshot,reference);snapshot.edited=editedMarkers(previous,snapshot);
   snapshot.legacyIdentities=previous?.legacyIdentities||[];if(!previous&&Array.isArray(value.legacyIdentities)&&value.legacyIdentities.length){const rows=(await db(env).prepare('SELECT identity FROM planner_workout_sets WHERE client_id=?1').bind(clientId).all()).results||[],owned=new Set(rows.map(row=>row.identity));snapshot.legacyIdentities=value.legacyIdentities.filter(identity=>owned.has(identity));if(snapshot.legacyIdentities.length!==value.legacyIdentities.length)fail('training_invalid',400);}
   if(snapshot.status==='active'&&!deleted){const active=await db(env).prepare("SELECT id FROM training_items WHERE client_id=?1 AND kind='session' AND state='active' AND deleted=0 AND id<>?2").bind(clientId,id).first();if(active)fail('training_active_exists',409);}
  }else if(kind==='template'||kind==='draft'){
   snapshot=template({...value,id});if(kind==='draft'){
    snapshot.source={id:clean(value.source?.id||id,100),versionId:clean(value.source?.versionId||'',100),templateVersion:clean(value.source?.templateVersion||'',150)};
    const base=await store.version(env,snapshot.source.versionId,clientId),original=base.plan.routines.find(row=>row.id===snapshot.source.id);if(!original)fail('template_not_found',404);
    const reference=template(original,base.plan.language);if(snapshot.source.templateVersion!==await hash(JSON.stringify(reference)))fail('training_source_changed',409);protect(snapshot,reference);
   }else{protect(snapshot,previous||value.origin&&template((await store.version(env,value.origin.versionId,clientId)).plan.routines.find(row=>row.id===value.origin.id)||{}));if(value.origin)snapshot.origin={versionId:clean(value.origin.versionId,100),id:clean(value.origin.id,100)};}
  }else if(kind==='exercise'){
   snapshot=exerciseDefinition({...value,id});
  }else if(kind==='pin'){snapshot={id,note:clean(value.note||'',12000)};
  }else if(kind==='settings'){snapshot={id,defaultRestSeconds:Number(value.defaultRestSeconds??90),restEnabled:value.restEnabled!==false,timeUnit:value.timeUnit==='min'?'min':'s',distanceUnit:['m','km','mi','yd'].includes(value.distanceUnit)?value.distanceUnit:'km'};if(!Number.isFinite(snapshot.defaultRestSeconds)||snapshot.defaultRestSeconds<0||snapshot.defaultRestSeconds>86400)fail('training_invalid',400);
  }else{
   const source=value.source;if(!source?.versionId)fail('training_invalid',400);
   const base=await store.version(env,source.versionId,clientId),original=base.plan.routines.find(row=>row.id===source.id);if(!original)fail('template_not_found',404);
   const reference=template(original,base.plan.language);if(source.templateVersion!==await hash(JSON.stringify(reference)))fail('training_source_changed',409);
   const proposed=template(value.proposal);proposed.id=source.id;protect(proposed,reference);
   snapshot={id,source:copy(source),proposal:proposed,original:reference,note:clean(value.note||'',8000),status:'pending',submittedAt:now()};
   if(deleted)fail('training_invalid',400);
  }
  if(JSON.stringify(snapshot).length>700000)fail('training_too_large',400);
  const response={...snapshot,id,revision:expected+1,updatedAt:now(),deleted};return {kind,id,expected,response,previous};
 }
 async function prepare(...args){try{return await prepareValue(...args);}catch(error){if(error.code)throw error;fail('planner_invalid_input',400,clean(error.message,400));}}
 function statement(env,clientId,prepared,operationId,gate='1',gateBindings=[]){
  const {kind,id,expected,response}=prepared;
  return db(env).prepare("INSERT INTO training_items(client_id,kind,id,snapshot,revision,state,date,deleted,updated_at,operation_id) SELECT ?1,?2,?3,?4,1,?5,?6,?7,?8,?9 WHERE "+gate+" ON CONFLICT(client_id,kind,id) DO UPDATE SET snapshot=excluded.snapshot,revision=training_items.revision+1,state=excluded.state,date=excluded.date,deleted=excluded.deleted,updated_at=excluded.updated_at,operation_id=excluded.operation_id WHERE training_items.revision=?10 AND "+gate).bind(clientId,kind,id,JSON.stringify(response),response.status||'',response.date||'',response.deleted?1:0,response.updatedAt,operationId,expected,...gateBindings);
 }
 async function save(env,clientId,input,actor){
  const operationId=input.operationId;if(!validId(operationId))fail('training_operation_required',400);
  const payloadHash=await hash(JSON.stringify(input)),previous=await db(env).prepare('SELECT * FROM training_operations WHERE client_id=?1 AND id=?2').bind(clientId,operationId).first();
  if(previous){if(previous.payload_hash!==payloadHash)fail('sync_operation_reused',409);return JSON.parse(previous.response);}
  const prepared=await prepare(env,clientId,input,actor),sql=statement(env,clientId,prepared,operationId,'NOT EXISTS(SELECT 1 FROM training_operations WHERE client_id=?1 AND id=?9)'),receipt=db(env).prepare("INSERT INTO training_operations(client_id,id,payload_hash,response,created_at) SELECT ?1,?2,?3,?4,?5 WHERE EXISTS(SELECT 1 FROM training_items WHERE client_id=?1 AND operation_id=?2) ON CONFLICT DO NOTHING").bind(clientId,operationId,payloadHash,JSON.stringify(prepared.response),now());
  try{await db(env).batch([sql,receipt]);}catch(error){if(/training_historical_workout/.test(error.message))fail('training_retrospective_exists',409);if(/UNIQUE.*training_items.client_id/.test(error.message))fail('training_active_exists',409);throw error;}
  const saved=await db(env).prepare('SELECT * FROM training_operations WHERE client_id=?1 AND id=?2').bind(clientId,operationId).first();if(!saved)fail('planner_conflict',409);if(saved.payload_hash!==payloadHash)fail('sync_operation_reused',409);return JSON.parse(saved.response);
 }
 async function period(env,clientId,start,end){
  const sessions=((await db(env).prepare("SELECT * FROM training_items WHERE client_id=?1 AND kind='session' AND deleted=0 AND state='complete' AND date>=?2 AND date<=?3 ORDER BY date DESC").bind(clientId,start,end).all()).results||[]).map(rowValue);
  return {sessions,summary:summary(sessions),status:sessions.length?'logged':'no-logged-data'};
 }
 async function resolve(env,clientId,input,actor,origin){
  const request=await item(env,clientId,'request',input.id);if(!request||request.status!=='pending')fail('review_not_pending',409);
  if(input.decision==='decline'){const value={...request,status:'declined',coachReply:clean(input.reply||'',8000),resolvedAt:now(),resolvedBy:actor};const result=await db(env).prepare("UPDATE training_items SET snapshot=?1,state='declined',revision=revision+1,updated_at=?2 WHERE client_id=?3 AND kind='request' AND id=?4 AND revision=?5 RETURNING id").bind(JSON.stringify(value),now(),clientId,input.id,request.revision).first();if(!result)fail('planner_conflict',409);return {ok:true};}
  if(input.decision!=='publish')fail('training_invalid',400);
  const current=await store.latest(env,clientId,'training');if(!current)fail('plan_not_found',404);
  const routine=current.plan.routines.find(row=>row.id===request.source.id),stale=!routine||await hash(JSON.stringify(template(routine,current.plan.language)))!==request.source.templateVersion;
  if(stale&&!input.confirmRebase)fail('review_base_changed',409);
  const proposal=template(input.proposal||request.proposal);proposal.id=request.source.id;
  // Coach controls coach notes; the client's own notes are carried forward.
  proposal.notes.client=request.proposal.notes.client;
  for(const exercise of proposal.exercises){const previous=request.proposal.exercises.find(row=>row.id===exercise.id);exercise.notes.client=previous?.notes.client||'';}
  const plan=copy(current.plan),index=plan.routines.findIndex(row=>row.id===request.source.id);if(index<0)plan.routines.push(proposal);else plan.routines[index]=proposal;
  // Store publication and request resolution share the same transaction.
  return store.publish(env,{clientId,plan,baseVersionId:current.id,requestId:input.requestId,trainingReviewId:request.id,trainingReviewRevision:request.revision},actor,origin);
 }
 async function exportCSV(env,clientId){const data=await state(env,clientId);return csv(data.sessions,data.legacy);}
 return {state,programme,item,prepare,statement,save,period,resolve,exportCSV};
}
