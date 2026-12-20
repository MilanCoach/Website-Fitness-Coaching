import {stripeMode} from './billing-stripe.js';
import {fail} from './onboarding-core.js';

export function invoicePDFURL(value){
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&/^(?:[a-z0-9-]+\.)*(?:stripe|stripecontent)\.com$/i.test(url.hostname)?url.href:null;}catch{return null;}
}
export async function invoiceDocument(env,clientId,id){
 const row=await env.ONBOARDING_DB.prepare("SELECT id,data,status,created_at FROM billing_snapshots WHERE kind='invoice' AND id=?1 AND client_id=?2 AND mode=?3 AND status<>'draft'").bind(id,clientId,stripeMode(env)).first();
 if(!row)fail('invoice_not_available',404);
 const invoice=JSON.parse(row.data);
 return {id:row.id,number:invoice.number||row.id,createdAt:(invoice.status_transitions?.finalized_at*1000)||row.created_at,periodStart:invoice.period_start?invoice.period_start*1000:null,total:invoice.total,currency:invoice.currency||'eur',status:row.status,url:invoicePDFURL(invoice.invoice_pdf)};
}
export async function invoicePDF(env,clientId,id,{fetch=globalThis.fetch}={}){
 const invoice=await invoiceDocument(env,clientId,id);
 if(!invoice.url)fail('invoice_not_available',404);
 // The authenticated database lookup determines both the owner and storage key.
 // The first download/email saves one PDF; later app and email copies share it.
 const key='billing-invoices/'+stripeMode(env)+'/'+encodeURIComponent(clientId)+'/'+encodeURIComponent(id)+'.pdf';
 const stored=await env.ONBOARDING_FILES.get(key);
 if(stored)return {invoice,bytes:new Uint8Array(await new Response(stored.body).arrayBuffer())};
 let url=invoice.url,response;for(let redirects=0;redirects<4;redirects++){response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000)});if(![301,302,303,307,308].includes(response.status))break;const next=invoicePDFURL(new URL(response.headers.get('location')||'',url).href);if(!next)fail('invoice_pdf_unavailable',503);url=next;}const max=10*1024*1024;
 if(!response.ok||Number(response.headers.get('content-length'))>max)fail('invoice_pdf_unavailable',503);
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)fail('invoice_pdf_unavailable',503);chunks.push(value);}}catch(error){await reader.cancel();throw error;}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')fail('invoice_pdf_unavailable',503);
 await env.ONBOARDING_FILES.put(key,bytes,{httpMetadata:{contentType:'application/pdf'}});
 return {invoice,bytes};
}
export function invoiceFilename(invoice){return 'Invoice-'+String(invoice.number||invoice.id).replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf';}
