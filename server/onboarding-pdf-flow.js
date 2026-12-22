import {paymentExemptionCopy} from '../assets/coaching/payment-exemption.js';
import {normaliseOffer,offerText,firstInvoiceParts} from '../assets/coaching/billing-rules.js';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { CLIENT_FIELDS, CONSENTS, QUESTIONNAIRE_SECTIONS, LANGUAGES, monthlyPeriod } from '../assets/onboarding/schema.js';

const ink=rgb(.13,.15,.17), muted=rgb(.38,.41,.44), line=rgb(.78,.79,.80);
import { contractText } from '../assets/onboarding/text.js';
export { contractText };
export async function makePDF({env,origin,kind,snapshot,data,createdAt,concludedAt,submissionId,attachments=[],approvals=[],providerApproval=null}) {
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
 const pendingOffer=kind==='contract'&&snapshot.formation==='provider_acceptance_v1'&&!providerApproval;
 pdf.setTitle(kind==='questionnaire'?'Onboarding questionnaire':pendingOffer?'Coaching offer — approval pending':kind==='mandate'?'SEPA Direct Debit Mandate':'Fitness coaching contract');
 pdf.setAuthor('Milan Grubor Coaching');pdf.setCreationDate(new Date(createdAt));pdf.setModificationDate(new Date(createdAt));
 const load=async file=>{
  const response=await env.ASSETS.fetch(new Request(new URL('/assets/onboarding/fonts/'+file,origin)));
  if(!response.ok)throw new Error('Document font unavailable');

  return pdf.embedFont(await response.arrayBuffer(),{subset:false,features:{liga:false,clig:false,rlig:false}});
 };
 const [body,bold,serif]=await Promise.all([load('sans.ttf'),load('sans-bold.ttf'),load('garamond.ttf')]);
 const width=595.28,height=841.89,margin=52,usable=width-2*margin;
 let page,y;
 const pages=[];
 const newPage=()=>{page=pdf.addPage([width,height]);pages.push(page);y=height-76;
  page.drawText('Milan Grubor Coaching',{x:margin,y:height-35,font:serif,size:14,color:ink});
  page.drawLine({start:{x:margin,y:height-45},end:{x:width-margin,y:height-45},thickness:.5,color:line});
 };
 const ensure=space=>{if(!page||y-space<57)newPage();};
 const linesFor=(value,font,size,max=usable)=>{
  const result=[];
  for(const para of String(value??'').replace(/\t/g,'  ').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').split('\n')){
   let current='';
   for(const word of para.split(/\s+/)){
    const candidate=current?current+' '+word:word;
    if(font.widthOfTextAtSize(candidate,size)<=max){current=candidate;continue;}
    if(current)result.push(current);current='';
    for(const ch of word){if(font.widthOfTextAtSize(current+ch,size)>max){result.push(current);current='';}current+=ch;}
   }
   result.push(current);
  }return result;
 };
 const textHeight=(value,{font=body,size=10.4,gap=7}={})=>linesFor(value,font,size).length*size*1.38+gap;
 const keepTogether=(rows,extra=0)=>{const space=rows.reduce((sum,[value,options])=>sum+textHeight(value,options),extra);if(space<=height-76-57)ensure(space);};
 const text=(value,{font=body,size=10.4,gap=7,color=ink}={})=>{
  const lines=linesFor(value,font,size);
  ensure(size*1.38*Math.min(lines.length,lines.length<=3?3:2));
  for(let i=0;i<lines.length;i++){ensure(size*1.38*Math.min(2,lines.length-i));page.drawText(lines[i],{x:margin,y,font,size,color});y-=size*1.38;}y-=gap;
 };
 const heading=(value,large=false)=>{ensure(large?116:110);y-=large?3:12;text(value,{font:serif,size:large?27:18,gap:12});};
 const answer=(label,value)=>{const shown=Array.isArray(value)?value.join(', '):typeof value==='boolean'?(value?'Yes':'No'):value||'Not provided';ensure(44);keepTogether([[label,{font:bold,size:10.1,gap:3}],[shown,{gap:kind==='questionnaire'?9:12}]]);text(label,{font:bold,size:10.1,gap:3});text(shown,{gap:kind==='questionnaire'?9:12});};
 newPage();
 const identity=data.identity||data,offer=normaliseOffer(snapshot.offer||{monthlyMinor:snapshot.monthlyFee||20000}),parts=firstInvoiceParts(offer),money=value=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(value/100);
 if(kind==='mandate'){
  heading('SEPA Direct Debit Mandate',true);text('SEPA Core — recurring payments',{font:bold});
  text('To be signed separately with an advanced electronic signature (AES).',{font:bold});
  const p=snapshot.provider,account=data.mandate||{};
  answer('Creditor','Igor Grubor, trading as Milan Grubor Coaching');
  text([p.street,p.postcodeCity,'Germany',p.email].join('\n'));
  answer('Creditor identifier',p.creditorId);answer('Mandate reference',data.mandateReference||submissionId);
  answer('Coaching client',identity.name);
  for(const [label,key] of [['Account holder — full legal name','holder'],['Street and house number','street'],['Postcode, city and country','address'],['Bank','bank'],['IBAN','iban'],['BIC (only if required)','bic'],['Email (if different)','email']])answer(label,account[key]);
  heading('Authorisation');
  text('I authorise Igor Grubor, trading as Milan Grubor Coaching, to collect payments from the account above by SEPA Core Direct Debit. I also instruct my bank to honour the direct debits drawn on that account by this creditor.');
  text('I can require a refund from my bank within eight weeks of the debit date, under the terms agreed with that bank.');
  text('The payer is notified of the amount and collection date at least 14 calendar days before collection. A notification may cover several collections.');
  text('The payer may differ from the Client. This mandate creates no separate guarantee and does not change the Client’s payment obligations. The privacy notice also applies to payer and mandate data.');
  ensure(100);y-=28;text('Signature of authorised account signer',{font:bold});text('Name / role: _________________________________________');text('Place / date: __________________________________________');
 }else if(kind==='withdrawal'){
  heading('Model withdrawal form',true);
  for(const section of snapshot.sections.filter(section=>section.title==='Model withdrawal form'))for(const paragraph of section.paragraphs)text(contractText(paragraph,snapshot,identity));
 }else if(kind==='questionnaire'){
  heading('Onboarding questionnaire',true);
  heading('Client details');
  answer('Agreed coaching start date',snapshot.startDate);
  for(const field of CLIENT_FIELDS){
   if(field.guardian&&!identity[field.id]||field.id==='whatsappPhone'&&identity.whatsappSame!==false)continue;
   const value=field.id==='coachingLanguage'?LANGUAGES.find(language=>language.code===(identity.coachingLanguage||'en'))?.name:identity[field.id];answer(field.label,value);
  }
  if(identity.whatsappSame!==false)text('Telephone is also the client’s WhatsApp number.',{size:9,color:muted});
  for(const section of snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS){
   heading(section.title);
   if(section.id==='health'&&data.answers.discussHealth){text('The client would rather discuss this section directly. No health-detail answers were submitted in this section.');continue;}
   for(const field of section.fields){
    if(field.showIf&&data.answers[field.showIf]!==(field.showValue||'Yes'))continue;
    if(['unlimitedDays','unlimitedTime','noSessionPreference'].includes(field.id))continue;
    if(field.id==='heightCm'){
     const value=data.answers.heightCm;
     answer('Height',!value?'Not provided':data.answers.heightUnit==='ft-in'?`${data.answers.heightFeet} ft ${data.answers.heightInches} in`:`${value} cm`);
     if(value&&data.answers.heightUnit==='ft-in')text(`Metric equivalent: ${value} cm`,{size:9,color:muted});
    }else if(field.id==='weightKg'){
     const value=data.answers.weightKg;
     answer('Current weight',!value?'Not provided':data.answers.weightUnit==='lb'?`${data.answers.weightLb} lb`:`${value} kg`);
     if(value&&data.answers.weightUnit==='lb')text(`Metric equivalent: ${value} kg`,{size:9,color:muted});
    }else if(field.id==='sessions')answer('Preferred sessions per week',data.answers.noSessionPreference?'No preference':data.answers.sessions);
    else if(field.id==='sessionMinutes')answer('Time available per session',data.answers.unlimitedTime?'No time limitation':data.answers.sessionMinutes?`${data.answers.sessionMinutes} minutes`:'Not provided');
    else if(field.id==='availableDays')answer(field.label,data.answers.unlimitedDays?'No limitation — Monday to Sunday':data.answers.availableDays);
    else {const labels={under1:'Under 1 year','1to2':'1–2 years','3to4':'3–4 years','5plus':'5+ years',gym:'Gym',home:'Home',other:'Somewhere else',none:'No particular diet',vegetarian:'Vegetarian',vegan:'Vegan',targets:'Macro and calorie targets',meals:'Defined meals',swaps:'Meals with swappable ingredients',prep:'Meal prep',unsure:'Not sure',stove:'Stove / hob',oven:'Oven',microwave:'Microwave',airfryer:'Air fryer',blender:'Blender',up:'Going up',down:'Going down',stable:'Roughly stable',yes:'Yes',no:'No'};let value=data.answers[field.id];if(field.type==='radio'||field.type==='checks')value=Array.isArray(value)?value.map(v=>labels[v]||v):labels[value]||value;answer(field.label,value);}
   }
  }
  heading('Confirmation');text('The client confirmed that this information is accurate to the best of their knowledge.');
  answer('Completed on',new Date(createdAt).toISOString());

  newPage();heading('Attachments and progress photos',true);
  if(!attachments.length)text('No attachments were provided with this questionnaire.');
  else attachments.forEach((a,i)=>{answer(`${i+1}. Filename`,a.name);text(`File size: ${(a.size/1024/1024).toFixed(2)} MB`,{size:9,color:muted});answer('Description (optional)',a.description||'No description provided.');});
 }else{
  heading(pendingOffer?'Your coaching offer':'Fitness coaching contract',true);if(pendingOffer)text('PROVIDER ACCEPTANCE PENDING. Your offer can be withdrawn free before acceptance. It expires without charge if the provider does not accept by email within seven calendar days of receipt.',{font:bold});
  text(`Client: ${identity.name}`,{font:bold});text([identity.street,[identity.postcode,identity.city].join(' '),identity.country,identity.email,'Telephone: '+identity.phone,identity.whatsappSame===false?'WhatsApp: '+identity.whatsappPhone:'WhatsApp: same as telephone','Coaching language: '+(LANGUAGES.find(language=>language.code===(identity.coachingLanguage||'en'))?.name||'English')].join('\n'));
  text('Service provider: Milan Grubor Coaching\nLegal provider: Igor Grubor (sole trader)\n'+[snapshot.provider.street,snapshot.provider.postcodeCity,'Germany',snapshot.provider.email,snapshot.provider.phone,snapshot.provider.vatId?'VAT ID: '+snapshot.provider.vatId:null].filter(Boolean).join('\n'));
  text(`Coaching start: ${snapshot.startDate}\nPrice: ${offerText(offer)}. Initial total: ${money(snapshot.paymentExempt?0:parts.total)}. VAT exempt under § 19 UStG.`,{font:bold});
  text('Payment: '+(snapshot.paymentExempt?paymentExemptionCopy('en').contractNotice:['stripe','stripe_only'].includes(snapshot.paymentSystem)?'Stripe Checkout: SEPA Direct Debit (recommended), or automatic card payments including Apple Pay and Google Pay where supported. All payments are in euros.':data.paymentRoute==='sepa'?'SEPA Core Direct Debit, subject to a separate AES-signed mandate.':'Stripe recurring card payments. Only for clients without an eligible SEPA account.'));
  if(snapshot.sepaExceptionReason)text('Provider-verified SEPA exception: '+snapshot.sepaExceptionReason);
  for(const section of snapshot.sections){
   const paragraphs=section.paragraphs.map(p=>contractText(p,snapshot,{...identity,concludedAt:snapshot.formation==='provider_acceptance_v1'?'[When the provider’s acceptance email reaches the Client]':data.minor?(concludedAt?new Date(concludedAt).toISOString():'[Pending guardian approval]'):new Date(createdAt).toISOString()}).replace(/\[Only possible on paper\]/g,'________________'));
   if(section.title==='Model withdrawal form')keepTogether([[section.title,{font:serif,size:18,gap:12}],...paragraphs.map(p=>[p])],12);
   heading(section.title);for(const p of paragraphs)text(p);
  }
  heading('Online acceptance and separate choices');
  for(const consent of snapshot.consents||CONSENTS)text((data.consents[consent.id]?'[X] ':'[ ] ')+consent.label);
  if(data.stripeRecurringConsent)text('[X] I agree to authorise recurring payments through Stripe Checkout at '+offerText(offer)+', beginning on '+snapshot.startDate+', until cancelled under this contract. The initial payment includes '+money(parts.assessment)+' assessment and starting plan.');
  text('Supplying media is voluntary. Nudity and sexualised content are excluded. Consent may be withdrawn by email or WhatsApp without affecting earlier lawful processing. No advertising or publication is authorised.');
  const recordHeading=snapshot.formation==='provider_acceptance_v1'?'Offer and acceptance record':'Acceptance record',acceptance=[[snapshot.formation==='provider_acceptance_v1'?'Client offer':'Client acceptance',`${identity.name} — ${identity.email}\n${new Date(createdAt).toISOString()}\nSubmission ${submissionId}`]];
  if(snapshot.formation!=='provider_acceptance_v1'&&Number.isFinite(snapshot.approvedAt))acceptance.push(['Provider approval',`${snapshot.approvedBy}\n${new Date(snapshot.approvedAt).toISOString()}\nApproved contract version ${snapshot.version}`]);
  if(providerApproval)acceptance.push(['Provider acceptance declaration',providerApproval.by+' — '+new Date(providerApproval.at).toISOString()+'\nThis declaration takes effect when the acceptance email and attached contract reach the Client.']);
  for(const a of approvals)acceptance.push(['Guardian approval',`${a.name} — ${a.email}\nAuthority: ${a.authority}\nApproved ${new Date(a.at).toISOString()}`]);
  const pendingGuardian=data.minor&&approvals.length===0?'PENDING: required guardian approval. Coaching must not begin until all required approvals and authority checks are complete.':null;
  const version=['Contract version and SHA-256',`${snapshot.version}\n${snapshot.hash}`],recordNote=data.paymentRoute==='bank_transfer'?'Online checkbox acceptance is recorded here. Bank Transfer payments are confirmed manually; no automatic debit is made. This PDF does not claim an advanced or qualified electronic signature.':'Online checkbox acceptance is recorded here. This PDF does not claim an advanced or qualified electronic signature. Payment authorisation and any required direct-debit mandate are recorded by Stripe Checkout.';
  const answerRows=([label,value])=>[[label,{font:bold,size:10.1,gap:3}],[value,{gap:12}]];
  keepTogether([[recordHeading,{font:serif,size:18,gap:12}],...acceptance.flatMap(answerRows),...(pendingGuardian?[[pendingGuardian,{font:bold}]]:[]),...answerRows(version),[recordNote,{size:9}]],12);
  heading(recordHeading);for(const [label,value]of acceptance)answer(label,value);
  if(pendingGuardian)text(pendingGuardian,{font:bold});answer(...version);text(recordNote,{size:9,color:muted});
 }
 pages.forEach((p,index)=>{
  p.drawLine({start:{x:margin,y:42},end:{x:width-margin,y:42},thickness:.5,color:line});
  p.drawText(kind==='questionnaire'?'Onboarding questionnaire':kind==='mandate'?'SEPA mandate':'Fitness coaching contract',{x:margin,y:28,font:body,size:8,color:muted});
  const counter=`${index+1} / ${pages.length}`;p.drawText(counter,{x:width-margin-body.widthOfTextAtSize(counter,8),y:28,font:body,size:8,color:muted});
 });
 return pdf.save();
}
