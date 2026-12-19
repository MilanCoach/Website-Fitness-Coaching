import {syncRetention} from './mac-sync-retention.mjs';
import {syncPlans} from './mac-sync-plans.mjs';
import {syncList,cacheSignature,cachedArchive} from './mac-sync-cache.mjs';
import {mkdir,realpath} from 'node:fs/promises';
import path from 'node:path';
import {syncEligible,localFile,writeDownload} from './mac-sync-files.mjs';
import {openArchive} from './mac-sync-layout.mjs';
export const MAC_SYNC_VERSION='2026-12-19-retention';
export function syncRequest({origin,credential,fetcher=globalThis.fetch}){
 const base=new URL(origin);if(base.protocol!=='https:'||base.pathname!=='/'||base.username||base.password||base.search||base.hash)throw new Error('The website address must be HTTPS, without a path or private link.');if(typeof credential!=='string'||credential.length<24)throw new Error('The sync credential is missing. Run the Mac installer again.');
 return async(endpoint,params={},body)=>{const url=new URL('/api/onboarding/sync/'+endpoint,base);for(const [key,value]of Object.entries(params))url.searchParams.set(key,value);const response=await fetcher(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(90000)});if(!response.ok){let code,reference;try{const problem=await response.json();code=problem.code;reference=problem.requestId;}catch{}const error=new Error(code==='sync_migration_required'?'The website database needs updating. Rerun the updated Mac installer for this configuration.':code==='sync_confirmation_unavailable'?'The files were downloaded, but the website could not record confirmation. Retry later or check the Worker logs.':response.status===401?'The sync credential does not match this website. Run the Mac installer for this configuration again.':response.status===404&&endpoint==='status'?'Deploy the website update before installing Mac sync.':'Sync '+endpoint+' failed (HTTP '+response.status+(code?', '+code:'')+').');if(/^[a-f0-9-]{36}$/.test(reference||''))error.message+=' Reference: '+reference;error.status=response.status;error.code=code;throw error;}return response;};
}
async function boundedDownload(response,size){if(!Number.isSafeInteger(size)||size<=0||size>80*1024*1024)throw new Error('The file has an invalid size.');if(!response.body)throw new Error('The downloaded file is empty.');const reader=response.body.getReader(),chunks=[];let total=0;for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>size){await reader.cancel();throw new Error('The downloaded file is larger than its verified size.');}chunks.push(value);}if(total!==size)throw new Error('The download is incomplete.');const bytes=new Uint8Array(total);let offset=0;for(const value of chunks){bytes.set(value,offset);offset+=value.length;}return bytes;}
export async function syncSubmissions(options){
 const status=await(await options.request('status')).json();let job=null;
 if(status.archiveJobs)job=await(await options.request('archive-claim',{},{})).json();
 try{const result=await runSync({...options,initialStatus:status,verifyAll:options.verifyAll||!!job?.job});
  if(job?.job)await options.request('archive-result',{}, {id:job.job.id,leaseToken:job.leaseToken,passed:!result.failed&&!result.blocked&&!result.confirmationPending&&!result.legacyPending,result});
  return result;
 }catch(error){if(job?.job)await options.request('archive-result',{}, {id:job.job.id,leaseToken:job.leaseToken,passed:false,result:{failed:1}}).catch(()=>{});throw error;}
}
async function runSync({destination,request,archiveSources=[],quarantine=()=>{},report=()=>{},verifyAll=false,initialStatus}){
 let root=path.resolve(destination);if(root===path.parse(root).root)throw new Error('Choose a client folder, not the root of your disk.');await mkdir(root,{recursive:true,mode:0o700});root=await realpath(root);
 const status=initialStatus||await(await request('status')).json();if(status.protocol!==2)throw new Error('This website needs the latest Mac sync update.');const list={submissions:await syncList(request,'list','submissions')};
 if(status.retentionJobs)await syncRetention({request,destination:root,archiveSources,report});
 const layout=await openArchive(root),migration=await layout.importPrevious(archiveSources,list.submissions,quarantine,report),result={version:MAC_SYNC_VERSION,submissions:0,copied:0,existing:0,blocked:0,failed:0,confirmationPending:0,acknowledged:0,imported:migration.imported,legacyPending:migration.pending,byKind:{},errors:[]};
 const confirmations=[];
 for(const submission of list.submissions){try{
  const signature=cacheSignature(status,submission,'submission'),cached=await cachedArchive(layout,submission.id,signature,{verifyAll});
  if(cached){result.existing+=cached.manifest.files.length;result.submissions++;result.byKind[cached.manifest.kind]=(result.byKind[cached.manifest.kind]||0)+1;continue;}
  if(layout.catalogue.submissions[submission.id])delete layout.catalogue.submissions[submission.id].syncCache;
  const manifest=await(await request('manifest',{submission:submission.id})).json();if(manifest.id!==submission.id||!Array.isArray(manifest.files)||!manifest.files.length||!manifest.clientId||!manifest.clientName||!['contract','guardian','questionnaire','checkin'].includes(manifest.kind)||!Number.isFinite(manifest.createdAt))throw new Error('The submission manifest is incomplete.');
  let blocked=0,failed=0;const ids=new Set(),verified=[];
  for(const file of manifest.files){if(typeof file?.id!=='string'||ids.has(file.id)){failed++;result.errors.push({submission:submission.id,code:'invalid_file_entry'});continue;}ids.add(file.id);if(!syncEligible(file)){blocked++;report(manifest.kind+': withheld '+file.id+'; validation is required.');continue;}try{
    const plan=await layout.prepare(manifest,file),local=await localFile(plan.directory,file,{filename:plan.filename});if(local.exists){await layout.verify(plan,local.path);result.existing++;verified.push({file,plan});continue;}const bytes=await boundedDownload(await request('file',{submission:submission.id,file:file.id}),file.size),saved=await writeDownload(plan.directory,file,bytes,{quarantine,filename:plan.filename});await layout.verify(plan,saved.path);if(saved.copied)result.copied++;else result.existing++;verified.push({file,plan});
   }catch(error){failed++;result.errors.push({submission:submission.id,file:file.id,message:error.message});report(manifest.kind+': '+file.id+' was not downloaded: '+error.message);}}
  const document=verified.some(({file})=>['document','contract-final'].includes(file.id));if(!document){failed++;result.errors.push({submission:submission.id,code:'pdf_not_downloaded',message:'No verified PDF was downloaded for this submission.'});}
  result.submissions++;result.blocked+=blocked;result.failed+=failed;result.byKind[manifest.kind]=(result.byKind[manifest.kind]||0)+(document?1:0);
  if(!blocked&&!failed){
   for(const {file,plan}of verified)if(!(await localFile(plan.directory,file,{filename:plan.filename})).exists)throw new Error('A file is missing after download.');
   confirmations.push({id:manifest.id,signature,send:async()=>{
    for(const {file,plan}of verified){const local=await localFile(plan.directory,file,{filename:plan.filename});if(!local.exists||local.path!==path.join(plan.directory,plan.filename))throw new Error('A verified archive file changed before confirmation.');}
    await request('complete',{}, {submission:manifest.id,digest:manifest.archiveDigest,files:manifest.files.length,bytes:manifest.files.reduce((sum,file)=>sum+file.size,0)});
    if(manifest.archiveRequestedAt)await request('archive-confirm',{}, {submission:manifest.id,digest:manifest.archiveDigest});
   }});
  }
  report(manifest.kind+': '+verified.length+' file(s) verified'+(blocked?', '+blocked+' withheld':'')+(failed?', '+failed+' failed':'')+'.');
 }catch(error){result.failed++;result.errors.push({submission:submission.id,message:error.message});report((submission.kind||'submission')+': '+error.message);}}
 if(status.plans)await syncPlans({request,layout,result,boundedDownload,quarantine,report,status,verifyAll,confirmations});
 // Full checks also cover historical local-only copies whose cloud originals
 // were removed after an acknowledged questionnaire replacement.
 if(verifyAll){result.archiveVerified=0;for(const entry of Object.values(layout.catalogue.submissions))for(const item of Object.values(entry.files||{})){
  if(!item.verified)continue;
  try{const plan=await layout.prepare(entry.manifest,item.file),local=await localFile(plan.directory,item.file,{filename:plan.filename});if(!local.exists)throw new Error('An archived local file is missing.');await layout.verify(plan,local.path);result.archiveVerified++;}
  catch(error){result.failed++;result.errors.push({submission:entry.manifest.id,file:item.file.id,message:error.message});report('Archived file verification failed: '+error.message);}
 }}
 // Persist paths and verified hashes before any acknowledgement can remove a cloud copy.
 await layout.save();
 for(const confirmation of confirmations){try{await confirmation.send();result.acknowledged++;if(confirmation.signature)layout.catalogue.submissions[confirmation.id].syncCache={signature:confirmation.signature,verifiedAt:Date.now()};}
 catch(error){result.confirmationPending++;result.errors.push({submission:confirmation.id,message:error.message});report('Files verified locally; website confirmation is pending. '+error.message);}}
 await layout.save();return result;
}
