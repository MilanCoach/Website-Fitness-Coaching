import {hash,fail,DAY,clean} from './onboarding-core.js';
import {CONTENT_VERSION,QUESTIONNAIRE_SECTIONS} from '../assets/onboarding/schema.js';
import {recordEvent} from './onboarding-events.js';
export const archiveDigest=manifest=>hash(JSON.stringify(manifest.files.map(file=>({id:file.id,name:file.name,size:file.size||null,sha256:file.sha256||null}))));
export function createReplacements({now=()=>Date.now(),getJSON,contractRecord,issue}){
 async function newQuestionnaire(env,clientId,owner,origin,personalMessage=''){
  const {row,record}=await contractRecord(env,clientId);if(!row.contract_state.startsWith('complete'))fail('guardian_approval_pending',409);
  return issue(env,{kind:'questionnaire',clientId,parent:row.id,name:record.data.identity.name,email:record.data.identity.email,snapshot:{...record.snapshot,questionnaireVersion:CONTENT_VERSION,questionnaireSections:QUESTIONNAIRE_SECTIONS},approvedBy:owner,origin,personalMessage});
 }
 async function request(env,clientId,owner,origin,personalMessage=''){
  personalMessage=clean(personalMessage,4000);
  const {row}=await contractRecord(env,clientId);if(!row.contract_state.startsWith('complete'))fail('guardian_approval_pending',409);
  const pending=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_replacements WHERE client_id=?1 AND status<>'complete'").bind(clientId).first();if(pending)return {archivePending:true};
  const old=(await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE client_id=?1 AND kind='questionnaire' AND current=1 ORDER BY created_at,id").bind(clientId).all()).results||[];
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE client_id=?1 AND kind='questionnaire' AND status='active'").bind(clientId).run();
  if(!old.length)return {...await newQuestionnaire(env,clientId,owner,origin,personalMessage),archivePending:false};
  await env.ONBOARDING_DB.batch([
   env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET archive_requested_at=?1 WHERE client_id=?2 AND kind='questionnaire' AND current=1").bind(now(),clientId),
   env.ONBOARDING_DB.prepare("INSERT INTO onboarding_replacements (client_id,submission_id,requested_at,approved_by,origin,status,new_invite_id,lease_until,personal_message) VALUES (?1,?2,?3,?4,?5,'archive_pending',NULL,0,?6) ON CONFLICT(client_id) DO UPDATE SET submission_id=excluded.submission_id,requested_at=excluded.requested_at,approved_by=excluded.approved_by,origin=excluded.origin,status='archive_pending',new_invite_id=NULL,lease_until=0,personal_message=excluded.personal_message").bind(clientId,old.at(-1).id,now(),owner,origin,personalMessage)
  ]);
  for(const previous of old)await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET revoked_at=?1,otp_hash=NULL WHERE submission_id=?2 AND used_at IS NULL AND revoked_at IS NULL').bind(now(),previous.id).run();
  await recordEvent(env,{clientId,subjectId:old.at(-1).id,kind:'questionnaire_archive_requested',at:now(),actor:owner,key:'archive-request:'+clientId+':'+now()});
  return {archivePending:true};
 }
 async function acknowledge(env,submissionId,digest){
  const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND kind='questionnaire' AND current=1 AND archive_requested_at IS NOT NULL").bind(submissionId).first();if(!row)fail('archive_not_requested',409);
  const manifest=await getJSON(env,row.manifest_key);if(digest!==await archiveDigest(manifest))fail('archive_manifest_mismatch',409);
  await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET archived_at=?1,archive_manifest=?2 WHERE id=?3 AND archive_requested_at IS NOT NULL').bind(now(),JSON.stringify(manifest),row.id).run();
  await recordEvent(env,{clientId:row.client_id,subjectId:row.id,kind:'questionnaire_archived_on_mac',at:now(),actor:'Mac sync',key:'mac-archive:'+row.id});
  await process(env,row.client_id);return {ok:true};
 }
 async function process(env,clientId){
  const job=await env.ONBOARDING_DB.prepare("UPDATE onboarding_replacements SET lease_until=?1 WHERE client_id=?2 AND status<>'complete' AND lease_until<=?3 RETURNING *").bind(now()+120000,clientId,now()).first();if(!job)return;
  try{
   const old=(await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE client_id=?1 AND kind='questionnaire' AND archive_requested_at IS NOT NULL AND superseded_at IS NULL ORDER BY created_at,id").bind(clientId).all()).results||[];
   if(old.some(row=>!row.archived_at))return;
   for(const row of old){
    const manifest=row.archive_manifest?JSON.parse(row.archive_manifest):await getJSON(env,row.manifest_key);
    await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET current=0 WHERE id=?1').bind(row.id).run();
    await env.ONBOARDING_FILES.delete([...manifest.files.map(file=>file.key),`submissions/${row.id}/record.json`,`submissions/${row.id}/result.json`,row.manifest_key]);
    await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET current=0,superseded_at=?1,archive_manifest=NULL,receipt_hash='superseded-'||id,receipt_expires_at=0,final_receipt=NULL WHERE id=?2").bind(now(),row.id).run();
    await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_downloads WHERE submission_id=?1').bind(row.id).run();
    await recordEvent(env,{clientId,subjectId:row.id,kind:'questionnaire_cloud_copy_deleted',at:now(),actor:job.approved_by,key:'cloud-replaced:'+row.id});
   }
   const active=await env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_invites WHERE client_id=?1 AND kind='questionnaire' AND status='active' AND created_at>=?2 AND expires_at>?3").bind(clientId,job.requested_at,now()).first();
   const invited=active||await newQuestionnaire(env,clientId,job.approved_by,job.origin,job.personal_message);
   await env.ONBOARDING_DB.prepare("UPDATE onboarding_replacements SET status='complete',new_invite_id=?1,lease_until=0 WHERE client_id=?2").bind(invited.id,clientId).run();
  }finally{await env.ONBOARDING_DB.prepare('UPDATE onboarding_replacements SET lease_until=0 WHERE client_id=?1').bind(clientId).run();}
 }
 async function resume(env){const jobs=(await env.ONBOARDING_DB.prepare("SELECT client_id FROM onboarding_replacements WHERE status<>'complete' AND lease_until<=?1 LIMIT 10").bind(now()).all()).results||[];for(const job of jobs)await process(env,job.client_id);}
 return {request,acknowledge,resume};
}
