import {DAY,fail} from './onboarding-core.js';
const all=async(db,sql,...params)=>(await db.prepare(sql).bind(...params).all()).results||[];
export function createCoachingRetention({now,clientDeletion}){
 async function queue(env,clientId,scope){const row=await env.ONBOARDING_DB.prepare('SELECT ended_at FROM coaching_retention WHERE client_id=?1').bind(clientId).first();if(!row)return;await env.ONBOARDING_DB.prepare('INSERT INTO coaching_retention_local_jobs(id,client_id,scope,created_at,cutoff_at) VALUES(?1,?2,?3,?4,?5) ON CONFLICT DO NOTHING').bind(clientId+'-'+scope+'-'+row.ended_at,clientId,scope,now(),row.ended_at).run();}
 async function media(env,client){
  const rows=await all(env.ONBOARDING_DB,"SELECT id,manifest_key FROM onboarding_submissions WHERE client_id=?1 AND kind IN ('questionnaire','checkin')",client.id);
  for(const row of rows){const object=await env.ONBOARDING_FILES.get(row.manifest_key);if(!object)continue;const manifest=await object.json(),removed=(manifest.files||[]).filter(file=>file.id.startsWith('attachment-'));for(const file of removed)if(file.key.startsWith('submissions/'+row.id+'/'))await env.ONBOARDING_FILES.delete(file.key);manifest.files=(manifest.files||[]).filter(file=>!file.id.startsWith('attachment-'));await env.ONBOARDING_FILES.put(row.manifest_key,JSON.stringify(manifest),{httpMetadata:{contentType:'application/json'}});await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET sync_revision=sync_revision+1,archive_manifest=NULL WHERE id=?1').bind(row.id).run();}
  const attachments=await all(env.ONBOARDING_DB,'SELECT object_key FROM nutrition_attachments WHERE client_id=?1',client.id);for(const file of attachments)await env.ONBOARDING_FILES.delete(file.object_key);
  await env.ONBOARDING_DB.prepare('DELETE FROM nutrition_attachments WHERE client_id=?1').bind(client.id).run();
  await queue(env,client.id,'media');await env.ONBOARDING_DB.prepare('UPDATE coaching_retention SET media_completed_at=?1 WHERE client_id=?2').bind(now(),client.id).run();
 }
 async function health(env,client){
  const state=await clientDeletion.retentionInventory(env,client.id),keys=await clientDeletion.retentionKeys(env,state),stamp=now();
  // Cloud objects are deleted before relational records, so failure remains retryable.
  for(let i=0;i<keys.length;i+=1000)await env.ONBOARDING_FILES.delete(keys.slice(i,i+1000));
  await queue(env,client.id,'health');
  await env.ONBOARDING_DB.batch([env.ONBOARDING_DB.prepare('UPDATE coaching_retention SET health_completed_at=?1 WHERE client_id=?2').bind(stamp,client.id),...await clientDeletion.retentionStatements(env,client.id,client.id,stamp)]);
 }
 async function cleanup(env){
  const db=env.ONBOARDING_DB;
  const clients=await all(db,"SELECT c.*,r.ended_at,r.media_completed_at,r.health_completed_at,r.hold_until FROM coaching_clients c LEFT JOIN coaching_retention r ON r.client_id=c.id WHERE c.status='left' AND c.deleted_at IS NULL AND (r.health_completed_at IS NULL OR r.media_completed_at IS NULL) ORDER BY COALESCE(r.ended_at,c.portal_access_until-604800000,c.updated_at) LIMIT 100");
  for(const client of clients){
   const active=await db.prepare("SELECT client_id FROM billing_accounts WHERE client_id=?1 AND (subscription_id IS NOT NULL OR schedule_id IS NOT NULL) AND status NOT IN ('canceled','cancelled','ended','incomplete_expired') LIMIT 1").bind(client.id).first();if(active)continue;
   const endedAt=client.ended_at||client.portal_access_until&&client.portal_access_until-7*DAY||client.updated_at;
   await db.prepare('INSERT INTO coaching_retention(client_id,ended_at) VALUES(?1,?2) ON CONFLICT DO NOTHING').bind(client.id,endedAt).run();
   if(client.hold_until>now())continue;
   if(!client.media_completed_at&&endedAt+30*DAY<=now())await media(env,client);
   if(!client.health_completed_at&&endedAt+90*DAY<=now())await health(env,client);
  }
 }
 async function tasks(env){return all(env.ONBOARDING_DB,"SELECT r.*,c.name,c.email,(SELECT COUNT(*) FROM coaching_retention_local_jobs j WHERE j.client_id=r.client_id AND j.completed_at IS NULL) AS local_pending FROM coaching_retention r JOIN coaching_clients c ON c.id=r.client_id WHERE (r.ended_at+2592000000<=?1 AND (r.manual_media_at IS NULL OR r.media_completed_at IS NULL)) OR (r.ended_at+7776000000<=?1 AND (r.manual_health_at IS NULL OR r.health_completed_at IS NULL)) OR EXISTS(SELECT 1 FROM coaching_retention_local_jobs j WHERE j.client_id=r.client_id AND j.completed_at IS NULL)",now());}
 async function manual(env,input){if(input.confirm!==true||!['media','health'].includes(input.scope))fail('retention_confirmation_required',400);await env.ONBOARDING_DB.prepare('UPDATE coaching_retention SET '+(input.scope==='media'?'manual_media_at':'manual_health_at')+'=?1 WHERE client_id=?2').bind(now(),input.clientId).run();return {ok:true};}
 async function jobs(env){return {jobs:await all(env.ONBOARDING_DB,"SELECT j.id,j.client_id AS clientId,j.scope,j.created_at,j.cutoff_at AS cutoffAt FROM coaching_retention_local_jobs j JOIN coaching_clients c ON c.id=j.client_id WHERE j.completed_at IS NULL AND c.status='left' ORDER BY j.created_at LIMIT 100")};}
 async function acknowledge(env,input){if(input.passed!==true)fail('retention_local_cleanup_incomplete',409);await env.ONBOARDING_DB.prepare('UPDATE coaching_retention_local_jobs SET completed_at=?1,result=?2 WHERE id=?3 AND completed_at IS NULL').bind(now(),JSON.stringify({deletedFiles:Number(input.deletedFiles)||0}),input.id).run();return {ok:true};}
 return {cleanup,tasks,manual,jobs,acknowledge};
}
