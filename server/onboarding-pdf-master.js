import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {QUESTIONNAIRE_SECTIONS,CONSENTS,LANGUAGES,ageOn} from '../assets/onboarding/schema.js';
import {normaliseQuestionnaireAnswers,isYes} from '../assets/onboarding/questionnaire-state.js';
import {normaliseOffer,feeForPeriod} from '../assets/coaching/billing-rules.js';
import {contractText} from '../assets/onboarding/text.js';

const has=value=>value!==undefined&&value!==null&&value!=='';
const labels={under1:'Under 1 year','1to2':'1-2 years','3to4':'3-4 years','5plus':'5+ years',M:'Male',F:'Female',gym:'Gym',home:'Home',other:'Other',none:'No particular diet',vegetarian:'Vegetarian',vegan:'Vegan',targets:'Macro and calorie targets',meals:'Defined meals',swaps:'Meals with swappable ingredients',prep:'Meal prep',unsure:'Not sure yet',stove:'Stove / hob',oven:'Oven',microwave:'Microwave',airfryer:'Air fryer',blender:'Blender',up:'Going up',down:'Going down',stable:'Roughly stable',yes:'Yes',no:'No'};
const filenames=files=>files.map(file=>file.original_name||file.originalName||file.name).filter(Boolean).join('\n');
export function questionnaireDocumentModel({snapshot={},data={},createdAt,attachments=[]}){
 const answers=normaliseQuestionnaireAnswers(data.answers),identity=data.identity||{},groups=snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS;
 const sections=groups.map(section=>{
  const rows=[];
  for(const field of section.fields){
   if(['conditions','allergies','medications','otherDiet','noSessionPreference','unlimitedTime','unlimitedDays'].includes(field.id))continue;
   if(field.id==='gym'&&!answers.trainingLocation?.includes('gym')||field.id==='elsewhere'&&!answers.trainingLocation?.includes('other'))continue;
   let value=answers[field.id],options=field.options?.map(value=>({value,label:labels[value]||value})),selected=Array.isArray(value)?value:has(value)?[value]:[];
   let label=field.id==='calories'?'Current calories':field.label;
   if(field.id==='age'){const age=ageOn(identity.birthDate,createdAt);value=has(answers.age)?answers.age:Number.isFinite(age)?age:undefined;}
   if(field.id==='discussHealth'){options=[{value:true,label:field.label}];selected=value===true?[true]:[];value=value===true?'Discuss privately':undefined;}
   if(['conditionsYes','allergiesYes','medicationsYes'].includes(field.id)){
    value=answers.discussHealth===true?'Discuss privately':undefined;
    const key={conditionsYes:'conditions',allergiesYes:'allergies',medicationsYes:'medications'}[field.id];
    if(isYes(answers[field.id])&&has(answers[key]))value=answers[key];
   }
   if(field.id==='heightCm')value=has(value)?answers.heightUnit==='ft-in'&&has(answers.heightFeet)?answers.heightFeet+' ft'+(has(answers.heightInches)?' '+answers.heightInches+' in':''):value+' cm':undefined;
   if(field.id==='weightKg')value=has(value)?answers.weightUnit==='lb'&&has(answers.weightLb)?answers.weightLb+' lb':value+' kg':undefined;
   if(field.id==='sessions'){options=[{value:true,label:'No preference'}];selected=answers.noSessionPreference===true?[true]:[];value=answers.noSessionPreference===true?undefined:value;}
   if(field.id==='sessionMinutes'){options=[{value:true,label:'No time limit'}];selected=answers.unlimitedTime===true?[true]:[];value=answers.unlimitedTime===true?undefined:has(value)?value+' minutes':undefined;}
   if(field.id==='calories')value=has(value)?value+' kcal/day':undefined;
   if(field.id==='diet')value=answers.diet==='other'?answers.otherDiet:undefined;
   if(options&&selected.length&&value===answers[field.id])value=undefined;
   rows.push({id:field.id,label,options,selected,value,unanswered:!has(value)&&(!options||!selected.length)});
   if(field.id==='routine')rows.push({id:'trainingFiles',label:'Current plan / filenames',value:filenames(attachments.filter(file=>/training|current.plan/i.test(file.group||''))),unanswered:!attachments.some(file=>/training|current.plan/i.test(file.group||''))});
  }
  if(section.id==='finish'){rows.push({id:'otherFiles',label:'Other files provided',value:filenames(attachments.filter(file=>!/training|current.plan/i.test(file.group||''))),unanswered:!attachments.some(file=>!/training|current.plan/i.test(file.group||''))});rows.push({id:'accurate',label:'I confirm this information is accurate to the best of my knowledge.',options:[{value:true,label:'Confirmed'}],selected:data.accurate===true?[true]:[],unanswered:data.accurate!==true});}
  return {id:section.id,title:section.id==='finish'?'Anything else?':section.title,rows};
 });
 return {identity,sections};
}

