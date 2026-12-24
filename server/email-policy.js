import {normaliseClientMailLink,clientWebsiteOrigin} from './client-address.js';
import {administratorURL} from './admin-address.js';
import {normalizeLanguage} from '../assets/i18n/core.js';
import {invoicePDF,invoiceFilename} from './invoice-documents.js';
import {REVIEWED_EMAILS,reviewedEmail} from './email-copy.js';
import {clientGreeting,formatDate,formatDateRange,paymentActionData,paidInvoiceAttachment,invoiceAttachment,ownerTemplateData} from './email-copy-data.js';
import {applicationDashboardURL} from './application-inbox.js';
import {enquiryDashboardURL} from './enquiry-inbox.js';
export const RETIRED_MAIL_KINDS=new Set(['checkinInvitation','billingPortal','invitationRevoked','mandateReady','mandateSigned','paymentOwner']);
export const OWNER_MAIL_KINDS=Object.freeze({manualMessageReady:'whatsapp_code',deliveryProblem:'delivery_problem',paymentProblemOwner:'billing_problem',cancellationOwner:'cancellation_review',billingRequestOwner:'pause_review',submissionOwner:'document_review'});
export const PUBLIC_MAIL_ALIASES=Object.freeze({enquiryOwner:'manualMessageReady',enquiryReceipt:'website-request received',bookingOwner:'manualMessageReady',bookingConfirmation:'booking-confirmation',bookingReminder:'booking-reminder',bookingRescheduledGuest:'booking-rescheduled confirmation',bookingRescheduledOwner:'manualMessageReady',bookingCancelledGuest:'booking-cancellation confirmation',bookingCancelledOwner:null,newsletterConfirmation:'newsletter-confirm subscription'});
const origin=env=>clientWebsiteOrigin(env);
export const monogramURL=env=>origin(env)+'/assets/email/mg-monogram.png';
export function recipientWords(data={}){
 const name=String(data.recipientName||data.clientName||data.name||data.firstName||'').trim();
 const firstName=String(data.firstName||name.split(/\s+/)[0]||'').trim();
 if(!firstName)throw new TypeError('Recipient name is required');
 const title=/^(none|other)$/i.test(String(data.salutation||''))?'':String(data.salutation||'').trim(),lastName=String(data.lastName||name.split(/\s+/).slice(1).join(' ')).trim();
 return{...data,firstName,greeting:data.greeting||clientGreeting({firstName,lastName,salutation:title,language:data.language||data.coachingLanguage})};
}
export function safeOwnerVariables(env,taskKind,variables={}){
 const dashboardUrl=administratorURL(env),known=Number.isSafeInteger(variables.urgentTaskCount)&&variables.urgentTaskCount>=0;
 return ownerTemplateData({dashboardUrl,taskKind:taskKind||'whatsapp_code',...(known?{urgentTaskCount:variables.urgentTaskCount}:{})});
}
export function emailLanguageLinks(values,env={}){
 const language=normalizeLanguage(values.language),result={...values};
 for(const field of ['actionUrl','rescheduleUrl','clientCancelUrl','feedbackUrl','confirmationUrl'])if(result[field])result[field]=normaliseClientMailLink(result[field],env);
 if(language==='en')return result;
 for(const field of ['actionUrl','rescheduleUrl','clientCancelUrl','feedbackUrl','confirmationUrl']){
  if(!result[field])continue;
  try{const url=new URL(result[field]);if(url.origin===origin(env)){url.searchParams.set('lang',language);result[field]=url.href;}}catch{}
 }
 return result;
}
export function publicReviewedMessage(key,{to,reply,data={}},env={}){
 if(!(key in PUBLIC_MAIL_ALIASES))return undefined;
 const canonical=PUBLIC_MAIL_ALIASES[key];if(!canonical)return null;
 let values;
 if(canonical==='manualMessageReady'){
  values=safeOwnerVariables(env,key==='enquiryOwner'?'new_enquiry':key==='bookingRescheduledOwner'?'booking_change':'new_booking');
  if(['enquiryOwner','bookingOwner'].includes(key))values.dashboardUrl=applicationDashboardURL(env,data.applicationId)||enquiryDashboardURL(env,data.enquiryId)||values.dashboardUrl;
 }
 else if(canonical==='newsletter-confirm subscription')values={language:normalizeLanguage(data.language),confirmationUrl:data.confirmationUrl||data.subscribeUrl||'',subscribeUrl:data.subscribeUrl||''};
 else values={...recipientWords(data),hasZoomUrl:false,hasDayBeforeReminder:false,hasRescheduleUrl:false,hasClientCancelUrl:false,zoomUrl:'',clientCancelUrl:'',rescheduleUrl:'',...data};
 const message=reviewedEmail(canonical,emailLanguageLinks({...values,monogramUrl:monogramURL(env)},env));
 return{to,reply:canonical==='manualMessageReady'?(env.MAIL_FROM||'milan@milangrubor.com'):(reply||env.MAIL_FROM||'milan@milangrubor.com'),...message};
}
export function normaliseMailJob({id,kind,to,variables={}}){
 if(RETIRED_MAIL_KINDS.has(kind))return null;
 if(OWNER_MAIL_KINDS[kind])return{id,kind:'manualMessageReady',to,variables:{taskKind:kind==='manualMessageReady'?(variables.taskKind||OWNER_MAIL_KINDS[kind]):OWNER_MAIL_KINDS[kind],...(Number.isSafeInteger(variables.urgentTaskCount)?{urgentTaskCount:variables.urgentTaskCount}:{})}};
 if(kind==='pauseResponse')return{id,kind:'pauseConfirmed',to,variables:{...variables,pauseApproved:false,pauseDeclineReason:variables.pauseDeclineReason||variables.statusText||''}};
 return{id,kind,to,variables};
}
async function identityFor(env,to,data){
 if(data.language&&(data.recipientName||data.name||data.firstName))return recipientWords(data);
 let client=data.clientId?await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients WHERE id=?1').bind(data.clientId).first():await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients WHERE lower(email)=?1 LIMIT 1').bind(String(to).toLowerCase()).first();
 if(client){
  let identity={};const contract=await env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_submissions WHERE client_id=?1 AND kind='contract' AND current=1 ORDER BY created_at DESC LIMIT 1").bind(client.id).first();
  if(contract){const object=await env.ONBOARDING_FILES.get('submissions/'+contract.id+'/record.json');if(object)identity=(await object.json()).data?.identity||{};}
  const profile=await env.ONBOARDING_DB.prepare('SELECT preferences FROM planner_profiles WHERE client_id=?1').bind(client.id).first();let preference={};try{preference=JSON.parse(profile?.preferences||'{}');}catch{}
  return recipientWords({...identity,name:client.name,language:preference.language||client.language||identity.coachingLanguage,...data});
 }
 if(data.recipientName||data.name||data.firstName)return recipientWords(data);
 const invitation=await env.ONBOARDING_DB.prepare('SELECT name,client_id,kind FROM onboarding_invites WHERE lower(email)=?1 ORDER BY created_at DESC LIMIT 1').bind(String(to).toLowerCase()).first();
 if(!invitation)throw new TypeError('Recipient name is unavailable');
 const minor=invitation.kind==='guardian'?await env.ONBOARDING_DB.prepare('SELECT name FROM coaching_clients WHERE id=?1').bind(invitation.client_id).first():null;
 return recipientWords({name:invitation.name,clientFullName:minor?.name,...data});
}
export async function boundedEmailBytes(response){
 const max=10*1024*1024;if(!response?.ok||Number(response.headers.get('content-length'))>max)throw new Error('PDF is unavailable');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw new Error('PDF is too large');chunks.push(value);}}catch(error){await reader.cancel();throw error;}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
}
async function contractAttachment(env,submissionId,providerAcceptance=false){
 const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND kind='contract' AND current=1").bind(submissionId).first();
 if(!row||!row.contract_state?.startsWith('complete')&&!(providerAcceptance&&row.contract_state==='provider_acceptance_sending'&&!row.offer_withdrawn_at))throw new Error('Final contract is unavailable');
 const object=await env.ONBOARDING_FILES.get(row.manifest_key);if(!object)throw new Error('Final contract is unavailable');const manifest=await object.json();
 const file=manifest.files.find(f=>f.id==='contract-final')||manifest.files.find(f=>f.id==='document');
 if(!file||file.ownerOnly||!file.key.startsWith('submissions/'+row.id+'/'))throw new Error('Final contract is unavailable');
 const stored=await env.ONBOARDING_FILES.get(file.key);if(!stored)throw new Error('Final contract is unavailable');
 const bytes=await boundedEmailBytes(new Response(stored.body,{headers:{'content-type':'application/pdf'}}));
 return paidInvoiceAttachment({invoiceStatus:'paid',pdfBytes:bytes,filename:file.name});
}
export async function buildIntakeReviewedPayload(env,job,{fetch=globalThis.fetch}={}){
 let {kind,variables:data={},to}=job;const owner=kind==='manualMessageReady';let attachments;
 if(kind==='submissionClient'){
  const submissionId=data.submissionId||/^(?:client-|complete-)([a-f0-9-]{36})/.exec(job.id)?.[1];
  if(!submissionId)return null;
  const row=await env.ONBOARDING_DB.prepare('SELECT kind,contract_state FROM onboarding_submissions WHERE id=?1 AND current=1').bind(submissionId).first();
  if(row?.kind==='questionnaire'){kind='questionnaireComplete';data={submissionId};}
  else if(row?.kind==='contract'&&row.contract_state?.startsWith('complete')){kind='contractComplete';data={submissionId};}else return null;
 }
 if(!REVIEWED_EMAILS[kind])return undefined;
 if(owner){to=env.MAIL_TO;data=safeOwnerVariables(env,data.taskKind,data);}
 else data={...await identityFor(env,to,data),...data};
 if(kind==='contractComplete'){
  data.submissionId||=/^(?:complete-|client-)([a-f0-9-]{36})/.exec(job.id)?.[1];
  attachments=[await contractAttachment(env,data.submissionId,data.providerAcceptance===true)];
 }
 if(kind==='questionnaireComplete'){data={firstName:data.firstName,language:data.language};}
 if(kind==='invoiceIssued'){
  if(!data.clientId||!data.invoiceId)return null;
  const preference=await env.ONBOARDING_DB.prepare('SELECT settings FROM client_notification_preferences WHERE client_id=?1').bind(data.clientId).first();
  if(!preference||JSON.parse(preference.settings).invoiceEmail!==true)return null;
  const {invoice,bytes}=await invoicePDF(env,data.clientId,data.invoiceId,{fetch});
  data.invoiceNumber=invoice.number;data.invoicePaymentText=({paid:'Payment was successful.',open:'Payment is pending.',void:'This invoice was voided.',uncollectible:'Payment remains outstanding.'})[invoice.status]||'';
  attachments=[invoiceAttachment({pdfBytes:bytes,filename:invoiceFilename(invoice)})];
 }
 if(kind==='paymentAction'){
  if(!data.paymentState)return null;
  try{Object.assign(data,paymentActionData(data.paymentState));}catch{return null;}
 }
 if(kind==='pauseConfirmed'){
  if(!data.startDate||!data.endDate)return null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(data.startDate))Object.assign(data,formatDateRange(data.startDate,data.endDate,data.language));
  data.pauseApproved=data.pauseApproved!==false;data.pauseSubject=data.pauseApproved?'Your coaching pause is confirmed':"Your pause request wasn't approved";
  if(!data.pauseApproved&&!data.pauseDeclineReason?.trim())return null;
  data.billingAdjustmentConfirmed=data.billingAdjustmentConfirmed===true;
  data.billingPendingText||='Billing follows the pause dates above.';
 }
 if(kind==='cancellationProcessed'){
  const followup=await env.ONBOARDING_DB.prepare("SELECT * FROM coaching_cancellation_followups WHERE id=?1 AND state='queued' AND approved_by IS NOT NULL").bind(data.followupId||'').first();
  if(!followup||job.id!=='personal-cancellation-'+followup.id||!followup.confirmed_end_date||!followup.personal_note?.trim()||!data.feedbackUrl)return null;
  data={...data,endDate:formatDate(followup.confirmed_end_date,{language:data.language}),personalNote:followup.personal_note};
 }
 const rendered=reviewedEmail(kind,emailLanguageLinks({...data,monogramUrl:monogramURL(env)},env));
 return{to,from:{email:env.MAIL_FROM,name:env.MAIL_FROM_NAME||'Milan Grubor'},reply:env.MAIL_FROM,...rendered,...(attachments?{attachments}:{})};
}
