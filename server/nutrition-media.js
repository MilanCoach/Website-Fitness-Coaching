import {PDFDocument,PDFDict,PDFName} from 'pdf-lib';
import {fail,hashBytes,clean} from './onboarding-core.js';
import {sanitizeUpload,UPLOAD_MAX_BYTES} from './uploads/sanitize.js';
export const NUTRITION_MAX_BYTES=UPLOAD_MAX_BYTES,NUTRITION_MAX_TOTAL=50*1024*1024;
const text=new TextDecoder('latin1');
export async function safeNutritionPDF(bytes){
 if(!text.decode(bytes.subarray(0,8)).startsWith('%PDF-'))fail('file_mime_mismatch',415);
 let pdf;try{pdf=await PDFDocument.load(bytes,{ignoreEncryption:false,updateMetadata:false,throwOnInvalidObject:true});}catch{fail('unsafe_pdf',415);}
 if(pdf.isEncrypted||pdf.getPageCount()<1||pdf.getPageCount()>100||pdf.context.enumerateIndirectObjects().length>10000)fail('unsafe_pdf',415);
 const forbidden=new Set(['JS','JavaScript','OpenAction','AA','EmbeddedFiles','EmbeddedFile','Launch','XFA','RichMedia','AcroForm','SubmitForm','GoToR','URI','Annots','AF','Collection']);
 const seen=new Set();function visit(obj,depth=0){if(!obj||seen.has(obj))return;seen.add(obj);if(depth>60)fail('unsafe_pdf',415);if(obj instanceof PDFDict)for(const [key,value]of obj.entries()){const name=key.decodeText(),resolved=pdf.context.lookup(value);if(name==='Annots'&&resolved?.asArray?.().length===0)continue;if(forbidden.has(name))fail('unsafe_pdf',415);visit(resolved,depth+1);}else if(obj?.asArray)for(const value of obj.asArray())visit(pdf.context.lookup(value),depth+1);}
 for(const [,object]of pdf.context.enumerateIndirectObjects())visit(object);
 for(const page of pdf.getPages()){const {width,height}=page.getSize();if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width>14400||height>14400)fail('unsafe_pdf',415);}
 const output=await PDFDocument.create();for(const page of await output.copyPages(pdf,pdf.getPageIndices()))output.addPage(page);output.setProducer('MG Coaching validated document');return {bytes:await output.save({useObjectStreams:false}),mime:'application/pdf',pages:pdf.getPageCount()};
}
export async function scanNutritionBytes(env,bytes,mime,name,{fetch=globalThis.fetch}={}){
 const sha256=await hashBytes(bytes),headers={'Content-Type':'application/octet-stream','X-Content-SHA256':sha256,'X-Content-Type':mime,'X-File-Name':encodeURIComponent(name)};
 let response;
 try{if(env.NUTRITION_SCANNER?.fetch)response=await env.NUTRITION_SCANNER.fetch('https://nutrition-scanner.internal/scan',{method:'POST',headers,body:bytes,signal:AbortSignal.timeout(60000)});
  else{const url=new URL(env.NUTRITION_SCAN_URL||'');if(url.protocol!=='https:'||url.username||url.password||!env.NUTRITION_SCAN_TOKEN)fail('scanner_unavailable',503);headers.Authorization='Bearer '+env.NUTRITION_SCAN_TOKEN;response=await fetch(url.href,{method:'POST',headers,body:bytes,redirect:'error',signal:AbortSignal.timeout(60000)});}}
 catch{fail('scanner_unavailable',503);}
 let result;try{result=await response.json();}catch{fail('scanner_unavailable',503);}if(!response.ok||result.sha256!==sha256)fail('scanner_unavailable',503);if(result.clean!==true)fail('unsafe_attachment',415);return sha256;
}
export async function validateNutritionMedia(input,{sanitize=sanitizeUpload}={}){
 const name=String(input.name||'').normalize('NFC');if(!name||name.length>240||/[\\/\x00-\x1f\x7f<>:"|?*]/.test(name)||name.startsWith('.'))fail('invalid_filename');
 const mime=String(input.mime||'').split(';')[0].toLowerCase(),extension=name.split('.').at(-1).toLowerCase(),bytes=input.bytes;if(!bytes.length||bytes.length>NUTRITION_MAX_BYTES)fail('file_too_large',413);
 if(input.kind==='voice'){
  if(mime==='audio/wav'&&extension==='wav'){const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(bytes.length<44||text.decode(bytes.subarray(0,4))!=='RIFF'||text.decode(bytes.subarray(8,12))!=='WAVE'||text.decode(bytes.subarray(12,16))!=='fmt '||view.getUint32(4,true)!==bytes.length-8||view.getUint32(16,true)!==16||view.getUint16(20,true)!==1||view.getUint16(22,true)!==1||view.getUint32(24,true)!==16000||view.getUint32(28,true)!==32000||view.getUint16(32,true)!==2||(bytes.length-44)%2!==0||view.getUint16(34,true)!==16||text.decode(bytes.subarray(36,40))!=='data'||view.getUint32(40,true)!==bytes.length-44)fail('invalid_audio',415);const duration=(bytes.length-44)/32000;if(duration<=0||duration>301)fail('invalid_audio',415);const wave=[],count=(bytes.length-44)/2,step=Math.max(1,Math.ceil(count/1000));for(let start=0;start<count;start+=step){let sum=0,end=Math.min(count,start+step);for(let n=start;n<end;n++){const sample=view.getInt16(44+n*2,true)/32768;sum+=sample*sample;}wave.push(Math.min(1,Math.sqrt(sum/(end-start))*4));}return {bytes,mime,name,originalName:name,duration,wave};}
  fail('invalid_audio',415);
 }
 if(extension==='pdf'){if(mime!=='application/pdf')fail('file_mime_mismatch',415);return {...await safeNutritionPDF(bytes),name,originalName:name};}
 return sanitize(name,mime,bytes);
}
export function mediaHeaders(entry,{download=false}={}){const name=entry.original_name||entry.name;return {'Content-Type':entry.mime,'Content-Disposition':(download?'attachment':'inline')+'; filename="'+name.replace(/[^\x20-\x7e]|["\\/]/g,'_')+'"; filename*=UTF-8\'\''+encodeURIComponent(name),'Content-Length':String(entry.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'};}
