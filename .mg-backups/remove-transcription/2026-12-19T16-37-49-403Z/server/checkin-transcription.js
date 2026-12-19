import {fail,json,hashBytes,boundedBytes,clean} from './onboarding-core.js';
import {attachmentDownloadAllowed} from './onboarding-uploads.js';

export function createCheckinTranscription({now=()=>Date.now(),fetch=globalThis.fetch}){
 return async function transcription(env,action,input,owner){
  if(!['transcript-list','transcript-generate'].includes(action))return null;
  const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND kind='checkin'").bind(input.submissionId).first();if(!row)fail('checkin_not_found',404);
  const manifestObject=await env.ONBOARDING_FILES.get(row.manifest_key);if(!manifestObject)fail('document_not_available',404);const manifest=await manifestObject.json();
  const voices=manifest.files.filter(file=>file.id.startsWith('attachment-')&&file.mime?.startsWith('audio/'));
  if(action==='transcript-list')return json({configured:!!env.OPENAI_API_KEY,voices:voices.map(file=>({id:file.id,name:file.originalName||file.name})),transcripts:(await env.ONBOARDING_DB.prepare('SELECT attachment_id,text,model,created_at FROM checkin_transcripts WHERE submission_id=?1').bind(row.id).all()).results||[]});
  const file=voices.find(file=>file.id===input.attachmentId);if(!file||!attachmentDownloadAllowed(env,file))fail('attachment_not_available',404);
  const existing=await env.ONBOARDING_DB.prepare('SELECT text,model,created_at FROM checkin_transcripts WHERE submission_id=?1 AND attachment_id=?2 AND digest=?3').bind(row.id,file.id,file.sha256).first();if(existing)return json(existing);
  if(!env.OPENAI_API_KEY)fail('transcription_not_configured',503);
  const model=env.CHECKIN_TRANSCRIPTION_MODEL||'gpt-transcribe';if(!/^[a-zA-Z0-9._-]{1,100}$/.test(model))fail('transcription_not_configured',503);
  const jobKey=row.id+':'+file.id+':'+file.sha256,token=crypto.randomUUID(),lease=await env.ONBOARDING_DB.prepare('INSERT INTO checkin_transcription_leases(job_key,token,expires_at) VALUES(?1,?2,?3) ON CONFLICT(job_key) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at WHERE checkin_transcription_leases.expires_at<?4 RETURNING token').bind(jobKey,token,now()+3*60000,now()).first();if(!lease)fail('transcription_in_progress',409);
  try{
   const object=await env.ONBOARDING_FILES.get(file.key);if(!object)fail('attachment_not_available',404);const bytes=await boundedBytes(new Response(object.body),10*1024*1024);if(bytes.length!==file.size||await hashBytes(bytes)!==file.sha256)fail('attachment_integrity_failed',409);
   const form=new FormData();form.append('file',new Blob([bytes],{type:file.mime}),file.name);form.append('model',model);
   let response;try{response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY},body:form,signal:AbortSignal.timeout(120000),redirect:'error'});}catch{fail('transcription_service_unavailable',503);}
   if(!response.ok)fail(response.status===429?'transcription_rate_limited':'transcription_service_unavailable',response.status===429?429:503);
   const result=await response.json(),text=clean(result.text||'',100000);if(!text)fail('transcription_empty',422);
   await env.ONBOARDING_DB.prepare('INSERT INTO checkin_transcripts(submission_id,attachment_id,digest,text,model,created_at,created_by) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT DO NOTHING').bind(row.id,file.id,file.sha256,text,model,now(),owner).run();
   return json({text,model,created_at:now()});
  }finally{await env.ONBOARDING_DB.prepare('DELETE FROM checkin_transcription_leases WHERE job_key=?1 AND token=?2').bind(jobKey,token).run();}
 };
}
