import {normalizeLanguage,localeFor} from '../assets/i18n/core.js';
import {localizedDate} from './email-locale.js';
// Data helpers for the rewritten templates. These functions do not call Plunk.
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export function ordinal(day) {
  const n=Number(day); if(!Number.isInteger(n)||n<1||n>31) throw new RangeError('Invalid day');
  const tens=n%100; return `${n}${tens>=11&&tens<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th'}`;
}
function dateParts(iso) {
  if(typeof iso!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new TypeError('Use a date-only YYYY-MM-DD value');
  const [year,month,day]=iso.split('-').map(Number), date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day) throw new RangeError('Invalid calendar date');
  return {year,month,day};
}
export function formatDateRange(startISO,endISO,language='en') {
  const a=dateParts(startISO),b=dateParts(endISO); if(startISO>endISO) throw new RangeError('End date is before start date');
  if(normalizeLanguage(language)!=='en')return {startDate:localizedDate(startISO,language,{includeYear:a.year!==b.year}),endDate:localizedDate(endISO,language,{includeYear:a.year!==b.year})};
  const years=a.year!==b.year,format=d=>`${MONTHS[d.month-1]} ${ordinal(d.day)}${years?', '+d.year:''}`;
  return {startDate:format(a),endDate:format(b)};
}
export function formatDate(iso,{includeYear=true,language='en'}={}) {
  const d=dateParts(iso);if(normalizeLanguage(language)!=='en')return localizedDate(iso,language,{includeYear});return `${MONTHS[d.month-1]} ${ordinal(d.day)}${includeYear?', '+d.year:''}`;
}
export function formatMeetingTime(instantISO,recipientTimeZone,recipientCity='',language='en') {
  if(typeof instantISO!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(instantISO)) throw new TypeError('Meeting instant must have an explicit UTC offset');
  if(typeof recipientTimeZone!=='string'||!recipientTimeZone.trim()) throw new TypeError('Recipient time zone is required');
  const date=new Date(instantISO);if(!Number.isFinite(date.getTime())) throw new RangeError('Invalid meeting instant');
  if(typeof recipientCity!=='string')throw new TypeError('Use a recipient-provided city label or leave it empty');
  if(normalizeLanguage(language)!=='en')return new Intl.DateTimeFormat(localeFor(language),{timeZone:recipientTimeZone,dateStyle:'long',timeStyle:'short'}).format(date)+' ('+(recipientCity.trim()||recipientTimeZone.replaceAll('_',' '))+')';
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:recipientTimeZone,month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'shortOffset'}).formatToParts(date);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  const offset=p.timeZoneName==='GMT'?'GMT+0':p.timeZoneName;
  const city=recipientCity.trim()||(recipientTimeZone.includes('/')?recipientTimeZone.split('/').pop().replaceAll('_',' '):'');
  return `${p.month} ${ordinal(p.day)} at ${p.hour}:${p.minute} (${offset}${city?' '+city:''})`;
}
export function clientGreeting({firstName,lastName='',salutation='',language='en'}={}) {
  const first=String(firstName||'').trim(),last=String(lastName||'').trim(),title=String(salutation||'').trim();
  if(!first) throw new TypeError('Use the actual recipient first name');
  // The salutation must come from the recipient's choice. Do not infer it.
  if(normalizeLanguage(language)!=='en')return ({de:`Hallo ${title&&last?title+' '+last:first},`,fr:`Bonjour ${title&&last?title+' '+last:first},`,sr:`Zdravo ${title&&last?title+' '+last:first},`})[normalizeLanguage(language)];
  return title&&last?`Dear ${title} ${last},`:`Dear ${first},`;
}
export function paymentActionData(state) {
  const mapped={
    setup_incomplete:{paymentSubject:'Your payment setup',paymentSetupIncomplete:true,paymentExplanation:'',paymentActionLabel:'Link to the setup'},
    bank_authorisation:{paymentSubject:'Your bank needs you to authorise the payment',paymentSetupIncomplete:false,paymentExplanation:"your bank needs you to authorise the payment before it can go through, no worries, there aren't any late fees.",paymentActionLabel:'Authorise the payment'},
    bank_declined:{paymentSubject:'Your bank declined the payment',paymentSetupIncomplete:false,paymentExplanation:"your bank declined the payment, no worries, there aren't any late fees.",paymentActionLabel:'Choose a different payment method'},
    insufficient_funds:{paymentSubject:"Your payment didn't go through",paymentSetupIncomplete:false,paymentExplanation:"the payment didn't go through because your bank reported insufficient funds, no worries, there aren't any late fees.",paymentActionLabel:'Update your payment method'},
    missing_payment_method:{paymentSubject:'Your payment method is missing',paymentSetupIncomplete:false,paymentExplanation:"there isn't a payment method saved for your coaching yet, no worries, there aren't any late fees.",paymentActionLabel:'Add your payment method'}
  }[state];
  if(!mapped) throw new TypeError('No verified actionable payment reason; do not send a payment-action email');
  return {...mapped};
}
export function pauseBillingData({adjustmentConfirmed,invoiceDateText,reductionAmountText,pendingText}={}) {
  if(adjustmentConfirmed===true){if(!invoiceDateText||!reductionAmountText)throw new TypeError('The confirmed invoice date and reduction are required');return{billingAdjustmentConfirmed:true,invoiceDateText,reductionAmountText,billingPendingText:''};}
  if(adjustmentConfirmed!==false)throw new TypeError('Supply the actual adjustment result');
  if(typeof pendingText!=='string'||!pendingText.trim())throw new TypeError('Use a truthful pending-state description');
  return{billingAdjustmentConfirmed:false,invoiceDateText:'',reductionAmountText:'',billingPendingText:pendingText};
}

