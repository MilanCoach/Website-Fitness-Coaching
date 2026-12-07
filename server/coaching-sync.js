import {IntakeError,fail} from './onboarding-core.js';
import {archiveDigest} from './onboarding-replacements.js';
import {attachmentDownloadAllowed} from './onboarding-uploads.js';
function storageFailure(error,stage){if(error instanceof IntakeError)throw error;const missing=/no such table:\s*coaching_sync_receipts/i.test(String(error.message)+' '+String(error.cause?.message)),problem=new IntakeError(missing?'sync_migration_required':'sync_confirmation_unavailable',503);problem.requestId=crypto.randomUUID();console.error('Mac sync storage',JSON.stringify({stage,code:problem.code,reference:problem.requestId}));throw problem;}
export async function syncStatus(env){try{await env.ONBOARDING_DB.prepare('SELECT submission_id FROM coaching_sync_receipts LIMIT 1').first();}catch(error){storageFailure(error,'database_check');}return {protocol:2,version:'2026-12-07-3',checkins:true};}
export async function confirmSync(env,body,getJSON,now){
 await syncStatus(env);const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1').bind(body.submission).first();if(!row)fail('not_found',404);const manifest=row.archive_manifest?JSON.parse(row.archive_manifest):await getJSON(env,row.manifest_key);
 if(!manifest.files.length||manifest.files.some(file=>!attachmentDownloadAllowed(env,file)||!file.sha256||!Number.isSafeInteger(file.size)||file.size<=0)||body.digest!==await archiveDigest(manifest)||body.files!==manifest.files.length||body.bytes!==manifest.files.reduce((sum,file)=>sum+file.size,0))fail('sync_confirmation_invalid',409);
 try{await env.ONBOARDING_DB.prepare('INSERT INTO coaching_sync_receipts (submission_id,digest,files,bytes,completed_at) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(submission_id) DO UPDATE SET digest=excluded.digest,files=excluded.files,bytes=excluded.bytes,completed_at=excluded.completed_at').bind(row.id,body.digest,body.files,body.bytes,now()).run();}catch(error){storageFailure(error,'confirmation_write');}return {ok:true};
}
