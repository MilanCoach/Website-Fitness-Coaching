import {lstat} from 'node:fs/promises';
import path from 'node:path';
import {safeDirectory,safe,syncEligible} from './mac-sync-files.mjs';
export const verificationInterval=7*86400000;
export async function syncList(request,endpoint,key){
 const rows=[],seen=new Set();let cursor='';
 do{const page=await(await request(endpoint,{limit:200,...(cursor?{cursor}:{})})).json();if(!Array.isArray(page[key]))throw new Error('The website returned an invalid sync list.');rows.push(...page[key]);cursor=page.nextCursor||'';if(cursor&&seen.has(cursor))throw new Error('The website repeated a sync page.');seen.add(cursor);}while(cursor);
 return rows;
}
export function cacheSignature(status,row,kind){
 if(!status.manifestCache||!/^[a-f0-9]{32}$/.test(status.archiveId||''))return null;
 return JSON.stringify([status.archiveId,kind,row.id,kind==='plan'?row.published_at:row.sync_revision,row.archive_requested_at||null,row.archived_at||null]);
}
export async function cachedArchive(layout,id,signature,{verifyAll=false,now=Date.now()}={}){
 const entry=layout.catalogue.submissions[id],cache=entry?.syncCache;
 if(verifyAll||!signature||cache?.signature!==signature||!Number.isFinite(cache.verifiedAt)||now-cache.verifiedAt>=verificationInterval)return null;
 const manifest=entry.manifest;
 if(!manifest?.files?.length||manifest.files.some(file=>!syncEligible(file)))return null;
 try{
  const directory=await safeDirectory(layout.root,path.join(layout.root,entry.directory));
  for(const file of manifest.files){const item=entry.files[file.id+':'+file.sha256];if(!item?.verified||item.filename!==path.basename(item.filename)||item.filename!==safe(item.filename))return null;
   const stat=await lstat(path.join(directory,item.filename));if(stat.isSymbolicLink()||!stat.isFile()||stat.size!==file.size||stat.mtimeMs!==item.mtimeMs)return null;
  }
 }catch{return null;}
 return entry;
}
