import {fail} from './onboarding-core.js';
// Old installers still receive the original complete list. New installers page
// through lightweight revisions and fetch only changed or unverified manifests.
export async function syncPage(env,kind,input={}){
 const plans=kind==='plans',limit=input.limit===undefined?null:Number(input.limit);
 if(limit!==null&&(!Number.isInteger(limit)||limit<1||limit>200))fail('invalid_sync_page');
 let time=0,id='';
 if(input.cursor){const match=/^(\d+)\.([a-zA-Z0-9_:-]{1,160})$/.exec(input.cursor);if(!match||!Number.isSafeInteger(Number(match[1])))fail('invalid_sync_page');time=Number(match[1]);id=match[2];}
 const source=plans?'planner_versions v LEFT JOIN planner_sync_receipts s ON s.version_id=v.id':'onboarding_submissions v';
 const stamp=plans?'v.published_at':'v.created_at',columns=plans?'v.id,v.client_id,v.kind,v.published_at,s.completed_at':'v.id,v.client_id,v.kind,v.name,v.created_at,v.manifest_key,v.current,v.archive_requested_at,v.archived_at,v.sync_revision';
 const eligible=plans?'1=1':'(v.current=1 OR (v.archive_requested_at IS NOT NULL AND v.superseded_at IS NULL))';
 const sql=`SELECT ${columns} FROM ${source} WHERE ${eligible}`+(limit===null?'':` AND (${stamp}>?1 OR (${stamp}=?1 AND v.id>?2))`)+` ORDER BY ${stamp},v.id`+(limit===null?'':' LIMIT ?3');
 const statement=env.ONBOARDING_DB.prepare(sql),rows=(await(limit===null?statement:statement.bind(time,id,limit+1)).all()).results||[];
 const page=limit===null?rows:rows.slice(0,limit),last=page.at(-1),nextCursor=limit!==null&&rows.length>limit?String(last[plans?'published_at':'created_at'])+'.'+last.id:null;
 return {[kind]:page,nextCursor};
}
