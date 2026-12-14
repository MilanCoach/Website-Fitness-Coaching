import {hashBytes,fail} from '../onboarding-core.js';
import {inspectImageStructure,MAX_IMAGE_PIXELS,MAX_IMAGE_DIMENSION} from './image-structure.js';
import {decodeImage,encodeImage} from './codecs.js';
import {validPlainText,parseCSV,csvText} from './text.js';
export const UPLOAD_TYPES={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',heic:'image/heic',webp:'image/webp',txt:'text/plain',csv:'text/csv'};
export const UPLOAD_MAX_BYTES=10*1024*1024,UPLOAD_MAX_TOTAL=50*1024*1024,UPLOAD_MAX_FILES=10,SANITIZER_VERSION='client-files-1';
export function uploadFilename(value){
 if(typeof value!=='string'||!value.trim()||value.length>240||/[\\/\x00-\x1f\x7f]/.test(value)||/^\./.test(value)||/[<>:"|?*]/.test(value))fail('invalid_filename',400);
 const name=value.normalize('NFC').trim(),extension=name.split('.').at(-1).toLowerCase();if(!UPLOAD_TYPES[extension])fail('file_type_not_supported',415);
 return {originalName:name,extension,mime:UPLOAD_TYPES[extension]};
}
export async function sanitizeUpload(name,declaredMime,input){
 const file=uploadFilename(name),mime=String(declaredMime||'').split(';')[0].trim().toLowerCase(),allowed=[file.mime,...(file.extension==='csv'?['application/csv','application/vnd.ms-excel']:[])];if(!allowed.includes(mime))fail('file_mime_mismatch',415);
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input);if(!bytes.length||bytes.length>UPLOAD_MAX_BYTES)fail('file_too_large',413);let output,extension=file.extension,width,height;
 if(extension==='heic')fail('heic_conversion_required',415);
 if(extension==='txt'||extension==='csv'){
  let text;try{text=validPlainText(bytes);if(extension==='csv')text=csvText(parseCSV(text));}catch(error){fail(error.message==='invalid_csv'?'invalid_csv':'invalid_text_file',415);}
  output=new TextEncoder().encode(text);
 }else{
  let structure,image;try{structure=inspectImageStructure(bytes,['jpg','jpeg'].includes(extension)?'jpeg':extension);}catch(error){fail(error.code||'malformed_image',415);}
  try{image=await decodeImage(structure.format,bytes);}catch(error){if(error.message==='Image codecs unavailable')fail('image_processing_unavailable',503);fail('malformed_image',415);}
  width=image.width;height=image.height;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>MAX_IMAGE_DIMENSION||height>MAX_IMAGE_DIMENSION||width*height>MAX_IMAGE_PIXELS||width*height!==structure.width*structure.height||image.data?.byteLength!==width*height*4)fail('image_dimensions_exceeded',415);
  try{output=await encodeImage(image);}catch{fail('image_processing_failed',503);}extension='jpg';
  try{inspectImageStructure(output,'jpeg');}catch{fail('image_processing_failed',503);}
 }
 if(output.length>UPLOAD_MAX_BYTES)fail('file_too_large',413);
 const base=file.originalName.slice(0,file.originalName.lastIndexOf('.')).replace(/[\p{C}]/gu,'').trim().slice(0,100)||'Attachment',id=crypto.randomUUID(),safeName=base+'--'+id.slice(0,12)+'.'+extension;
 return {bytes:output,name:safeName,originalName:file.originalName,mime:UPLOAD_TYPES[extension],size:output.length,sha256:await hashBytes(output),sanitized:true,sanitizerVersion:SANITIZER_VERSION,scanState:'sanitized',width:width||null,height:height||null};
}
export const validatedAttachment=file=>file.sanitized===true&&(file.sanitizerVersion===SANITIZER_VERSION&&['image/jpeg','text/plain','text/csv'].includes(file.mime)||file.sanitizerVersion==='shared-nutrition-v1'&&file.scanState==='clean'&&['image/jpeg','text/plain','text/csv','application/pdf','audio/wav'].includes(file.mime)||file.sanitizerVersion==='app-files-1'&&file.scanState==='validated'&&['image/jpeg','text/plain','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','audio/wav'].includes(file.mime))&&Number.isInteger(file.size)&&file.size>0&&file.size<=UPLOAD_MAX_BYTES&&/^[a-f0-9]{64}$/.test(file.sha256||'');
