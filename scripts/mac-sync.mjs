import { readFile,writeFile,mkdir,rename,chmod,open,readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const settingsPath=process.argv[2]||path.join(os.homedir(),'Library/Application Support/MilanCoaching/sync.json');
const config=JSON.parse(await readFile(settingsPath,'utf8'));
const origin=new URL(config.origin);if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.username||origin.password)throw new Error('The website origin must be HTTPS, without a path or credentials.');
const root=path.resolve(config.destination);if(root===path.parse(root).root)throw new Error('Choose a client folder, not the root of your disk.');
await mkdir(root,{recursive:true,mode:0o700});
const credential=execFileSync('/usr/bin/security',['find-generic-password','-a',os.userInfo().username,'-s','com.milangrubor.coaching-sync','-w'],{encoding:'utf8'}).trim();
if(credential.length<24)throw new Error('The sync credential is missing from Keychain.');

const lockPath=path.join(path.dirname(settingsPath),'sync.lock');let lock;
try{lock=await open(lockPath,'wx',0o600);await lock.writeFile(String(process.pid));}catch(error){
 if(error.code!=='EEXIST')throw error;
 const pid=Number(await readFile(lockPath,'utf8').catch(()=>0));if(Number.isInteger(pid)&&pid>0){try{process.kill(pid,0);process.exit(0);}catch{}}
 const {unlink}=await import('node:fs/promises');await unlink(lockPath);lock=await open(lockPath,'wx',0o600);
}
const safe=value=>String(value||'').normalize('NFC').replace(/[\\/<>:"|?*\x00-\x1f]/g,'_').replace(/^\.+/,'').slice(0,120)||'Client';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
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
  await mkdir(path.dirname(directory),{recursive:true,mode:0o700});
  if(manifest.archiveRequestedAt){try{await rename(path.join(client,'Actual',folder),directory);}catch(error){if(!['ENOENT','EEXIST','ENOTEMPTY'].includes(error.code))throw error;}}
  await mkdir(directory,{recursive:true,mode:0o700});
  for(const file of manifest.files){
   const target=path.join(directory,safe(file.id)+'--'+safe(file.name));
   if(file.sha256&&(!file.id.startsWith('attachment-')||file.scanState==='clean'||file.scanState==='type_checked'&&!manifest.scanRequired)){try{if(digest(await readFile(target))===file.sha256)continue;}catch{}}
   const bytes=new Uint8Array(await (await request('file',{submission:submission.id,file:file.id})).arrayBuffer());
   if(file.sha256&&digest(bytes)!==file.sha256)throw new Error('A downloaded file failed its integrity check.');
   try{if(digest(await readFile(target))===digest(bytes))continue;}catch{}
   const temporary=target+'.part';await writeFile(temporary,bytes,{mode:0o600});await chmod(temporary,0o600);await rename(temporary,target);if(file.id.startsWith('attachment-'))execFileSync('/usr/bin/xattr',['-w','com.apple.quarantine','0081;'+Math.floor(Date.now()/1000).toString(16)+';MilanCoaching;',target],{stdio:'ignore'});copied++;
  }
  await writeFile(path.join(directory,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});
  if(manifest.archiveRequestedAt){
   for(const file of manifest.files)if(!file.sha256||digest(await readFile(path.join(directory,safe(file.id)+'--'+safe(file.name))))!==file.sha256)throw new Error('Archive verification failed. The cloud copy has been kept.');
   await request('archive-confirm',{}, {submission:manifest.id,digest:manifest.archiveDigest});
  }
 }
 console.log(new Date().toISOString()+': sync complete; '+copied+' new or changed files.');
}finally{await lock.close();const {unlink}=await import('node:fs/promises');await unlink(lockPath).catch(()=>{});}
