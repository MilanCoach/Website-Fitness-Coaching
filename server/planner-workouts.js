import {hash,json,fail,clean} from './onboarding-core.js';
import {strongImport} from '../assets/planner/strong-import.js';
import {dateRange,uid} from '../assets/planner/model.js';
import {validate,plannerEvent} from './planner-store.js';
export function createPlannerWorkouts({now=()=>Date.now() }={}){
 const db=env=>env.ONBOARDING_DB;
 async function list(env,id,start,end){validate(()=>dateRange(start,end,366));return {sets:((await db(env).prepare('SELECT snapshot FROM planner_workout_sets WHERE client_id=?1 AND date>=?2 AND date<=?3 ORDER BY date,identity').bind(id,start,end).all()).results||[]).map(row=>JSON.parse(row.snapshot)),notes:(await db(env).prepare('SELECT * FROM planner_workout_notes WHERE client_id=?1 AND start_date<=?3 AND end_date>=?2 ORDER BY created_at').bind(id,start,end).all()).results||[]};}
 async function imported(env,id,input,actor){
  validate(()=>dateRange(input.start,input.end,366));const existing=await list(env,id,input.start,input.end),result=validate(()=>strongImport(input.text,{weightUnit:input.weightUnit,distanceUnit:input.distanceUnit||'m',start:input.start,end:input.end,existing:existing.sets}));
  if(!input.commit)return {...result,sets:result.sets.slice(0,2000),ready:result.sets.length,preview:true};
  if(result.errors.length||result.conflicts.length)fail('workout_import_needs_review',409);
  let added=0;for(let i=0;i<result.sets.length;i+=75){const batch=result.sets.slice(i,i+75);const changes=await db(env).batch(await Promise.all(batch.map(async set=>db(env).prepare('INSERT INTO planner_workout_sets (id,client_id,identity,fingerprint,date,snapshot,imported_at,imported_by,source) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9) ON CONFLICT(client_id,identity) DO NOTHING RETURNING id').bind(await hash(id+'|'+set.identity),id,set.identity,set.fingerprint,set.date,JSON.stringify(set),now(),actor,input.source==='whatsapp'?'whatsapp':'strong'))));added+=changes.reduce((sum,row)=>sum+(row.results?.length||0),0);}
  await plannerEvent(env,{clientId:id,kind:'workout_imported',actor,at:now(),detail:{added,duplicates:result.duplicates,outsidePeriod:result.outsidePeriod,source:input.source==='whatsapp'?'whatsapp':'strong'}}).run();return {added,duplicates:result.duplicates+result.sets.length-added,outsidePeriod:result.outsidePeriod};
 }
 async function note(env,id,input,actor){validate(()=>dateRange(input.start,input.end,366));const content=clean(input.text||'',100000);if(!content)fail('workout_note_required');const noteId=uid();await db(env).prepare('INSERT INTO planner_workout_notes (id,client_id,start_date,end_date,content,filename,source,created_at,author) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)').bind(noteId,id,input.start,input.end,content,clean(input.filename||'Workout notes.txt',180),input.source==='whatsapp'?'whatsapp':'client',now(),actor).run();return {id:noteId};}
 return {list,imported,note};
}