export async function makeMasterPDF(input){
 const {env,origin,kind,snapshot,data,createdAt,submissionId,providerApproval,concludedAt,attachments=[]}=input;
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);const fonts={};
 for(const [name,file]of Object.entries(kind==='questionnaire'?{sans:'sans.ttf',sansBold:'sans-bold.ttf',garamond:'garamond.ttf',garamondBold:'garamond-bold.ttf'}:{sans:'sans.ttf',sansBold:'sans-bold.ttf',serif:'serif.ttf'})){
  const response=await env.ASSETS.fetch(new Request(new URL('/assets/onboarding/fonts/'+file,origin)));if(!response.ok)throw new Error('Document font unavailable');fonts[name]=await pdf.embedFont(await response.arrayBuffer(),{subset:false,features:{liga:false,clig:false,rlig:false}});
 }
 const W=595.28,H=841.89,M=57,U=W-2*M,bottom=62,black=rgb(0,0,0),gray=rgb(.35,.35,.35),rule=rgb(.55,.55,.55),questionnaire=kind==='questionnaire';
 const body=questionnaire?fonts.sans:fonts.serif,bodySize=questionnaire?10.5:12,lineHeight=questionnaire?14:15;let page,y;const pages=[];
 const clean=value=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/\t/g,' ');
 function wrap(value,font,size,width=U){const lines=[];for(const paragraph of clean(value).split('\n')){let line='';for(const word of paragraph.split(/\s+/)){const trial=line?line+' '+word:word;if(font.widthOfTextAtSize(trial,size)<=width){line=trial;continue;}if(line)lines.push(line);line='';for(const ch of word){if(font.widthOfTextAtSize(line+ch,size)>width){lines.push(line);line='';}line+=ch;}}lines.push(line);}return lines;}
 function draw(value,x,at,{font=body,size=bodySize,color=black}={}){page.drawText(clean(value),{x,y:at,font,size,color});}
 function newPage(){page=pdf.addPage([W,H]);pages.push(page);y=H-62;if(questionnaire){draw('Milan Grubor Coaching',M,H-30,{font:fonts.garamond,size:16});draw('ONBOARDING QUESTIONNAIRE',W-M-fonts.sans.widthOfTextAtSize('ONBOARDING QUESTIONNAIRE',8),H-30,{font:fonts.sans,size:8});page.drawLine({start:{x:M,y:H-46},end:{x:W-M,y:H-46},thickness:.5,color:rule});}else if(pages.length>1){draw('FITNESS COACHING CONTRACT',M,H-27,{font:fonts.sans,size:8});const name='Milan Grubor Coaching';draw(name,W-M-fonts.sans.widthOfTextAtSize(name,8),H-27,{font:fonts.sans,size:8});}}
 function ensure(space){if(!page||y-space<bottom)newPage();}
 function text(value,{font=body,size=bodySize,width=U,x=M,gap=9,leading=lineHeight,color=black}={}){const lines=wrap(value,font,size,width);ensure(Math.min(lines.length,2)*leading+gap);for(const line of lines){ensure(leading);draw(line,x,y,{font,size,color});y-=leading;}y-=gap;}
 function heading(value,{large=false,center=false}={}){ensure(large?90:65);y-=large?6:18;const font=questionnaire?fonts.garamondBold:fonts.sansBold,size=large?(questionnaire?27:16):questionnaire?17:11;const lines=wrap(value,font,size);for(const line of lines){draw(line,center?M+(U-font.widthOfTextAtSize(line,size))/2:M,y,{font,size});y-=size*1.25;}if(questionnaire&&!large){page.drawLine({start:{x:M,y:y+3},end:{x:W-M,y:y+3},thickness:.5,color:rule});}y-=large?14:10;}
 function choices(options,selected=[]){let x=M;ensure(25);for(const option of options){const label=option.label,width=fonts.sans.widthOfTextAtSize(label,10.5)+22;if(x+width>W-M){x=M;y-=18;ensure(24);}page.drawRectangle({x,y:y-1,width:7,height:7,borderWidth:.6,borderColor:black});if(selected.includes(option.value)){page.drawLine({start:{x:x+1,y},end:{x:x+6,y:y+5},thickness:1,color:black});page.drawLine({start:{x:x+1,y:y+5},end:{x:x+6,y},thickness:1,color:black});}draw(label,x+12,y-1,{font:fonts.sans,size:10.5});x+=width;}y-=20;}
 function answer(row){if(row.id==='discussHealth'){choices(row.options,row.selected);return;}ensure(row.options?58:42);text(row.label,{font:fonts.sansBold,size:10.2,gap:5,leading:13});if(row.options)choices(row.options,row.selected);if(has(row.value))text(row.value,{gap:14});else if(row.unanswered)text('Not answered',{color:gray,gap:14});else y-=7;}
 const accepted=!!providerApproval||!!concludedAt,identity=data.identity||data,language=LANGUAGES.find(row=>row.code===(identity.coachingLanguage||'en'))?.name||'English';
 pdf.setTitle(questionnaire?'Onboarding questionnaire':kind==='withdrawal'?'Withdrawal form':accepted?'Fitness coaching contract':'Fitness coaching offer');pdf.setAuthor('Milan Grubor Coaching');pdf.setCreationDate(new Date(createdAt));pdf.setModificationDate(new Date(concludedAt||providerApproval?.at||createdAt));pdf.setSubject(questionnaire?'Completed questionnaire':accepted?'Accepted contract':'Offer awaiting provider acceptance');pdf.setKeywords([snapshot.version||'',submissionId||'',providerApproval?JSON.stringify(providerApproval):'',snapshot.hash||''].filter(Boolean));
 newPage();
 if(questionnaire){
  const model=questionnaireDocumentModel(input);heading('Onboarding questionnaire',{large:true,center:true});
  const pair=(left,right)=>{const columns=[left,right].map(([label,value])=>wrap(label+': '+(has(value)?value:'Not answered'),fonts.sans,10.5,U/2-14)),count=Math.max(...columns.map(lines=>lines.length));ensure(count*14+12);for(const [i,lines]of columns.entries())for(const [j,line]of lines.entries())draw(line,M+i*(U/2+8),y-j*14,{font:fonts.sans,size:10.5});y-=count*14+9;};
  pair(['Name',identity.name],['Completed on',new Date(createdAt).toISOString().slice(0,10)]);pair(['Email',identity.email],['WhatsApp',identity.whatsappPhone||identity.phone]);
  y-=10;for(const section of model.sections){heading(section.title);for(let i=0;i<section.rows.length;i++){const row=section.rows[i],next=section.rows[i+1];if(row.id==='heightCm'&&next?.id==='weightKg'){pair([row.label,row.value],[next.label,next.value]);i++;}else if(row.id==='age'&&next?.id==='sex'){ensure(35);draw('Age: '+(has(row.value)?row.value:'Not answered'),M,y,{font:fonts.sans,size:10.5});let x=M+U/2+8;draw('Sex:',x,y,{font:fonts.sans,size:10.5});x+=28;for(const option of next.options){page.drawRectangle({x,y:y-1,width:7,height:7,borderWidth:.6,borderColor:black});if(next.selected.includes(option.value)){page.drawLine({start:{x:x+1,y},end:{x:x+6,y:y+5},thickness:1,color:black});page.drawLine({start:{x:x+1,y:y+5},end:{x:x+6,y},thickness:1,color:black});}draw(option.label,x+12,y-1,{font:fonts.sans,size:10.5});x+=fonts.sans.widthOfTextAtSize(option.label,10.5)+22;}y-=25;i++;}else answer(row);}}
 }else if(kind==='withdrawal'){
  heading('Withdrawal form',{large:true,center:true});text('To: Milan Grubor Coaching, Igor Grubor\n'+(snapshot.provider.email||'milan@milangrubor.com'));text('I withdraw from my fitness coaching contract.');text('Name: '+(identity.name||'________________________'));text('Address: '+([identity.street,identity.postcode,identity.city,identity.country].filter(Boolean).join(', ')||'________________________'));signature();
 }else{
  const offer=normaliseOffer(snapshot.offer||{monthlyMinor:snapshot.monthlyFee||20000}),money=value=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR',currencyDisplay:'code'}).format(value/100);
  heading(accepted?'FITNESS COACHING CONTRACT':'FITNESS COACHING OFFER',{large:true,center:true});
  for(const row of ['Client: '+identity.name,identity.street,[identity.postcode,identity.city].filter(Boolean).join(' '),identity.country,'Email: '+identity.email,'Telephone: '+identity.phone,'WhatsApp: '+(identity.whatsappPhone||identity.phone),'Coaching language: '+language,'Coaching start: '+snapshot.startDate])text(row,{gap:1});
  y-=20;for(const row of ['Service provider: Milan Grubor Coaching','Legal provider: Igor Grubor (sole trader)',snapshot.provider.street,snapshot.provider.postcodeCity+', Germany','Email: '+snapshot.provider.email,'Telephone: '+snapshot.provider.phone,'VAT ID: '+snapshot.provider.vatId]){
   for(const line of wrap(row,body,12)){ensure(15);draw(line,W-M-body.widthOfTextAtSize(line,12),y);y-=15;}
  }
  const purpose=snapshot.sections[0];heading(purpose.title,{center:true});for(const paragraph of purpose.paragraphs)text(contractText(paragraph,snapshot,identity));
  newPage();heading(snapshot.sections[1].title,{large:true,center:true});const points=snapshot.sections[1].paragraphs;
  for(let i=0;i<points.length;i+=2){heading((i/2+1)+' '+points[i],{center:true});text(contractText(points[i+1],snapshot,identity));if(i===4)y-=10;}
  y-=24;ensure(100);const cols=[['Price',money(snapshot.paymentExempt?0:feeForPeriod(offer,0)),'VAT exempt'],['Reply deadline',(snapshot.responseHours||48)+' hours','Usually sooner'],['Billing cycle',offer.billingCycleDays===30?'30 days':'1 month','Ongoing']];
  for(const [i,col]of cols.entries()){const x=M+U/3*i;for(const [j,label]of col.entries()){const font=j===0?fonts.sansBold:fonts.sans,size=j===1?15:10.5;draw(label,x+(U/3-font.widthOfTextAtSize(label,size))/2,y-j*23,{font,size});}}y-=90;
  newPage();
  for(const section of snapshot.sections.slice(2)){
   if(section.title==='What you need to know')continue;
   const withdrawal=/^(?:Model )?withdrawal form$/i.test(section.title);if(withdrawal)ensure(170);
   heading(withdrawal?'Withdrawal form':section.title,{center:true});
   for(const paragraph of section.paragraphs){if(withdrawal&&/signature|Date/i.test(paragraph)){signature();continue;}text(contractText(paragraph,snapshot,identity));}
  }
  const choicesList=snapshot.consents||CONSENTS;const height=choicesList.reduce((sum,c)=>sum+wrap(contractText(c.label,snapshot,identity),body,11,U-18).length*14+13,45);ensure(Math.min(height,H-130));heading('Acceptance and consent',{large:true,center:true});
  for(const consent of choicesList){const copy=contractText(consent.label,snapshot,identity),lines=wrap(copy,body,11,U-18);ensure(Math.min(lines.length,2)*14+15);page.drawRectangle({x:M,y:y-2,width:8,height:8,borderColor:black,borderWidth:.7});if(data.consents?.[consent.id]){page.drawLine({start:{x:M+1,y:y-1},end:{x:M+7,y:y+5},thickness:1,color:black});page.drawLine({start:{x:M+1,y:y+5},end:{x:M+7,y:y-1},thickness:1,color:black});}text(copy,{x:M+18,width:U-18,size:11,leading:14,gap:13});}
 }
 function signature(){ensure(70);y-=30;draw('Signature (paper only): ________________________',M,y);draw('Date: ______________',W-M-body.widthOfTextAtSize('Date: ______________',12),y);y-=30;}
 for(const [i,p]of pages.entries()){
  const left=questionnaire?'milangrubor.com':kind==='withdrawal'?'Withdrawal form':'Fitness Coaching '+(accepted?'Contract':'Offer')+' | '+new Date(createdAt).toISOString().slice(0,10),counter=questionnaire?'Page '+(i+1)+' of '+pages.length:(i+1)+' / '+pages.length;
  if(questionnaire)p.drawLine({start:{x:M,y:42},end:{x:W-M,y:42},thickness:.5,color:rule});
  p.drawText(left,{x:M,y:28,font:fonts.sans,size:8,color:gray});p.drawText(counter,{x:W-M-fonts.sans.widthOfTextAtSize(counter,9),y:28,font:fonts.sans,size:9,color:gray});
 }
 return pdf.save();
}
