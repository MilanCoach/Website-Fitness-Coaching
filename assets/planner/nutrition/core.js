import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './locale.js';
import {localeFor} from '../../i18n/core.js';
import {clone,uid,normaliseMeal,normaliseSupplement,normaliseNoteEdits,nutrition,grams,nutrientFactor,selectedIngredient,diaryTotals,dateRange,NUTRIENTS} from '../model.js';
import {localDay} from '../home-model.js';
import {planTemplates,templateFor,templateForDate,planDay} from './day-templates.js';
export {localDay};
export const zone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
export const shiftDay=(date,days)=>{const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+days);return localDay(d);};
export const monthBounds=month=>{const [y,m]=month.split('-').map(Number);return {start:localDay(new Date(y,m-1,1)),end:localDay(new Date(y,m,0))};};
export const shiftMonth=(month,delta)=>{const [y,m]=month.split('-').map(Number);return localDay(new Date(y,m-1+delta,1)).slice(0,7);};
export const formatDay=(date,language='en',options={weekday:'long',day:'numeric',month:'long'})=>new Intl.DateTimeFormat(localeFor(language),options).format(new Date(date+'T12:00:00'));
export function foodFingerprint(meals){return JSON.stringify((meals||[]).flatMap(meal=>(meal.ingredients||[]).map(selectedIngredient)).map(row=>({id:row.food.id||row.food.name,factor:Math.round(nutrientFactor(row)*1e9)/1e9,nutrients:row.food.nutrients})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));}
export function sameNutrition(a,b){const x=nutrition(a||[]),y=nutrition(b||[]);return Object.keys(NUTRIENTS).every(key=>x[key].partial===y[key].partial&&x[key].unknown===y[key].unknown&&x[key].trace===y[key].trace&&x[key].estimated===y[key].estimated&&(x[key].value===y[key].value||x[key].value!==null&&y[key].value!==null&&Math.abs(x[key].value-y[key].value)<1e-7)&&Math.abs(x[key].upperBound-y[key].upperBound)<1e-7);}
export const mealForCopy=meal=>({...clone(meal),id:uid(),copiedFrom:meal.copiedFrom||meal.id,ingredients:meal.ingredients.map(item=>({...clone(item),id:uid(),copiedFrom:item.copiedFrom||item.id}))});
export function upgradeDay(value,baseline=null){
 const day=clone(value),base=day.baseline||baseline,template=templateFor(base?.plan,day.source?.templateId||day.assignedTemplateId||templateForDate(base?.plan,day.date).id),prescribed=base?planDay(base.plan,template.id):null;
 if(day.nutritionVersion!==2){const existing=(day.meals||[]).some(row=>row.ingredients?.length);day.foodConfirmed=!!day.complete||existing&&day.meals.every(row=>row.logged!==false);day.source={type:existing?'diary':base?.plan?.mode==='meal-plan'?'coach':'diary',id:base?.id||day.planId||null,title:base?.plan?.title||_mgText("No meal plan"),templateId:template.id};day.meals=existing?day.meals||[]:clone(base?.plan?.mode==='meal-plan'?prescribed.meals:[]);day.supplementEntries=clone(prescribed?.supplementItems||[]).filter(row=>!row.weekdays||row.weekdays.includes(new Date((day.scheduleDate||day.date)+'T12:00:00').getDay())).map(row=>({...row,origin:'coach',coachVersion:base.id,taken:false}));}
 day.source??={type:'diary',id:null,title:_mgText("No meal plan")};day.source.templateId||=template.id;day.assignedTemplateId||=template.id;if(day.planNotes===undefined)day.planNotes=prescribed?.instructions||'';
 day.nutritionVersion=2;day.baseline=base?clone(base):null;day.noteEdits=normaliseNoteEdits(day.noteEdits);day.foodConfirmed=day.foodConfirmed===true;day.complete=day.foodConfirmed;day.revision||=0;day.meals||=[];day.supplementEntries||=[];
 for(const meal of day.meals){meal.originalName||=meal.name;if(day.source?.type==='coach')meal.coachVersion||=day.source.id;}
 return day;
}
export function goalsFor(day){const source=day.prescribed?.plan||day.baseline?.plan,prescribed=source?planDay(source,day.source?.templateId||day.assignedTemplateId):null,totals=prescribed?.mode==='meal-plan'?nutrition(prescribed.meals):null,multi=planTemplates(source).length>1;return Object.fromEntries(['kcal','protein','carbs','fat','fibre'].map(key=>[key,!multi&&Number.isFinite((day.prescribed?.plan?.targets||day.targets)?.[key])?(day.prescribed?.plan?.targets||day.targets)[key]:totals?.[key]?.value!==null&&!totals?.[key]?.partial?totals?.[key]?.value??null:null]));}
export const dayMeals=(day,{recorded=false}={})=>[...(recorded&&!day.foodConfirmed?[]:day.meals||[]),...(day.supplementEntries?.some(row=>row.taken)?[{id:'supplements',name:'Supplements',supplement:true,ingredients:day.supplementEntries.filter(row=>row.taken)}]:[])];
export const dayTotals=(day,options)=>nutrition(dayMeals(day,options));
export const hasRecordedIntake=day=>!!day&&(day.nutritionVersion===2?day.foodConfirmed&&(day.meals||[]).some(meal=>meal.ingredients.some(row=>nutrientFactor(selectedIngredient(row))>0))||(day.supplementEntries||[]).some(row=>row.taken&&nutrientFactor(row)>0):(day.meals||[]).some(row=>row.logged&&row.ingredients.length));
export function monthSummary(days){const recorded=days.map(row=>row.day||row).filter(hasRecordedIntake),totals={};for(const key of Object.keys(NUTRIENTS)){const parts=recorded.map(day=>diaryTotals(day)[key]);totals[key]={value:parts.some(t=>t.value!==null)?parts.reduce((sum,t)=>sum+(t.value||0),0):null,known:parts.reduce((sum,t)=>sum+t.known,0),unknown:parts.reduce((sum,t)=>sum+t.unknown,0),partial:parts.some(t=>t.partial),bounded:parts.reduce((sum,t)=>sum+t.bounded,0),upperBound:parts.reduce((sum,t)=>sum+t.upperBound,0),trace:parts.reduce((sum,t)=>sum+(t.trace||0),0),estimated:parts.reduce((sum,t)=>sum+(t.estimated||0),0)};}return {days:recorded.length,totals};}
export function applyTemplate(day,version,type='coach',templateId=null){
 const next=clone(day),template=templateFor(version?.plan,templateId||templateForDate(version?.plan,day.date).id),plan=planDay(version?.plan,template.id);
 next.meals=clone(plan?.meals||[]).map(meal=>({...meal,originalName:meal.originalName||meal.name,...(type==='coach'?{coachVersion:version.id}:{})}));next.source={type,id:version?.id||null,title:plan?.title||_mgText("No meal plan"),templateId:template.id,revision:Number.isSafeInteger(version.revision)?version.revision:null};next.assignedTemplateId=template.id;next.prescribed=version.id===day.baseline?.id?null:clone(version);next.supplementEntries=clone(plan.supplementItems||[]).filter(row=>!row.weekdays||row.weekdays.includes(new Date(day.date+'T12:00:00').getDay())).map(row=>({...row,origin:type,taken:false}));next.noteEdits=clone(plan?.noteEdits||{});next.planNotes=plan?.instructions||'';next.foodConfirmed=false;next.complete=false;
 return next;
}
export function validDay(input,previous){
 dateRange(input.date,input.date);if(input.date!==previous.date)throw new Error(_mgText("Diary date changed."));
 if(!Array.isArray(input.meals)||input.meals.length>50)throw new Error(_mgText("Use at most 50 meals per day."));
 const day=upgradeDay(previous),next={...day,nutritionVersion:2,meals:input.meals.map(normaliseMeal),source:{type:['coach','personal','diary'].includes(input.source?.type)?input.source.type:'diary',id:typeof input.source?.id==='string'?input.source.id.slice(0,160):null,title:String(input.source?.title||_mgText("No meal plan")).slice(0,200),templateId:String(input.source?.templateId||day.source?.templateId||'default').slice(0,100),revision:Number.isSafeInteger(input.source?.revision)&&input.source.revision>=0?input.source.revision:null},noteEdits:normaliseNoteEdits(input.noteEdits),planNotes:String(input.planNotes??day.planNotes??'').slice(0,40000),readPlanNoteVersion:String(input.readPlanNoteVersion||'').slice(0,160)};
 if(!Array.isArray(input.supplementEntries)||input.supplementEntries.length>50)throw new Error(_mgText("Use at most 50 supplements."));next.supplementEntries=input.supplementEntries.map(normaliseSupplement);next.assignedTemplateId=String(input.assignedTemplateId||day.assignedTemplateId||next.source.templateId).slice(0,100);
 // A client may explicitly confirm the current intake. Changing food invalidates the old confirmation.
 next.foodConfirmed=input.foodConfirmed===true&&(input.confirmIntake===true||day.foodConfirmed&&foodFingerprint(day.meals)===foodFingerprint(next.meals));next.complete=next.foodConfirmed;delete next.confirmIntake;
 const ids=[...next.meals.map(row=>row.id),...next.meals.flatMap(row=>row.ingredients.map(item=>item.id)),...next.supplementEntries.map(row=>row.id)];if(new Set(ids).size!==ids.length)throw new Error(_mgText("Duplicate diary identifiers."));
 return next;
}
export function selectedMeals(source,selections,{entireDay=false}={}){return (source.meals||[]).map(meal=>{const chosen=meal.ingredients.filter(row=>selections.has(row.id));return chosen.length||entireDay?{...clone(meal),ingredients:clone(chosen),completeMeal:chosen.length===meal.ingredients.length}:null;}).filter(Boolean);}
export function projectCopy(destination,meals,{strategy='separate',mealId=null,mapping={},entireDay=false,source=null}={}){
 try{
  if(!meals.length)return null;const day=clone(destination),changes=[];
  for(const [index,entry]of meals.entries()){
   const copied=mealForCopy(entry);delete copied.completeMeal;
   if(!entry.completeMeal){copied.instructions='';copied.notes={coach:'',client:''};delete copied.noteEdits;delete copied.coachVersion;delete copied.originalName;}
   let target=strategy==='one'?day.meals.find(row=>row.id===mealId):strategy==='corresponding'?day.meals.find(row=>row.id===(mapping[entry.id]??day.meals[index]?.id)):null;
   if(strategy==='one'&&!target)return null;
   const before=target?nutrition([target]):null;
   if(target){target.ingredients.push(...copied.ingredients);if(entry.completeMeal){target.copiedMeals??=[];target.copiedMeals.push({id:entry.id,name:entry.name,originalName:entry.originalName,coachVersion:entry.coachVersion,instructions:entry.instructions,notes:clone(entry.notes),noteEdits:clone(entry.noteEdits||{})},...(clone(entry.copiedMeals||[])));}}else{target=copied;day.meals.push(target);}
   changes.push({meal:target,before,after:nutrition([target]),ingredients:copied.ingredients.length,newMeal:!before});
  }
  if(day.meals.length>50||day.meals.some(meal=>meal.ingredients.length>100))return null;
  day.meals=day.meals.map(normaliseMeal);if(entireDay&&source){day.planNotes=String(source.planNotes??source.instructions??'');day.noteEdits=clone(source.noteEdits||{});}
  day.foodConfirmed=false;day.complete=false;return {day,changes,before:dayTotals(destination),after:dayTotals(day)};
 }catch{return null;}
}
export function setNote(item,key,text,original,version){item.noteEdits??={};const before=item.noteEdits[key];item.noteEdits[key]={value:text,original:before?.original??original,originalVersion:before?.originalVersion??version??'',updatedAt:Date.now(),history:[...(before?.history||[]),{value:before?.value??original,at:before?.updatedAt||Date.now()}].slice(-30)};}
export const noteValue=(item,key,original='')=>item.noteEdits?.[key]?.value??original;
export const noteModified=(item,key,original='')=>noteValue(item,key,original)!==(item.noteEdits?.[key]?.original??original);
export const mealPreparation=meal=>[meal.instructions,...(meal.copiedMeals||[]).map(row=>{const content=noteValue(row,'preparation',row.instructions);return content?row.name+'\n'+content:'';})].filter(Boolean).join('\n\n');
export const mealNotes=meal=>[[meal.notes?.coach,meal.notes?.client].filter(Boolean).join('\n'),...(meal.copiedMeals||[]).map(row=>{const content=noteValue(row,'notes',[row.notes?.coach,row.notes?.client].filter(Boolean).join('\n'));return content?row.name+'\n'+content:'';})].filter(Boolean).join('\n\n');
export function endOfZonedDay(date,timeZone='UTC'){
 dateRange(date,date);const end=Date.parse(shiftDay(date,1)+'T00:00:00Z');let guess=end;try{for(let i=0;i<4;i++){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(guess)).map(row=>[row.type,row.value]));const asUTC=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second);const next=end-(asUTC-guess);if(next===guess)break;guess=next;}}catch{throw new Error(_mgText("Invalid time zone."));}return guess-1;
}
