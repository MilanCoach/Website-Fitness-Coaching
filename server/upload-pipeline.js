import {hash,boundedBytes,fail,tokenOK,json} from './onboarding-core.js';
import {sanitizeUpload,uploadFilename,UPLOAD_MAX_BYTES,UPLOAD_MAX_TOTAL,UPLOAD_MAX_FILES,SANITIZER_VERSION} from './uploads/sanitize.js';
export function createUploadPipeline({now=()=>Date.now(),proofs,sanitize=sanitizeUpload}={}){
 async function upload(request,env,{invite,permissions,action='onboarding'}){
  const attempt=request.headers.get('X-Submission-Key');if(!tokenOK(attempt))fail('invalid_submission_key');
  await proofs.validate(env,{proof:request.headers.get('X-Upload-Proof'),inviteId:invite.id,attempt,action});
  const slot=Number(request.headers.get('X-File-Slot'));if(!Number.isInteger(slot)||slot<0||slot>=UPLOAD_MAX_FILES)fail('too_many_files');if(!permissions.media)fail('media_consent_required',403);
  let originalName;try{originalName=decodeURIComponent(request.headers.get('X-File-Name')||'');}catch{fail('invalid_filename');}uploadFilename(originalName);
  const attemptHash=await hash(attempt),requestId=crypto.randomUUID();
  const lock=await env.ONBOARDING_DB.prepare('INSERT INTO coaching_upload_locks (invite_id,request_id,lease_until) VALUES (?1,?2,?3) ON CONFLICT(invite_id) DO UPDATE SET request_id=excluded.request_id,lease_until=excluded.lease_until WHERE coaching_upload_locks.lease_until<=?4 RETURNING invite_id').bind(invite.id,requestId,now()+90000,now()).first();if(!lock)fail('upload_in_progress',409);
  let objectKey,committed=false;
  try{
   await proofs.validate(env,{proof:request.headers.get('X-Upload-Proof'),inviteId:invite.id,attempt,action});
   const input=await boundedBytes(request,UPLOAD_MAX_BYTES),others=await env.ONBOARDING_DB.prepare('SELECT COALESCE(SUM(COALESCE(source_size,size)),0) AS bytes,COUNT(*) AS files FROM onboarding_uploads WHERE invite_id=?1 AND expires_at>?2 AND NOT(attempt_hash=?3 AND slot=?4)').bind(invite.id,now(),attemptHash,slot).first();
   if(others.bytes+input.length>UPLOAD_MAX_TOTAL||others.files>=UPLOAD_MAX_FILES)fail('total_upload_limit',413);
   const file=await sanitize(originalName,request.headers.get('Content-Type'),input);
   if(request.headers.has('X-Original-File-Name')){let sourceName;try{sourceName=decodeURIComponent(request.headers.get('X-Original-File-Name'));}catch{fail('invalid_filename');}uploadFilename(sourceName);file.originalName=sourceName;}
   const previous=await env.ONBOARDING_DB.prepare('SELECT object_key FROM onboarding_uploads WHERE invite_id=?1 AND attempt_hash=?2 AND slot=?3').bind(invite.id,attemptHash,slot).first();
   objectKey=`staging/${invite.id}/${crypto.randomUUID()}`;
   await env.ONBOARDING_DB.prepare('INSERT INTO coaching_staging_objects (object_key,invite_id,created_at,expires_at) VALUES (?1,?2,?3,?4)').bind(objectKey,invite.id,now(),now()+3600000).run();
   await env.ONBOARDING_FILES.put(objectKey,file.bytes,{httpMetadata:{contentType:file.mime}});
   await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_uploads (invite_id,attempt_hash,slot,object_key,name,original_name,size,source_size,mime,checksum,expires_at,sanitized,sanitizer_version,width,height,scan_state) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,1,?12,?13,?14,?15) ON CONFLICT(invite_id,attempt_hash,slot) DO UPDATE SET object_key=excluded.object_key,name=excluded.name,original_name=excluded.original_name,size=excluded.size,source_size=excluded.source_size,mime=excluded.mime,checksum=excluded.checksum,expires_at=excluded.expires_at,sanitized=1,sanitizer_version=excluded.sanitizer_version,width=excluded.width,height=excluded.height,scan_state=excluded.scan_state').bind(invite.id,attemptHash,slot,objectKey,file.name,file.originalName,file.size,input.length,file.mime,file.sha256,now()+3600000,SANITIZER_VERSION,file.width,file.height,'sanitized').run();
   committed=true;
   if(previous){await env.ONBOARDING_FILES.delete(previous.object_key).catch(()=>{});}
   return json({slot,name:file.name,originalName:file.originalName,size:file.size,sha256:file.sha256,sanitized:true});
  }catch(error){if(objectKey&&!committed){await env.ONBOARDING_FILES.delete(objectKey).catch(()=>{});await env.ONBOARDING_DB.prepare('DELETE FROM coaching_staging_objects WHERE object_key=?1').bind(objectKey).run();}throw error;}
  finally{await env.ONBOARDING_DB.prepare('DELETE FROM coaching_upload_locks WHERE invite_id=?1 AND request_id=?2').bind(invite.id,requestId).run();}
 }
 async function reset(env,invite,attempt){
  if(invite.lease_until>now())fail('submission_in_progress',409);const attemptHash=await hash(attempt),requestId=crypto.randomUUID(),lock=await env.ONBOARDING_DB.prepare('INSERT INTO coaching_upload_locks (invite_id,request_id,lease_until) VALUES (?1,?2,?3) ON CONFLICT(invite_id) DO UPDATE SET request_id=excluded.request_id,lease_until=excluded.lease_until WHERE coaching_upload_locks.lease_until<=?4 RETURNING invite_id').bind(invite.id,requestId,now()+90000,now()).first();if(!lock)fail('upload_in_progress',409);
  try{const old=(await env.ONBOARDING_DB.prepare('SELECT object_key FROM onboarding_uploads WHERE invite_id=?1 AND attempt_hash<>?2').bind(invite.id,attemptHash).all()).results||[];for(const row of old){await env.ONBOARDING_FILES.delete(row.object_key);await env.ONBOARDING_DB.prepare('DELETE FROM coaching_staging_objects WHERE object_key=?1').bind(row.object_key).run();}await env.ONBOARDING_DB.batch([env.ONBOARDING_DB.prepare('DELETE FROM onboarding_uploads WHERE invite_id=?1 AND attempt_hash<>?2').bind(invite.id,attemptHash),env.ONBOARDING_DB.prepare('DELETE FROM coaching_submission_proofs WHERE invite_id=?1 AND attempt_hash<>?2').bind(invite.id,attemptHash)]);}finally{await env.ONBOARDING_DB.prepare('DELETE FROM coaching_upload_locks WHERE invite_id=?1 AND request_id=?2').bind(invite.id,requestId).run();}
 }
 async function cleanup(env){const stale=(await env.ONBOARDING_DB.prepare('SELECT object_key FROM coaching_staging_objects WHERE expires_at<=?1 LIMIT 100').bind(now()).all()).results||[];for(const row of stale){await env.ONBOARDING_FILES.delete(row.object_key);await env.ONBOARDING_DB.batch([env.ONBOARDING_DB.prepare('DELETE FROM onboarding_uploads WHERE object_key=?1').bind(row.object_key),env.ONBOARDING_DB.prepare('DELETE FROM coaching_staging_objects WHERE object_key=?1').bind(row.object_key)]);}await env.ONBOARDING_DB.prepare('DELETE FROM coaching_upload_locks WHERE lease_until<?1').bind(now()).run();}
 return {upload,cleanup,reset};
}
