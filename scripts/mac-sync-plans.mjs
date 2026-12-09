import {syncEligible,localFile,writeDownload} from './mac-sync-files.mjs';
import {syncList,cacheSignature,cachedArchive} from './mac-sync-cache.mjs';
export async function syncPlans({request,layout,result,boundedDownload,quarantine,report,status={},verifyAll=false,confirmations=[]}){
 const plans=await syncList(request,'plan-list','plans');
 for(const row of plans){try{
  const signature=cacheSignature(status,row,'plan'),cached=await cachedArchive(layout,row.id,signature,{verifyAll});
  if(cached){result.existing+=cached.manifest.files.length;result.submissions++;result.byKind[cached.manifest.kind]=(result.byKind[cached.manifest.kind]||0)+1;continue;}
  if(layout.catalogue.submissions[row.id])delete layout.catalogue.submissions[row.id].syncCache;
  const manifest=await(await request('plan-manifest',{version:row.id})).json();if(manifest.id!==row.id||!manifest.clientId||!manifest.clientName||!['nutrition-plan','training-plan'].includes(manifest.kind)||!Number.isFinite(manifest.createdAt)||!Array.isArray(manifest.files)||manifest.files.length!==3)throw new Error('The plan archive manifest is invalid.');
  const required=new Set(['document','spreadsheet','record']);let files=0,bytes=0;
  for(const file of manifest.files){if(!required.delete(file.id)||!syncEligible(file)||file.generatedBy!=='coaching-planner-v1')throw new Error('A generated plan file failed validation.');const plan=await layout.prepare(manifest,file),local=await localFile(plan.directory,file,{filename:plan.filename});if(local.exists){await layout.verify(plan,local.path);result.existing++;}else{const content=await boundedDownload(await request('plan-file',{version:row.id,file:file.id}),file.size),saved=await writeDownload(plan.directory,file,content,{quarantine,filename:plan.filename});await layout.verify(plan,saved.path);saved.copied?result.copied++:result.existing++;}files++;bytes+=file.size;}
  if(required.size)throw new Error('The plan PDF, Excel or source record is missing.');
  result.submissions++;result.byKind[manifest.kind]=(result.byKind[manifest.kind]||0)+1;
  confirmations.push({id:row.id,signature,send:()=>request('plan-complete',{}, {version:row.id,digest:manifest.archiveDigest,files,bytes})});
  report(manifest.kind+': PDF, Excel and source record verified.');
 }catch(error){result.failed++;result.errors.push({version:row.id,message:error.message});report('Plan archive: '+error.message);}}
}