export const ADMIN_TASKS=Object.freeze({
 whatsapp_code:{subject:'A WhatsApp message needs sending',text:'A client needs their WhatsApp code.'},
 whatsapp_invitation:{subject:'A WhatsApp message needs sending',text:'A client invitation needs to be sent on WhatsApp.'},
 delivery_problem:{subject:'A client message needs attention',text:'A client message could not be delivered.'},
 billing_problem:{subject:'A billing action needs attention',text:'A billing action needs attention.'},
 cancellation_review:{subject:'A cancellation needs reviewing',text:'A coaching cancellation needs reviewing.'},
 pause_review:{subject:'A pause request needs reviewing',text:'A pause request needs reviewing.'},
 document_review:{subject:'A document needs reviewing',text:'A document needs reviewing.'},
 new_booking:{subject:'A new call needs attention',text:'A new call needs attention.'},
 booking_change:{subject:'A call change needs attention',text:'A call change needs attention.'},
 new_enquiry:{subject:'A coaching enquiry needs a reply',text:'A new coaching enquiry needs a reply.'}
});
export function ownerTemplateData(input={}){
 const allowed=new Set(['dashboardUrl','taskKind','urgentTaskCount']);
 for(const key of Object.keys(input))if(!allowed.has(key))throw new TypeError(`Disallowed owner email field: ${key}`);
 const task=ADMIN_TASKS[input.taskKind];if(!task)throw new TypeError('Unknown safe admin task type');
 const url=new URL(input.dashboardUrl);
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!['/','/admin','/admin/'].includes(url.pathname))throw new TypeError('Use the general HTTPS dashboard origin without a client path, query or fragment');
 const known=input.urgentTaskCount!==undefined&&input.urgentTaskCount!==null;
 if(known&&(!Number.isSafeInteger(input.urgentTaskCount)||input.urgentTaskCount<0))throw new TypeError('Use a nonnegative aggregate urgent-task count, or unknown');
 const count=known?input.urgentTaskCount:0;
 return{dashboardUrl:url.origin+url.pathname,adminSubject:task.subject,adminTaskText:task.text,hasWorkloadSummary:known,hasUrgentTasks:known&&count>0,hasOneUrgentTask:known&&count===1,urgentTaskCount:count};
}
export function pauseDecisionData({decision,startDateISO,endDateISO,declineReason,billing}={}){
 if(!['approved','declined'].includes(decision))throw new TypeError('Only a final approval or rejection sends a pause email');
 const dates=formatDateRange(startDateISO,endDateISO);
 if(decision==='declined'){
  if(typeof declineReason!=='string'||!declineReason.trim())throw new TypeError('Use the actual rejection reason');
  return{...dates,pauseSubject:"Your pause request wasn't approved",pauseApproved:false,pauseDeclineReason:declineReason.trim(),billingAdjustmentConfirmed:false,invoiceDateText:'',reductionAmountText:'',billingPendingText:''};
 }
 return{...dates,pauseSubject:'Your coaching pause is confirmed',pauseApproved:true,pauseDeclineReason:'',...pauseBillingData(billing)};
}
export function personalConfirmationData({endDateConfirmed,personalNote,reasonKnown,feedbackUrl='',manuallyApproved}={}){
 if(endDateConfirmed!==true)throw new TypeError('The end date must be confirmed');
 if(manuallyApproved!==true)throw new TypeError('An authenticated coach approval is required');
 if(typeof personalNote!=='string'||!personalNote.trim())throw new TypeError('Write the personal paragraph before sending');
 if(typeof reasonKnown!=='boolean')throw new TypeError('Set whether the coach already knows why');
 if(!feedbackUrl)throw new TypeError('The feedback button needs its recipient-scoped HTTPS URL');
 const url=new URL(feedbackUrl);if(url.protocol!=='https:'||url.username||url.password)throw new TypeError('Use a recipient-scoped HTTPS feedback URL');
 return{personalNote:personalNote.trim(),askLeavingReason:!reasonKnown,hasFeedbackUrl:true,feedbackUrl};
}
export function paidInvoiceAttachment({invoiceStatus,pdfBytes,filename}={}){
 if(invoiceStatus!=='paid')throw new TypeError('Only a paid invoice gets this receipt');
 return invoiceAttachment({pdfBytes,filename});
}
export function invoiceAttachment({pdfBytes,filename}={}){
 if(!(pdfBytes instanceof Uint8Array)||pdfBytes.length<8||String.fromCharCode(...pdfBytes.slice(0,5))!=='%PDF-')throw new TypeError('Wait for the actual invoice PDF');
 if(pdfBytes.length>10*1024*1024)throw new RangeError('PDF exceeds the default attachment limit');
 if(typeof filename!=='string'||!filename.toLowerCase().endsWith('.pdf')||filename.length>255||/[\r\n"']/.test(filename))throw new TypeError('Use a valid PDF attachment filename');
 let content;if(typeof Buffer!=='undefined')content=Buffer.from(pdfBytes).toString('base64');else{let binary='';for(let i=0;i<pdfBytes.length;i+=32768)binary+=String.fromCharCode(...pdfBytes.subarray(i,i+32768));content=btoa(binary);}
 return{filename,content,contentType:'application/pdf'};
}
export function sendOnlyData(values){
 const reserved=new Set(['id','plunk_id','plunk_email','email','unsubscribeUrl','subscribeUrl','manageUrl']);
 return Object.fromEntries(Object.entries(values).map(([key,value])=>{
  if(reserved.has(key))throw new TypeError(`Reserved template field: ${key}`);
  if(!['string','number','boolean'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))throw new TypeError(`Use a scalar send-only field: ${key}`);
  return[key,{value,persistent:false}];
 }));
}
