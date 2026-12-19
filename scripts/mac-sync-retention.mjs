import {lstat,realpath,readFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {openArchive} from './mac-sync-layout.mjs';
import {localFile} from './mac-sync-files.mjs';

export async function purgeArchivedCopies(root,job){
 if(!job||!['media','health'].includes(job.scope)||typeof job.clientId!=='string'||!Number.isFinite(job.cutoffAt))throw new Error('Invalid retention instruction');
 root=await realpath(root);const layout=await openArchive(root);let deleted=0;
 for(const [id,entry]of Object.entries(layout.catalogue.submissions)){
  if(entry.manifest.clientId!==job.clientId||entry.manifest.createdAt>job.cutoffAt||['contract','guardian'].includes(entry.manifest.kind))continue;
  const directory=path.resolve(root,entry.directory),relative=path.relative(root,directory);
  if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw new Error('A retained archive path leaves the configured folder');
  let current=root;for(const part of relative.split(path.sep).filter(Boolean)){current=path.join(current,part);const st=await lstat(current).catch(error=>{if(error.code==='ENOENT')return null;throw error;});if(st&&(st.isSymbolicLink()||!st.isDirectory()))throw new Error('A retained archive directory changed');}
  for(const [key,item]of Object.entries(entry.files)){
   if(job.scope==='media'&&!item.file.id.startsWith('attachment-'))continue;
   if(item.filename!==path.basename(item.filename))throw new Error('Invalid retained archive filename');
   const local=await localFile(directory,item.file,{filename:item.filename});
   if(local.exists){await unlink(local.path);deleted++;}
   delete entry.files[key];entry.manifest.files=entry.manifest.files.filter(f=>f.id!==item.file.id||f.sha256!==item.file.sha256);
  }
  delete entry.syncCache;if(!Object.keys(entry.files).length)delete layout.catalogue.submissions[id];
 }
 await layout.save();return deleted;
}
export async function syncRetention({request,destination,archiveSources=[],report=()=>{}}){
 const response=await request('retention-jobs'),{jobs}=await response.json();let completed=0,deletedFiles=0;
 for(const job of jobs||[]){let deleted=0;for(const root of [...new Set([destination,...archiveSources])]){
  try{await lstat(root);deleted+=await purgeArchivedCopies(root,job);}catch(error){if(error.code!=='ENOENT')throw error;}
 }
  await request('retention-complete',{}, {id:job.id,passed:true,deletedFiles:deleted});completed++;deletedFiles+=deleted;report('Retention: removed '+deleted+' registered local '+job.scope+' file(s).');
 }
 return {completed,deletedFiles};
}
