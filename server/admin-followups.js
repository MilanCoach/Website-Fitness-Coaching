import {clean,fail,json} from './onboarding-core.js';
import {normaliseReminderConfig,reminderAfterDays,reminderEnd,reminderLocalParts} from '../assets/coaching/reminder-model.js';

export const decodeFollowup=row=>row?{...row,enabled:row.enabled!==0,config:typeof row.config==='string'?JSON.parse(row.config):row.config||null}:null;

export async function saveFollowup(env,input,{now,store,owner}){
 const db=env.ONBOARDING_DB,id=clean(input.id||crypto.randomUUID(),100),revision=input.revision??0;
 if(!/^[a-zA-Z0-9:_-]{1,100}$/.test(id)||!Number.isInteger(revision)||revision<0)fail('invalid_followup');
 const previous=await db.prepare('SELECT * FROM admin_followups WHERE id=?1').bind(id).first();
 if(previous?previous.revision!==revision:revision!==0)fail('planner_conflict',409);
 const clientId=input.clientId===undefined?previous?.client_id||null:input.clientId||null;
 if(clientId)await store.client(env,clientId);
 const title=clean(input.title??previous?.title??'',1000),note=clean(input.note??previous?.note??'',4000),dueAt=Number(input.dueAt??previous?.due_at),enabled=input.enabled===undefined?previous?.enabled!==0:input.enabled!==false;
 if(!title||!Number.isSafeInteger(dueAt)||dueAt<0)fail('invalid_followup');
 let config=input.config===undefined?decodeFollowup(previous)?.config:input.config;
 if(config){try{config=normaliseReminderConfig(config);if(config.trigger!=='date')fail('invalid_followup');}catch{fail('invalid_reminder_config');}}
 const completed=input.completed===true||input.skipped===true,at=now(),series=previous?.series_id||id,ordinal=previous?.ordinal||0;
 if(previous?.completed_at&&!completed){const later=await db.prepare('SELECT id FROM admin_followups WHERE series_id=?1 AND ordinal>?2 AND completed_at IS NOT NULL LIMIT 1').bind(series,ordinal).first();if(later)fail('planner_conflict',409);}
 const encoded=config?JSON.stringify(config):null;
 const write=previous?db.prepare('UPDATE admin_followups SET client_id=?1,title=?2,note=?3,due_at=?4,completed_at=?5,skipped_at=?6,config=?7,enabled=?8,series_id=?9,revision=revision+1,updated_at=?10,updated_by=?11 WHERE id=?12 AND revision=?13 RETURNING *').bind(clientId,title,note,dueAt,completed?at:null,input.skipped===true?at:null,encoded,enabled?1:0,series,at,owner,id,revision):db.prepare('INSERT INTO admin_followups(id,client_id,title,note,due_at,completed_at,skipped_at,config,enabled,series_id,ordinal,revision,updated_at,updated_by) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?1,0,1,?10,?11 WHERE NOT EXISTS(SELECT 1 FROM admin_followups WHERE id=?1) RETURNING *').bind(id,clientId,title,note,dueAt,completed?at:null,input.skipped===true?at:null,encoded,enabled?1:0,at,owner);
 const statements=[write],gate='EXISTS(SELECT 1 FROM admin_followups WHERE id=?1 AND revision=?2 AND updated_at=?3)';
 if(previous?.completed_at&&!completed)statements.push(db.prepare('DELETE FROM admin_followups WHERE series_id=?4 AND ordinal>?5 AND completed_at IS NULL AND '+gate).bind(id,revision+1,at,series,ordinal));
 if(completed&&!previous?.completed_at&&enabled&&config?.intervalDays){
  let next=reminderAfterDays(config.cadence==='completion'?at:dueAt,config.intervalDays,config.time);
  if(config.cadence==='scheduled'&&next<=at){const days=Math.floor((Date.parse(reminderLocalParts(at).date)-Date.parse(reminderLocalParts(next).date))/86400000);next=reminderAfterDays(next,Math.max(1,Math.floor(days/config.intervalDays)+1)*config.intervalDays,config.time);}
  const end=reminderEnd(config);
  if((config.maxOccurrences===null||ordinal+1<config.maxOccurrences)&&(end===null||next<=end))statements.push(db.prepare('INSERT INTO admin_followups(id,client_id,title,note,due_at,config,enabled,series_id,ordinal,revision,updated_at,updated_by) SELECT ?4,?5,?6,?7,?8,?9,1,?10,?11,1,?3,?12 WHERE '+gate+' ON CONFLICT(series_id,ordinal) DO NOTHING').bind(id,revision+1,at,crypto.randomUUID(),clientId,title,note,next,encoded,series,ordinal+1,owner));
 }
 const result=await db.batch(statements),row=result[0]?.results?.[0];
 if(!row)fail('planner_conflict',409);
 return json(decodeFollowup(row));
}
