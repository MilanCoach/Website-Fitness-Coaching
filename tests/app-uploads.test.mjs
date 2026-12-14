import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {zipSync,unzipSync} from 'fflate';
import {PDFDocument} from 'pdf-lib';
import {APP_FILE_ACCEPT,APP_FILE_TYPES,APP_UPLOAD_MAX_BYTES,DOCX_MIME} from '../assets/planner/nutrition/upload-policy.js';
import {validateNutritionMedia,mediaHeaders} from '../server/nutrition-media.js';
import {validatedAttachment} from '../server/uploads/sanitize.js';
import {syncEligible} from '../scripts/mac-sync-files.mjs';
import {initialiseNodeImageCodecs} from '../scripts/node-image-codecs.mjs';
import {docxBytes,docxParts} from './fixtures/docx.mjs';
await initialiseNodeImageCodecs();
const encode=text=>new TextEncoder().encode(text),validate=(name,mime,bytes,kind='file')=>validateNutritionMedia({name,mime,bytes,kind});

test('the app accepts only its image formats, DOCX, PDF and TXT',async()=>{
 assert.deepEqual(Object.keys(APP_FILE_TYPES),['jpg','jpeg','png','webp','heic','pdf','docx','txt']);
 assert.equal(APP_FILE_ACCEPT,'.jpg,.jpeg,.png,.webp,.heic,.pdf,.docx,.txt');
 for(const name of ['setup.exe','photo.svg','page.html','run.js','run.bat','script.sh','package.zip','sheet.csv','old.doc','macro.docm','notes.txt.exe','fake.toString','voice.wav'])await assert.rejects(validate(name,'application/octet-stream',encode('A file')),{code:'file_type_not_supported'});
 for(const name of ['../notes.txt','.hidden.txt','a\\notes.txt','a\u0000.txt'])await assert.rejects(validate(name,'text/plain',encode('Notes')),{code:'invalid_filename'});
});
test('TXT allows the exact 10 MB limit, rejects larger or binary files, and stays literal',async()=>{
 const text='<script>alert(1)</script>\nTraining notes',safe=await validate('notes.TXT','',encode(text));assert.equal(new TextDecoder().decode(safe.bytes),text);
 assert.equal((await validate('notes.txt','application/octet-stream',new Uint8Array(APP_UPLOAD_MAX_BYTES).fill(120))).bytes.length,APP_UPLOAD_MAX_BYTES);
 await assert.rejects(validate('notes.txt','text/plain',new Uint8Array(APP_UPLOAD_MAX_BYTES+1)),{code:'file_too_large'});
 await assert.rejects(validate('notes.txt','text/plain',Uint8Array.of(77,90,0,1)),{code:'invalid_text_file'});
 await assert.rejects(validate('notes.txt','application/pdf',encode(text)),{code:'file_mime_mismatch'});
});
test('PDF and Word attachments verify content, including when a browser omits the MIME',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();assert.equal((await validate('recipe.pdf','',await pdf.save())).mime,'application/pdf');
 const safe=await validate('Training.DOCX','application/octet-stream',docxBytes());assert.equal(safe.mime,DOCX_MIME);assert.ok(unzipSync(safe.bytes)['word/document.xml']);
 await assert.rejects(validate('fake.pdf','application/pdf',encode('MZ executable')),{code:'file_mime_mismatch'});
 await assert.rejects(validate('fake.docx',DOCX_MIME,encode('MZ executable')),{code:'file_mime_mismatch'});
 await assert.rejects(validate('fake.docx',DOCX_MIME,zipSync({'notes.txt':encode('not a Word document')})),{code:'invalid_docx'});
 await assert.rejects(validate('training.docx','application/pdf',docxBytes()),{code:'file_mime_mismatch'});
});
test('Word attachments reject macros, embedded programs, traversal and excessive expansion',async()=>{
 for(const [name,bytes]of [['word/vbaProject.bin',encode('macro')],['word/embeddings/setup.exe',encode('MZ')],['../notes.xml',encode('<x/>')],['word/huge.xml',new Uint8Array(10*1024*1024+1)]])await assert.rejects(validate('unsafe.docx',DOCX_MIME,zipSync({...docxParts(),[name]:bytes})),{code:'invalid_docx'});
 const parts=docxParts();parts['word/document.xml']=encode('<!DOCTYPE x [<!ENTITY x "bad">]><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>');await assert.rejects(validate('entity.docx',DOCX_MIME,zipSync(parts)),{code:'invalid_docx'});
});
test('app images retain decoding and re-encoding checks',async()=>{
 const images=JSON.parse(await readFile(new URL('./fixtures/upload-images.json',import.meta.url)));
 for(const [format,base64]of Object.entries(images)){const safe=await validate('photo.'+(format==='jpeg'?'jpg':format),'image/'+format,new Uint8Array(Buffer.from(base64,'base64')));assert.equal(safe.mime,'image/jpeg');assert.equal(safe.width,3);assert.equal(safe.height,2);}
 await assert.rejects(validate('fake.jpg','image/jpeg',encode('MZ executable')),{code:'malformed_image'});
});
test('new validated check-in attachments can be downloaded and synced without claiming a clean scan',()=>{
 for(const [mime,originalName]of [['image/jpeg','photo.PNG'],['text/plain','notes.txt'],['application/pdf','recipe.pdf'],[DOCX_MIME,'training.docx'],['audio/wav','voice.wav']]){
  const file={id:'attachment-1',name:'My attachment',originalName,mime,size:100,sha256:'a'.repeat(64),sanitized:true,sanitizerVersion:'app-files-1',scanState:'validated'};
  assert.equal(validatedAttachment(file),true);assert.equal(syncEligible(file),true);
  assert.equal(validatedAttachment({...file,scanState:'clean'}),false);assert.equal(syncEligible({...file,scanState:'clean'}),false);
 }
 const headers=mediaHeaders({original_name:'training.docx',mime:DOCX_MIME,size:100});assert.match(headers['Content-Disposition'],/^attachment;/);assert.equal(headers['X-Content-Type-Options'],'nosniff');
 assert.equal(validatedAttachment({sanitized:true,sanitizerVersion:'shared-nutrition-v1',scanState:'clean',mime:'application/pdf',size:10,sha256:'a'.repeat(64)}),true);
});
