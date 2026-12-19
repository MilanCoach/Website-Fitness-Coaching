import {CONTRACT_SECTIONS} from './contract-content.js';
import {CONTENT_VERSION,CONSENTS,QUESTIONNAIRE_SECTIONS,ageOn} from './schema.js';
import {offerText} from '../coaching/billing-rules.js';

const DEFAULT_IDENTITY={name:'Alex Example',email:'alex@example.com',birthDate:'1999-02-01',street:'Example Street 1',postcode:'24103',city:'Kiel',country:'DE',phone:'+4915123456789',whatsappSame:true,coachingLanguage:'en'};
export function createExampleSession(kind,{pdfTools:providedPDFTools}={}){
 const now=Date.now(),offer={monthlyMinor:20000,assessmentMinor:5000},startDate=new Date(now+21*86400000).toISOString().slice(0,10);
 const snapshot={version:CONTENT_VERSION,provider:{street:'Musterstraße 12',postcodeCity:'24103 Kiel',email:'milan@milangrubor.com',phone:'+49 1520 4380224',backups:'Encrypted daily backups retained for 30 days.',insurer:'Example Insurance AG',insurerAddress:'Musterallee 5, 10115 Berlin, Germany',insuranceScope:'Worldwide'},startDate,offer,monthlyFee:20000,currency:'eur',paymentSystem:'stripe_only',responseHours:48,sections:CONTRACT_SECTIONS,consents:CONSENTS.map(c=>c.id==='accept'?{...c,label:'I have read and accept the coaching contract and confidentiality terms. I understand the agreed price is '+offerText(offer)+' and coaching continues until cancelled.'}:c),questionnaireSections:QUESTIONNAIRE_SECTIONS};
 let draftKey;try{const key='mg-example-draft:'+kind;draftKey=sessionStorage.getItem(key);if(!/^[a-f0-9]{64}$/.test(draftKey||'')){draftKey=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');sessionStorage.setItem(key,draftKey);}}catch{draftKey='a'.repeat(64);}
 const id=crypto.randomUUID(),share={code:'MG-7K4M-9Q2R-8V6N',url:location.origin+'/onboarding/example/contract?ref=MG-7K4M-9Q2R-8V6N'};
 const personal={...DEFAULT_IDENTITY},documents=new Map(),records=new Map();let savedReferral=false,selectedFiles=[],paymentStatus='not_started',paymentMethod='sepa_debit',latestKind=kind==='questionnaire'?'questionnaire':'contract';
 async function pdfTools(){return providedPDFTools?providedPDFTools():import('../vendor/onboarding-example-pdf.js');}
 const session={
  example:true,
  setFiles(files){selectedFiles=files.map(item=>({...item}));},
  async api(action,body={}){
   if(action==='view')return {example:true,kind:latestKind,name:latestKind==='questionnaire'?personal.name:'',email:latestKind==='questionnaire'?personal.email:'',identity:latestKind==='questionnaire'?personal:{},permissions:{health:true,media:true},expiresAt:now+7*86400000,serverNow:now,draftKey,snapshot,referral:{saved:savedReferral,confirmed:false,share:latestKind==='questionnaire'?share:null}};
   if(action==='started'||action==='begin-submission')return {ok:true,proof:id};
   if(action==='invitation-referral'||action==='payment-referral'){
    if(body.code){if(!/^MG[- ]?[A-Z2-9-]{8,24}$/i.test(body.code.trim()))throw new Error('Check the referral code and try again.');savedReferral=true;}
    return action==='invitation-referral'?{saved:savedReferral,confirmed:false}:{balance:savedReferral?2500:0,claim:savedReferral?{state:'confirmed'}:null,pendingAttribution:false};
   }
   if(action==='submit'){
    const data=structuredClone(body);delete data.token;delete data.proof;delete data.attempt;
    if(latestKind==='contract'){Object.assign(personal,data.identity);paymentMethod=data.paymentMethodPreference||'sepa_debit';}
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({...snapshot,hash:undefined})));snapshot.hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');if(latestKind==='contract'){data.paymentRoute='stripe';data.minor=ageOn(data.identity.birthDate,Date.now())<18;}
    const {makePDF}=await pdfTools(),createdAt=Date.now(),fileName=(data.identity?.name||'Client').replace(/[^\p{L}\p{N} _-]/gu,'').trim()+'-'+(latestKind==='contract'?'Contract':'Questionnaire')+'.pdf';
    const env={ASSETS:{fetch:request=>fetch(request)}};
    const bytes=await makePDF({env,origin:location.origin,kind:latestKind,snapshot,data,createdAt,submissionId:id,attachments:selectedFiles.map((item,slot)=>({id:String(slot),name:item.file.name,size:item.file.size,description:item.description||''})),approvals:[]});
    documents.set('document',{name:fileName,bytes:new Uint8Array(bytes),type:'application/pdf'});
    for(const [slot,item] of selectedFiles.entries())documents.set('attachment-'+slot,{name:item.file.name,bytes:new Uint8Array(await item.file.arrayBuffer()),type:item.file.type||'application/octet-stream'});
    records.set(id,{kind:latestKind,data});return {ok:true,receipt:id,kind:latestKind};
   }
   if(action==='receipt')return {kind:latestKind,files:[...documents].map(([key,file])=>({id:key,name:file.name})),paymentRoute:latestKind==='contract'?'stripe':null,paymentStatus,paymentMethod,contractState:'complete',startDate,snapshot,offer,singleUse:false,paymentToken:id,referralShare:latestKind==='questionnaire'?share:null};
   if(action==='payment-status')return {paymentRoute:'stripe',paymentStatus,paymentMethod,startDate,offer};
   if(action==='checkout'||action==='payment-update'){paymentStatus='scheduled';paymentMethod=body.method;return {ok:true};}
   throw new Error('This action is unavailable.');
  },
  async download(action,body){
   if(action==='file'){const file=documents.get(body.file);if(!file)throw new Error('Document unavailable. Complete the form first.');return new Blob([file.bytes],{type:file.type});}
   if(action==='bundle'){const {zipSync}=await pdfTools(),items={};for(const [key,file]of documents)items[key+'-'+file.name]=file.bytes;return new Blob([zipSync(items)],{type:'application/zip'});}
   throw new Error('Download unavailable.');
  }
 };return session;
}
