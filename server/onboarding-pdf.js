import {makeMasterPDF} from './onboarding-pdf-master.js';
import {normaliseOffer,feeForPeriod,firstInvoiceParts,offerText} from '../assets/coaching/billing-rules.js';
import {makeCheckinPDF} from './checkin-pdf.js';
import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {LANGUAGES,CONSENTS,QUESTIONNAIRE_SECTIONS} from '../assets/onboarding/schema.js';
import {contractText} from '../assets/onboarding/text.js';
import {makePDF as makeFlowPDF} from './onboarding-pdf-flow.js';
export {contractText};
const ink=rgb(0,0,0),gray=rgb(.35,.35,.35),rule=rgb(.7,.7,.7);
const clean=value=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').trim();
const date=value=>value?new Date(value).toISOString().replace('T',' ').replace('.000Z',' UTC'):'Pending';
const country=code=>{try{return new Intl.DisplayNames(['en'],{type:'region'}).of(code);}catch{return code;}};
export async function makePDF(input){
 if(input.kind==='questionnaire'||input.kind==='withdrawal'||input.kind==='contract'&&input.snapshot?.documentLayoutVersion==='master-2026-12-24')return makeMasterPDF(input);
 if(input.kind==='checkin')return makeCheckinPDF(input);
 if(input.kind==='withdrawal'||input.snapshot?.formation==='provider_acceptance_v1'||input.snapshot?.questionnaireSections?.some(section=>section.id==='starting'))return makeFlowPDF(input);
 const {env,origin,kind,snapshot,data,createdAt,concludedAt,submissionId,attachments=[],approvals=[]}=input;const offer=normaliseOffer(snapshot.offer||{monthlyMinor:snapshot.monthlyFee||20000}),parts=firstInvoiceParts(offer),money=value=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(value/100);
 const asset=async file=>{const response=await env.ASSETS.fetch(new Request(new URL('/assets/onboarding/'+file,origin)));if(!response.ok)throw new Error('Document asset unavailable');return response;};
 const map=await(await asset('templates/'+(kind==='questionnaire'?'questionnaire':'contract')+'-map.json')).json();
 if(kind!=='questionnaire'&&JSON.stringify(snapshot.sections)!==JSON.stringify(map.sections))return makeFlowPDF(input);
 const type=kind==='questionnaire'?'questionnaire':kind==='mandate'?'mandate':'contract';
 const pdf=await PDFDocument.load(await(await asset('templates/'+type+'.pdf')).arrayBuffer(),{updateMetadata:false});pdf.registerFontkit(fontkit);
 const load=async file=>pdf.embedFont(await(await asset('fonts/'+file)).arrayBuffer(),{subset:false,features:{liga:false,clig:false,rlig:false}});
 const [sans,sansBold]=await Promise.all(['sans.ttf','sans-bold.ttf'].map(load));
 const [serif,serifBold,garamond]=kind==='questionnaire'?[sans,sansBold,await load('garamond.ttf')]:[...await Promise.all(['serif.ttf','serif-bold.ttf'].map(load)),sans];
 const garamondBold=kind==='questionnaire'?await load('garamond-bold.ttf'):sansBold;
 const body=kind==='questionnaire'?sans:serif,bold=kind==='questionnaire'?sansBold:serifBold,base=pdf.getPages().length;
 const identity=data.identity||data,answers=data.answers||{},overflow=[],extraFields=[];
 pdf.setTitle(type==='questionnaire'?'Onboarding questionnaire':type==='mandate'?'SEPA Direct Debit Mandate':'Fitness coaching contract');pdf.setAuthor('Milan Grubor Coaching');pdf.setCreationDate(new Date(createdAt));pdf.setModificationDate(new Date(concludedAt||createdAt));
 const wrap=(value,font,size,width)=>{const lines=[];for(const paragraph of clean(value).split('\n')){let line='';for(const word of paragraph.split(/\s+/)){const trial=line?line+' '+word:word;if(font.widthOfTextAtSize(trial,size)<=width){line=trial;continue;}if(line)lines.push(line);line='';for(const char of word){if(font.widthOfTextAtSize(line+char,size)>width){lines.push(line);line='';}line+=char;}}lines.push(line);}return lines;};
 const draw=(page,text,x,top,size=10.5,font=body,color=ink)=>page.drawText(clean(text),{x,y:page.getHeight()-top-size*.92,size,font,color});
 const tick=box=>{const page=pdf.getPage(box.page),x=box.x+1.5,top=box.top+2.6,w=Math.min(box.width-2.5,7.5),h=Math.min(box.height-4,7.5),y=page.getHeight()-top;page.drawLine({start:{x,y},end:{x:x+w,y:y-h},thickness:1,color:ink});page.drawLine({start:{x:x+w,y},end:{x,y:y-h},thickness:1,color:ink});};
 const fit=(value,field,label)=>{
  const page=pdf.getPage(field.page),font=field.key==='Monthly fee'?sans:body,text=clean(value)||'Not provided';let size=field.size||12;
  while(size>9&&font.widthOfTextAtSize(text,size)>field.width)size-=.25;
  let shown=text;if(font.widthOfTextAtSize(shown,size)>field.width){shown='See additional details';size=Math.min(field.size||12,10);extraFields.push([label||field.key,text]);}
  const x=field.align==='right'?field.x+field.width-font.widthOfTextAtSize(shown,size):field.x;draw(page,shown,x,field.top,size,font);
 };
 let annexPage,annexY,continuationTitle;
 const newPage=title=>{
  continuationTitle=title.includes('Attachments')?'Attachments and progress photos — continued':kind==='questionnaire'?'Additional answers':'Acceptance record — continued';annexPage=pdf.addPage([595.304,841.89]);annexY=kind==='questionnaire'?97:100;
  if(kind==='questionnaire'){
   draw(annexPage,'Milan Grubor Coaching',57.7,19.9,16,garamond);
   draw(annexPage,'ONBOARDING QUESTIONNAIRE',398.6,24.6,8,sans);
   annexPage.drawLine({start:{x:57.7,y:794.6392},end:{x:537.7,y:794.6392},thickness:.5,color:rule});
   draw(annexPage,title,57.7,59.5,18,garamondBold);
   for(const top of [85.2007,800.6508])annexPage.drawLine({start:{x:57.7,y:841.89-top},end:{x:537.7,y:841.89-top},thickness:.5,color:rule});
  }else{const size=15;draw(annexPage,title,(595.304-sansBold.widthOfTextAtSize(title,size))/2,51.5,size,sansBold);}
  return annexPage;
 };
 const paragraph=(text,{label=false,size=kind==='questionnaire'?10.5:11,gap=7}={})=>{
  const font=label?bold:body,lines=wrap(text,font,size,480);
  if(lines.length<=3&&annexPage&&annexY+lines.length*size*1.35>775)newPage(continuationTitle);
  for(const line of lines){if(!annexPage||annexY+size*1.35>775)newPage(continuationTitle||(kind==='questionnaire'?'Additional answers':'Acceptance record — continued'));draw(annexPage,line,57.7,annexY,size,font);annexY+=size*1.35;}annexY+=gap;
 };
 const item=(label,value)=>{if(!annexPage||annexY+50>775)newPage(continuationTitle||(kind==='questionnaire'?'Additional answers':'Acceptance record — continued'));paragraph(label,{label:true,gap:3});paragraph(value);};
 if(kind==='questionnaire'){
  const values={...answers,...identity,startDate:snapshot.startDate,postcodeCity:[identity.postcode,identity.city].filter(Boolean).join(' '),country:country(identity.country),completedDate:new Date(createdAt).toISOString().slice(0,10),availableDays:answers.unlimitedDays?'Monday–Sunday':Array.isArray(answers.availableDays)&&answers.availableDays.length?answers.availableDays.join(', '):'No selection made',sessions:answers.noSessionPreference?'No preference':answers.sessions??'No selection made',sessionMinutes:answers.unlimitedTime?'No limitation':answers.sessionMinutes?answers.sessionMinutes+' minutes':'No selection made',guardianName:identity.guardianName||'Not applicable',guardianEmail:identity.guardianEmail||'Not applicable'};
  const labels=Object.fromEntries((snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS).flatMap(section=>section.fields.map(field=>[field.id,field.label])));
  for(const [id,field]of Object.entries(map.fields)){
   if(['conditions','allergies','medications'].includes(id)&&answers[id+'Yes']!=='Yes'){if(answers[id+'Yes']==='No')values[id]='Not applicable';else values[id]='No selection made';}
   let value=values[id];if(value===undefined||value==='')value=id==='otherDiet'&&answers.diet!=='Other'?'Not applicable':'Not provided';
   if(field.rows.length===1){fit(value,{...field,top:field.rows[0]},labels[id]||id);continue;}
   const lines=wrap(value,body,field.size,field.width),page=pdf.getPage(field.page),shown=lines.length<=field.rows.length?lines:[...lines.slice(0,Math.max(0,field.rows.length-1)),'Continued in Additional answers.'];
   if(shown.length===1&&body.widthOfTextAtSize(shown[0],field.size)>field.width)fit(value,{...field,top:field.rows[0]},labels[id]||id);
   else shown.forEach((line,i)=>draw(page,line,field.x,field.rows[i],field.size));
   if(lines.length>field.rows.length)overflow.push([labels[id]||id,clean(value)]);
  }
  for(const [id,boxes]of Object.entries(map.checks)){
   const value=id==='coachingLanguage'?identity.coachingLanguage||'en':id==='whatsappSame'?identity.whatsappSame!==false:id==='accurate'?data.accurate:answers[id];
   for(const box of boxes)if(Array.isArray(value)?value.includes(box.value):value===box.value)tick(box);
   if(id!=='likesCurrentPlan'&&(value===undefined||value===''||Array.isArray(value)&&value.length===0)){const pos=map.empty[id];if(pos.x)draw(pdf.getPage(pos.page),'No selection made',pos.x,pos.top,9,sans);}
   if(id==='likesCurrentPlan')draw(pdf.getPage(0),value===true?'Selected':'Not selected',340,689.9,9,sans);
  }
  draw(pdf.getPage(0),'Full Name:',57.7,199.2,10.5,sans);
  draw(pdf.getPage(1),'What is your current diet like?',57.7,491.8,11,sansBold);
  draw(pdf.getPage(1),'Any foods you’d rather avoid?',57.7,648,11,sansBold);
  draw(pdf.getPage(2),'Kitchen equipment available',57.7,96.2,11,sansBold);
  const measurement=(label,source,metric,top)=>{draw(pdf.getPage(2),label+': '+source,57.7,top,10.5,sans);if(metric)draw(pdf.getPage(2),'Metric equivalent: '+metric,298.9,top,10.5,sans);};
  measurement('Height',answers.heightCm?(answers.heightUnit==='ft-in'?`${answers.heightFeet} ft ${answers.heightInches} in`:`${answers.heightCm} cm`):'Not provided',answers.heightCm&&answers.heightUnit==='ft-in'?answers.heightCm+' cm':null,198.7);
  measurement('Current weight',answers.weightKg?(answers.weightUnit==='lb'?answers.weightLb+' lb':answers.weightKg+' kg'):'Not provided',answers.weightKg&&answers.weightUnit==='lb'?answers.weightKg+' kg':null,214.7);
  draw(pdf.getPage(2),'Sex: '+(answers.sex||'No selection made'),57.7,230.7,10.5,sans);
  if(identity.whatsappSame===false){const page=pdf.getPage(0);page.drawRectangle({x:307,y:page.getHeight()-279,width:231,height:18,color:rgb(1,1,1)});draw(page,'WhatsApp: '+identity.whatsappPhone,310,263.2,10.5,sans);}
  if(overflow.length||extraFields.length){newPage('Additional answers');for(const [label,value]of [...overflow,...extraFields])item(label,value);}
  newPage('Attachments and progress photos');
  if(!attachments.length)paragraph('No attachments were provided with this questionnaire.');
  for(const [index,file]of attachments.entries()){item(`${index+1}. Filename`,file.original_name||file.name);if(file.original_name&&file.original_name!==file.name)item('Processed filename',file.name);item('Description',file.description||'No description provided.');paragraph(`File size: ${(file.size/1024/1024).toFixed(2)} MB`);}
 }else{
  const provider=snapshot.provider,mandate=data.mandate||{},values={
   'Regular monthly fee':money(offer.monthlyMinor),'Monthly fee':money(feeForPeriod(offer,0)),'Initial payment':money(parts.total),'Assessment amount':money(parts.assessment),'First support amount':money(parts.support),'Client full name':identity.name,'Client street and house number':identity.street,'Client postcode and city':[identity.postcode,identity.city].filter(Boolean).join(' '),'Client country of residence':country(identity.country),'Client email':identity.email,'Client telephone':identity.phone,'Client full postal address':[identity.street,identity.postcode,identity.city,country(identity.country)].filter(Boolean).join(', '),'Provider full postal address':[provider.street,provider.postcodeCity,'Germany'].join(', '),'Provider street and house number':provider.street,'Provider postcode and city':provider.postcodeCity,'Agreed start date':snapshot.startDate,'Contract conclusion date':data.minor?(concludedAt?date(concludedAt):'Pending guardian approval'):date(createdAt),'Client-data backup providers, protection and deletion cycle':provider.backups,'Insurer name':provider.insurer,'Insurer postal address':provider.insurerAddress,'Insurance territorial scope':provider.insuranceScope,'SEPA creditor identifier':provider.creditorId,'Mandate reference':data.mandateReference||submissionId,'Account holder':mandate.holder,'Account street':mandate.street,'Account address':mandate.address,'Account bank':mandate.bank,'Account IBAN':mandate.iban,'Account BIC':mandate.bic||'Not required','Account email':mandate.email||identity.email,'Client acceptance record':identity.name+' — '+date(createdAt),'Provider approval record':'Milan Grubor Coaching — '+date(snapshot.approvedAt),'Guardian approval name':approvals[0]?.name||(data.minor?'Pending guardian approval':'Not applicable'),'Additional guardian approval name':approvals[1]?.name||(data.minor&&approvals[0]?.authority==='joint'?'Pending second guardian approval':'Not applicable'),'Guardian acceptance record':approvals.length?'See acceptance record':data.minor?'Pending guardian approval':'Not applicable'
  };
  for(const field of map[type].fields)fit(values[field.key],field,field.key);
  for(const box of map.contract.checks||[]){const text=box.text;
   const selected=text.includes('authority to approve alone')?approvals.some(a=>a.authority==='sole'):text.includes('Joint approval')?approvals.some(a=>a.authority==='joint'):text.includes('expressly request')?data.consents.earlyStart:text.includes('request coaching messages')?data.consents.whatsapp:text.includes('through the WhatsApp')?data.consents.whatsappHealth:text.includes('health information and health-revealing')?data.consents.health:text.includes('storing any media')?data.consents.media:false;
   if(type==='contract'&&selected)tick(box);
  }
  if(kind==='contract'){
   newPage('Online acceptance record');
   item('Client acceptance',`${identity.name}\n${identity.email}\n${date(createdAt)}\nSubmission: ${submissionId}`);
   item('Provider approval',`Milan Grubor Coaching\n${snapshot.approvedBy}\n${date(snapshot.approvedAt)}\nApproved version: ${snapshot.version}`);
   item('Agreed price schedule',offerText(offer));item('First payment',money(parts.total)+' includes '+money(parts.assessment)+' assessment and starting plan, and '+money(parts.support)+' coaching support.');item('Payment method',data.paymentRoute==='bank_transfer'?'Bank Transfer — payment is confirmed manually; no automatic debit.':data.paymentMethodPreference==='card'?'Credit / debit card — automatic payments through Stripe Checkout.':'SEPA Direct Debit — automatic payments through Stripe Checkout.');
   item('Coaching language',LANGUAGES.find(language=>language.code===(identity.coachingLanguage||'en'))?.name||'English');
   if(identity.whatsappSame===false)item('WhatsApp number',identity.whatsappPhone);
   paragraph('Recorded choices',{label:true});
   for(const consent of snapshot.consents||CONSENTS)paragraph((data.consents[consent.id]?'Selected: ':'Not selected: ')+consent.label);
   if(data.stripeRecurringConsent)paragraph('Selected: I agree to authorise recurring payments through Stripe Checkout at '+offerText(offer)+', beginning on '+snapshot.startDate+', until cancelled under this contract.');
   for(const approval of approvals)item('Guardian approval',`${approval.name} — ${approval.email}\nAuthority: ${approval.authority}\nApproved: ${date(approval.at)}`);
   if(data.minor&&!approvals.length)paragraph('Required guardian approval is pending. Coaching must not begin before all required approvals and authority checks are complete.',{label:true});
   item('Contract version and SHA-256',snapshot.version+'\n'+snapshot.hash);
   paragraph(data.paymentRoute==='bank_transfer'?'Acceptance was given online using checkboxes. Bank transfers are confirmed manually. No advanced or qualified electronic signature is claimed for this checkbox acceptance.':'Acceptance was given online using checkboxes. Payment authorisation and any required direct-debit mandate are recorded separately by Stripe Checkout. No advanced or qualified electronic signature is claimed for this checkbox acceptance.',{size:10});
  }
  if(extraFields.length){if(!annexPage)newPage('Additional details');for(const [label,value]of extraFields)item(label,value);}
 }
 const pages=pdf.getPages(),count=pages.length;
 for(const [index,page]of pages.entries()){
  if(kind==='questionnaire'){
   const counter=`Page ${index+1} of ${count}`;draw(page,counter,537.7-sans.widthOfTextAtSize(counter,10.5),806.2,10.5,sans);
   if(index>=base)draw(page,'milangrubor.com',57.7,808,8.5,sans);
  }else{
   draw(page,'Fitness Coaching Contract  |  '+snapshot.version.slice(0,10),56.8,811.5,8,sans);
   const counter=`${index+1} / ${count}`;draw(page,counter,538.6-sans.widthOfTextAtSize(counter,9),810.8,9,sans);
  }
 }
 return pdf.save();
}
