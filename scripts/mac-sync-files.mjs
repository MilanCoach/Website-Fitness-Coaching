import {readFile,mkdir,lstat,realpath,open,link,unlink} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const safe=value=>String(value||'').normalize('NFC').replace(/[\\/<>:"|?*\x00-\x1f]/g,'_').replace(/^\.+/,'').slice(0,120)||'Client';
export function syncEligible(file){
 if(!file||file.syncEligible===false||typeof file.id!=='string'||typeof file.name!=='string'||!/^[a-f0-9]{64}$/.test(file.sha256||'')||!Number.isSafeInteger(file.size)||file.size<=0)return false;
 if(file.id.startsWith('attachment-')){
  const legacy=file.sanitizerVersion==='client-files-1',scanned=file.sanitizerVersion==='shared-nutrition-v1'&&file.scanState==='clean',basic=file.sanitizerVersion==='app-files-1'&&file.scanState==='validated',types={'image/jpeg':/\.(?:jpe?g|png|webp|heic)$/i,'text/plain':/\.txt$/i,...(legacy||scanned?{'text/csv':/\.csv$/i}:{}),...(scanned||basic?{'application/pdf':/\.pdf$/i,'application/vnd.openxmlformats-officedocument.wordprocessingml.document':/\.docx$/i,'audio/wav':/\.wav$/i}:{})};
  return file.sanitized===true&&(legacy||scanned||basic)&&types[file.mime]?.test(file.originalName||file.name)===true&&file.size<=10*1024*1024;
 }
 if(file.id==='spreadsheet')return file.generatedBy==='coaching-planner-v1'&&file.mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'&&/\.xlsx$/i.test(file.name)&&file.size<=10*1024*1024;
 if(file.id==='record')return /\.json$/i.test(file.name)&&file.size<=80*1024*1024;
 return ['document','contract-final','mandate-unsigned'].includes(file.id)&&/\.pdf$/i.test(file.name)&&(!file.mime||file.mime==='application/pdf')&&file.size<=80*1024*1024;
}
export async function safeDirectory(root,directory){
 const chosen=path.resolve(root),target=path.resolve(directory),canonical=await realpath(chosen),outside=value=>value==='..'||value.startsWith('..'+path.sep)||path.isAbsolute(value);let relative=path.relative(chosen,target);if(outside(relative))relative=path.relative(canonical,target);if(outside(relative))throw new Error('A sync folder is outside the chosen destination.');
 let current=canonical;for(const segment of relative.split(path.sep).filter(Boolean)){current=path.join(current,segment);await mkdir(current,{mode:0o700}).catch(error=>{if(error.code!=='EEXIST')throw error;});const stat=await lstat(current);if(stat.isSymbolicLink()||!stat.isDirectory())throw new Error('Sync folders must be real directories, without symbolic links.');}return current;
}
export async function localFile(directory,file,{filename}={}){
 if(filename){if(filename!==path.basename(filename)||filename!==safe(filename)||filename==='.'||filename==='..')throw new Error('A sync filename is unsafe.');const parsed=path.parse(filename);for(let index=1;index<=10000;index++){const candidate=path.join(directory,index===1?filename:parsed.name+' ('+index+')'+parsed.ext);try{const stat=await lstat(candidate);if(stat.isSymbolicLink()||!stat.isFile())throw new Error('A sync file path is unsafe.');if(file.sha256&&stat.size===file.size&&digest(await readFile(candidate))===file.sha256)return {path:candidate,exists:true};}catch(error){if(error.code==='ENOENT')return {path:candidate,exists:false};throw error;}}throw new Error('Too many files have the same name.');}
 const legacyName=safe(file.id)+'--'+safe(file.name),normal=path.join(directory,legacyName);
 for(const candidate of [normal,path.join(directory,safe(file.id)+'--'+file.sha256?.slice(0,12)+'--'+safe(file.name))]){
  try{const stat=await lstat(candidate);if(stat.isSymbolicLink()||!stat.isFile())throw new Error('A sync file path is unsafe.');if(file.sha256&&digest(await readFile(candidate))===file.sha256)return {path:candidate,exists:true};}catch(error){if(error.code==='ENOENT')return {path:candidate,exists:false};throw error;}
 }
 throw new Error('An existing local file has different contents. No file was overwritten.');
}
export async function writeDownload(directory,file,bytes,{quarantine=()=>{},filename}={}){
 if(!syncEligible(file))throw new Error('An unvalidated attachment cannot be downloaded.');if(!file.sha256||bytes.length!==file.size||digest(bytes)!==file.sha256)throw new Error('A downloaded file failed its integrity check.');if(['document','contract-final','mandate-unsigned'].includes(file.id)&&new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw new Error('The document is not a valid PDF download.');if(file.id==='record'){try{JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new Error('The acceptance record is not valid JSON.');}}
 if(file.id==='spreadsheet'&&(bytes[0]!==0x50||bytes[1]!==0x4b||bytes[2]!==3||bytes[3]!==4))throw new Error('The generated spreadsheet is not a valid Excel file.');
 const target=await localFile(directory,file,{filename});if(target.exists)return {path:target.path,copied:false};const temporary=path.join(directory,'.download-'+randomUUID()+'.part');let handle;
 try{handle=await open(temporary,'wx',0o600);await handle.writeFile(bytes);await handle.sync();await handle.close();handle=null;if(file.id.startsWith('attachment-'))await quarantine(temporary);try{await link(temporary,target.path);}catch(error){if(error.code!=='EEXIST')throw error;const current=await localFile(directory,file,{filename});if(!current.exists)throw new Error('A local filename changed during download.');return {path:current.path,copied:false};}return {path:target.path,copied:true};}finally{await handle?.close();await unlink(temporary).catch(()=>{});}
}
