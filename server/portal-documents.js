import {stripeMode} from './billing-stripe.js';
import {fail,json} from './onboarding-core.js';
import {secureAttachment,attachmentDownloadAllowed} from './onboarding-uploads.js';
import {planDocumentMetadata} from '../assets/planner/document-model.js';
import {invoicePDF,invoiceFilename,invoicePDFURL} from './invoice-documents.js';

export function createPortalDocuments({fetch=globalThis.fetch,now=()=>Date.now()}={}){
 const manifest=async(env,row)=>{const object=await env.ONBOARDING_FILES.get(row.manifest_key);return object?object.json():null;};
 const publicFiles=value=>(value?.files||[]).filter(file=>!file.ownerOnly&&file.id!=='record'&&attachmentDownloadAllowed(null,file));
 async function list(env,clientId,input={}){
  const cursor=input.cursor;
  if(cursor&&(!Number.isSafeInteger(cursor.at)||typeof cursor.id!=='string'))fail('invalid_request');
  const rows=(await env.ONBOARDING_DB.prepare(`SELECT id,kind,created_at,manifest_key,archived_at FROM onboarding_submissions
   WHERE client_id=?1 AND kind IN ('contract','questionnaire','checkin','guardian')
   AND (?2 IS NULL OR created_at<?2 OR (created_at=?2 AND id<?3)) ORDER BY created_at DESC,id DESC LIMIT 51`)
   .bind(clientId,cursor?.at??null,cursor?.id??'').all()).results||[],more=rows.length>50;
  if(more)rows.pop();
  const documents=await Promise.all(rows.map(async row=>{const value=await manifest(env,row);return {id:row.id,kind:row.kind,createdAt:row.created_at,archived:!value,files:publicFiles(value).map(({id,name,size,mime})=>({id,name,size,mime}))};}));
  const invoices=cursor?[]:((await env.ONBOARDING_DB.prepare("SELECT id,data,status,created_at FROM billing_snapshots WHERE client_id=?1 AND mode=?2 AND kind='invoice' AND status<>'draft' ORDER BY created_at DESC").bind(clientId,stripeMode(env)).all()).results||[]).map(row=>{const invoice=JSON.parse(row.data);return {id:row.id,number:invoice.number||'',status:row.status,createdAt:row.created_at,periodStart:invoice.period_start?invoice.period_start*1000:null,total:invoice.total,currency:invoice.currency||'eur',url:invoicePDFURL(invoice.invoice_pdf)};});
  const saved=cursor?[]:((await env.ONBOARDING_DB.prepare('SELECT id,kind,sequence,title,plan,published_at,base_version_id,publication_note FROM planner_versions WHERE client_id=?1 ORDER BY kind,sequence DESC').bind(clientId).all()).results||[]).map(row=>({...row,plan:JSON.parse(row.plan)}));
  const schedules=cursor?[]:((await env.ONBOARDING_DB.prepare('SELECT effective_at,snapshot FROM planner_schedule_history WHERE client_id=?1 ORDER BY effective_at DESC,revision DESC').bind(clientId).all()).results||[]);
  const versions=saved.map(row=>({id:row.id,kind:row.kind,sequence:row.sequence,title:row.title,publishedAt:row.published_at,summary:planDocumentMetadata(row,saved.find(old=>old.id===row.base_version_id)||saved.find(old=>old.kind===row.kind&&old.sequence===row.sequence-1))}));
  for(const version of versions.filter(row=>row.kind==='training')){const history=schedules.find(row=>row.effective_at<=version.publishedAt);if(history){const schedule=JSON.parse(history.snapshot);if(Array.isArray(schedule.workouts))version.summary.sessions=schedule.workouts.filter(workout=>saved.find(row=>row.id===version.id).plan.routines?.some(routine=>routine.id===workout.templateId)).reduce((sum,workout)=>sum+(workout.weekdays||[]).length,0);}}
  const last=rows.at(-1);return {documents,invoices,versions,nextCursor:more?{at:last.created_at,id:last.id}:null};
 }
 async function file(env,clientId,input){
  if(input.kind==='invoice'){
   const {invoice,bytes}=await invoicePDF(env,clientId,input.id,{fetch}),name=invoiceFilename(invoice);
   await env.ONBOARDING_DB.prepare("UPDATE client_notifications SET read_at=COALESCE(read_at,?1) WHERE client_id=?2 AND type='invoice' AND entity_id=?3 AND json_extract(data,'$.mode')=?4").bind(now(),clientId,input.id,stripeMode(env)).run();
   return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${name}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
  }
  const row=await env.ONBOARDING_DB.prepare('SELECT id,manifest_key FROM onboarding_submissions WHERE id=?1 AND client_id=?2').bind(input.id||'',clientId).first();if(!row)fail('document_not_available',404);
  const value=await manifest(env,row),entry=publicFiles(value).find(file=>file.id===input.file);if(!entry)fail('document_not_available',404);
  const object=await env.ONBOARDING_FILES.get(entry.key);if(!object)fail('document_not_available',404);
  const secured=await secureAttachment(env,entry,object),name=entry.name.replace(/[^\x20-\x7e]|["\\/]/g,'_');
  return new Response(secured.object.body,{headers:{'Content-Type':entry.mime||'application/octet-stream','Content-Disposition':`attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(entry.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
 }
 return {list,file};
}
