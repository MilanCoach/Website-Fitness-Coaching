import { readFile,writeFile,mkdir,rename,chmod,open,readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import {safe,digest,syncEligible,safeDirectory,localFile,writeDownload} from './mac-sync-files.mjs';
const settingsPath=process.argv[2]||path.join(os.homedir(),'Library/Application Support/MilanCoaching/sync.json');
const config=JSON.parse(await readFile(settingsPath,'utf8'));
const origin=new URL(config.origin);if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.username||origin.password)throw new Error('The website origin must be HTTPS, without a path or credentials.');
let root=path.resolve(config.destination);if(root===path.parse(root).root)throw new Error('Choose a client folder, not the root of your disk.');
await mkdir(root,{recursive:true,mode:0o700});root=await (await import('node:fs/promises')).realpath(root);
const credential=execFileSync('/usr/bin/security',['find-generic-password','-a',os.userInfo().username,'-s','com.milangrubor.coaching-sync','-w'],{encoding:'utf8'}).trim();
if(credential.length<24)throw new Error('The sync credential is missing from Keychain.');

const lockPath=path.join(path.dirname(settingsPath),'sync.lock');let lock;
try{lock=await open(lockPath,'wx',0o600);await lock.writeFile(String(process.pid));}catch(error){
 if(error.code!=='EEXIST')throw error;
 const pid=Number(await readFile(lockPath,'utf8').catch(()=>0));if(Number.isInteger(pid)&&pid>0){try{process.kill(pid,0);process.exit(0);}catch{}}
 const {unlink}=await import('node:fs/promises');await unlink(lockPath);lock=await open(lockPath,'wx',0o600);
}
async function request(endpoint,params={},body){
 const url=new URL('/api/onboarding/sync/'+endpoint,origin);for(const [k,v]of Object.entries(params))url.searchParams.set(k,v);
 const result=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!result.ok)throw new Error('Sync request failed with HTTP '+result.status);return result;
}
try{
 const list=await (await request('list')).json();let copied=0;
 for(const submission of list.submissions){
  const manifest=await (await request('manifest',{submission:submission.id})).json();
  const suffix='--'+safe(manifest.clientId).slice(0,8),existing=(await readdir(root,{withFileTypes:true})).find(item=>item.isDirectory()&&item.name.endsWith(suffix));
  const client=path.join(root,existing?.name||safe(manifest.clientName)+suffix),folder=safe(manifest.kind)+'-'+new Date(manifest.createdAt).toISOString().slice(0,10)+'--'+safe(manifest.id).slice(0,8);
  const directory=path.join(client,manifest.archiveRequestedAt||!manifest.current?'Outdated':'Actual',folder);
  await safeDirectory(root,path.dirname(directory));
  if(manifest.archiveRequestedAt){try{await rename(path.join(client,'Actual',folder),directory);}catch(error){if(!['ENOENT','EEXIST','ENOTEMPTY'].includes(error.code))throw error;}}
  await safeDirectory(root,directory);
  let blocked=0;
  for(const file of manifest.files){
   if(!syncEligible(file)){blocked++;continue;}
   if((await localFile(directory,file)).exists)continue;
   const bytes=new Uint8Array(await (await request('file',{submission:submission.id,file:file.id})).arrayBuffer());
   const saved=await writeDownload(directory,file,bytes,{quarantine:temporary=>execFileSync('/usr/bin/xattr',['-w','com.apple.quarantine','0081;'+Math.floor(Date.now()/1000).toString(16)+';MilanCoaching;',temporary],{stdio:'ignore'})});if(saved.copied)copied++;
  }
  if(blocked)console.error(blocked+' attachment(s) withheld because secure processing is required.');
  await writeFile(path.join(directory,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});
  if(manifest.archiveRequestedAt&&!blocked){
   for(const file of manifest.files)if(!(await localFile(directory,file)).exists)throw new Error('Archive verification failed. The cloud copy has been kept.');
   await request('archive-confirm',{}, {submission:manifest.id,digest:manifest.archiveDigest});
  }
 }
 console.log(new Date().toISOString()+': sync complete; '+copied+' new or changed files.');
}finally{await lock.close();const {unlink}=await import('node:fs/promises');await unlink(lockPath).catch(()=>{});}
