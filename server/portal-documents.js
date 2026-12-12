import {stripeMode} from './billing-stripe.js';
import {fail,json} from './onboarding-core.js';
import {secureAttachment,attachmentDownloadAllowed} from './onboarding-uploads.js';

export function createPortalDocuments(){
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
  const invoices=cursor?[]:((await env.ONBOARDING_DB.prepare("SELECT id,data,created_at FROM billing_snapshots WHERE client_id=?1 AND mode=?2 AND kind='invoice' AND status<>'draft' ORDER BY created_at DESC LIMIT 200").bind(clientId,stripeMode(env)).all()).results||[]).map(row=>{const invoice=JSON.parse(row.data),url=invoice.invoice_pdf;return {id:row.id,number:invoice.number||'',createdAt:row.created_at,periodStart:invoice.period_start?invoice.period_start*1000:null,total:invoice.total,currency:invoice.currency||'eur',url:typeof url==='string'&&/^https:\/\/(?:[a-z0-9-]+\.)*(?:stripe|stripecontent)\.com\//i.test(url)?url:null};});
  const last=rows.at(-1);return {documents,invoices,nextCursor:more?{at:last.created_at,id:last.id}:null};
 }
 async function file(env,clientId,input){
  const row=await env.ONBOARDING_DB.prepare('SELECT id,manifest_key FROM onboarding_submissions WHERE id=?1 AND client_id=?2').bind(input.id||'',clientId).first();if(!row)fail('document_not_available',404);
  const value=await manifest(env,row),entry=publicFiles(value).find(file=>file.id===input.file);if(!entry)fail('document_not_available',404);
  const object=await env.ONBOARDING_FILES.get(entry.key);if(!object)fail('document_not_available',404);
  const secured=await secureAttachment(env,entry,object),name=entry.name.replace(/[^\x20-\x7e]|["\\/]/g,'_');
  return new Response(secured.object.body,{headers:{'Content-Type':entry.mime||'application/octet-stream','Content-Disposition':`attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(entry.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
 }
 return {list,file};
}
