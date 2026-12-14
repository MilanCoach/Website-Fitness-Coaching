import {unzipSync,zipSync} from 'fflate';
import {fail} from '../onboarding-core.js';
import {APP_UPLOAD_MAX_BYTES,DOCX_MIME} from '../../assets/planner/nutrition/upload-policy.js';

// DOCX is a ZIP package. Check its contents and rebuild it so renamed programs,
// arbitrary ZIPs, macros, embedded objects and trailing data are not accepted.
export function validateDocx(bytes){
 if(bytes[0]!==0x50||bytes[1]!==0x4b||bytes[2]!==3||bytes[3]!==4)fail('file_mime_mismatch',415);
 const seen=new Set();let expanded=0,files;
 try{
  files=unzipSync(bytes,{filter:entry=>{
   const name=entry.name,parts=name.split('/');expanded+=entry.originalSize;
   if(seen.has(name)||seen.size>=1000||!name||name.length>240||/[\\\x00-\x1f\x7f]/.test(name)||name.startsWith('/')||parts.some(part=>part==='.'||part==='..'||part==='__proto__')||expanded>50*1024*1024||entry.originalSize>10*1024*1024||![0,8].includes(entry.compression))throw new Error('Invalid DOCX package');
   seen.add(name);
   if(name.endsWith('/'))return false;
   if(!/\.(?:xml|rels|jpe?g|png|gif|webp|bmp|tiff?|emf|wmf|odttf|ttf|woff2?)$/i.test(name)||/(?:^|\/)(?:activex|embeddings|vbaproject)(?:[/.]|$)/i.test(name))throw new Error('Embedded content is unsupported');
   return true;
  }});
  const decoder=new TextDecoder('utf-8',{fatal:true}),types=decoder.decode(files['[Content_Types].xml']),document=decoder.decode(files['word/document.xml']);
  if(!files['_rels/.rels']||!types.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml')||!/<(?:[\w.-]+:)?document(?:\s|>)/.test(document)||!/(?:schemas\.openxmlformats\.org\/wordprocessingml\/2006\/main|purl\.oclc\.org\/ooxml\/wordprocessingml\/main)/.test(document))throw new Error('Not a Word document');
  for(const [name,data]of Object.entries(files))if(/\.(?:xml|rels)$/i.test(name)){
   const xml=decoder.decode(data);
   if(/<!DOCTYPE|<!ENTITY|macroEnabled|vbaProject|activeX|\/relationships\/(?:oleObject|package)/i.test(xml))throw new Error('Active document content is unsupported');
  }
 }catch{fail('invalid_docx',415);}
 const output=zipSync(files,{level:1});if(output.length>APP_UPLOAD_MAX_BYTES)fail('file_too_large',413);
 return {bytes:output,mime:DOCX_MIME};
}
