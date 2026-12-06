import {PDFDocument,PDFDict,PDFName,PDFArray,PDFStream} from 'pdf-lib';
import {FILE_TYPES,MAX_FILE_BYTES} from '../assets/onboarding/schema.js';
import {fail,hashBytes} from './onboarding-core.js';
const forbiddenKeys=new Set(['JavaScript','JS','OpenAction','AA','Launch','EmbeddedFiles','EmbeddedFile','RichMedia','XFA','GoToR','SubmitForm','ImportData']);
export async function inspectUpload(env,name,bytes,fetcher=globalThis.fetch){
 const extension=name.split('.').at(-1).toLowerCase(),mime=FILE_TYPES[extension];if(!mime)fail('file_type_not_supported',415);
 if(!bytes.length||bytes.length>MAX_FILE_BYTES)fail('file_too_large',413);
 const magic=new TextDecoder('latin1').decode(bytes.slice(0,20));
 const matches=extension==='pdf'?magic.startsWith('%PDF-'):['jpg','jpeg'].includes(extension)?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:extension==='png'?bytes[0]===137&&magic.slice(1,4)==='PNG':extension==='webp'?magic.startsWith('RIFF')&&magic.slice(8,12)==='WEBP':['heic','heif'].includes(extension)?magic.slice(4,8)==='ftyp'&&/hei[cf]|mif1|msf1|hevx|heix/.test(magic):false;
 if(!matches)fail('file_content_mismatch',415);
 if(extension==='pdf'){
  let document;try{document=await PDFDocument.load(bytes,{ignoreEncryption:false,updateMetadata:false,throwOnInvalidObject:true});}catch{fail('unsafe_pdf',415);}
  if(document.isEncrypted||document.getPageCount()>100||document.context.enumerateIndirectObjects().length>10000)fail('unsafe_pdf',415);
  const seen=new Set();let visits=0;
  const inspect=object=>{
   if(!object||seen.has(object))return;seen.add(object);if(++visits>50000)fail('unsafe_pdf',415);
   if(object instanceof PDFStream)return inspect(object.dict);
   if(object instanceof PDFArray){for(const value of object.asArray())inspect(value);return;}
   if(!(object instanceof PDFDict))return;
   for(const [key,value]of object.entries()){if(forbiddenKeys.has(key.decodeText())||value instanceof PDFName&&forbiddenKeys.has(value.decodeText()))fail('unsafe_pdf',415);inspect(value);}
  };
  for(const [,object]of document.context.enumerateIndirectObjects())inspect(object);
 }
 const checksum=await hashBytes(bytes);let scanState='type_checked',scanner=null;
 if(env.UPLOAD_SCAN_URL){
  let url;try{url=new URL(env.UPLOAD_SCAN_URL);}catch{fail('scanner_setup_required',503);}
  if(url.protocol!=='https:'||!env.UPLOAD_SCAN_TOKEN)fail('scanner_setup_required',503);
  let response,result;try{response=await fetcher(url.href,{method:'POST',headers:{Authorization:'Bearer '+env.UPLOAD_SCAN_TOKEN,'Content-Type':'application/octet-stream','X-Content-SHA256':checksum,'X-File-Type':mime},body:bytes,signal:AbortSignal.timeout(25000),redirect:'error'});result=await response.json();}catch{fail('scanner_unavailable',503);}
  if(!response.ok||result.sha256!==checksum||typeof result.clean!=='boolean')fail('scanner_unavailable',503);
  if(!result.clean)fail('unsafe_attachment',415);scanState='clean';scanner=String(result.engine||'Configured scanner').slice(0,100);
 }else if(env.UPLOAD_SCAN_REQUIRED==='true')fail('scanner_setup_required',503);
 return {mime,checksum,scanState,scanner};
}
export function attachmentDownloadAllowed(env,file){
 if(!file.id?.startsWith('attachment-'))return true;
 const ext=file.name.split('.').at(-1).toLowerCase();if(!FILE_TYPES[ext])return false;
 return !(env.UPLOAD_SCAN_REQUIRED==='true'||env.UPLOAD_SCAN_URL)||file.scanState==='clean';
}
export async function secureAttachment(env,file,object,fetcher=globalThis.fetch){
 if(!file.id?.startsWith('attachment-'))return {object,changed:false};
 const extension=file.name.split('.').at(-1).toLowerCase();if(!FILE_TYPES[extension])fail('file_type_not_supported',415);
 if(file.scanState&&attachmentDownloadAllowed(env,file))return {object,changed:false};
 const bytes=new Uint8Array(await new Response(object.body).arrayBuffer()),checked=await inspectUpload(env,file.name,bytes,fetcher);
 if(file.sha256&&file.sha256!==checked.checksum)fail('attachment_integrity_failed',409);
 file.scanState=checked.scanState;file.scanner=checked.scanner;file.sha256=checked.checksum;
 return {object:{body:new Response(bytes).body},changed:true};
}
