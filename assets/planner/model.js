import {nutritionText as _mgText} from './nutrition/locale.js';
import {legacyRoutine} from '../training/model.js';
import {EXTRA_NUTRIENTS} from './nutrition/nutrients.js';
// Shared immutable snapshot model. Nutrition is always based on 100 g of edible food.
export const MODEL_VERSION = 1;
export const MASS_UNITS = Object.freeze({g:1,kg:1000,mg:0.001,oz:28.349523125,lb:453.59237});
export const VOLUME_STANDARD = Object.freeze({name:'metric nutrition measure',mL:1,cup:240,tbsp:15,tsp:5});
export const NUTRIENTS = Object.freeze({...EXTRA_NUTRIENTS,
 kcal:{label:'Calories',unit:'kcal'},protein:{label:'Protein',unit:'g'},carbs:{label:'Carbohydrates',unit:'g'},fat:{label:'Fat',unit:'g'},fibre:{label:'Fibre',unit:'g'},
 calcium:{label:'Calcium',unit:'mg'},iron:{label:'Iron',unit:'mg'},magnesium:{label:'Magnesium',unit:'mg'},potassium:{label:'Potassium',unit:'mg'},vitaminD:{label:'Vitamin D',unit:'µg'},vitaminB12:{label:'Vitamin B12',unit:'µg'},
 sodium:{label:'Sodium',unit:'mg'},salt:{label:'Salt',unit:'g'},sugars:{label:'Sugars',unit:'g'},saturatedFat:{label:'Saturated fat',unit:'g'},vitaminA:{label:'Vitamin A (retinol equivalents)',unit:'µg'},vitaminC:{label:'Vitamin C',unit:'mg'},vitaminE:{label:'Vitamin E',unit:'mg'},vitaminK:{label:'Vitamin K1',unit:'µg'},thiamin:{label:'Vitamin B1',unit:'mg'},riboflavin:{label:'Vitamin B2',unit:'mg'},niacin:{label:'Vitamin B3',unit:'mg'},vitaminB6:{label:'Vitamin B6',unit:'mg'},folate:{label:'Vitamin B9',unit:'µg'},zinc:{label:'Zinc',unit:'mg'},selenium:{label:'Selenium',unit:'µg'},iodine:{label:'Iodine',unit:'µg'},phosphorus:{label:'Phosphorus',unit:'mg'},copper:{label:'Copper',unit:'mg'},manganese:{label:'Manganese',unit:'mg'},chloride:{label:'Chloride',unit:'mg'},vitaminB5:{label:'Vitamin B5',unit:'mg'},vitaminK2:{label:'Vitamin K2',unit:'µg'},retinol:{label:'Retinol',unit:'µg'},betaCarotene:{label:'Beta-carotene',unit:'µg'},vitaminD2:{label:'Vitamin D2',unit:'µg'},vitaminD3:{label:'Vitamin D3',unit:'µg'}
});
export const DEFAULT_NUTRIENTS=['calcium','iron','magnesium','potassium','vitaminD','vitaminB12'];
export const clone=value=>structuredClone(value);
export const uid=()=>crypto.randomUUID();
const text=(value,max=500)=>String(value??'').trim().slice(0,max);
const problem=(message,path)=>{throw Object.assign(new Error(message),path?{path}:{});};
export function quantity(value){
 if(typeof value==='number')return Number.isFinite(value)&&value>=0?value:problem(_mgText("Enter a non-negative quantity."));
 let input=String(value??'').trim().toLowerCase().replace(',','.');if(input.startsWith('-'))problem(_mgText("Enter a non-negative quantity."));
 const words={half:'0.5',quarter:'0.25',one:'1',two:'2'};input=words[input]??input;
 const vulgar={'½':'1/2','¼':'1/4','¾':'3/4','⅓':'1/3','⅔':'2/3','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'};
 input=input.replace(/([0-9])([½¼¾⅓⅔⅛⅜⅝⅞])/g,'$1 $2').replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g,match=>vulgar[match]);
 if(/^\d+(?:\.\d+)?$/.test(input))return Number(input);
 const fraction=input.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);if(fraction&&Number(fraction[3])>0)return Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]);
 return problem(_mgText("Use a decimal or fraction, for example 0.5 or 1/2."));
}
export function availableUnits(food){
 const conversions=food?.conversions||{},basis=food?.nutrientBasis,units=basis&&!MASS_UNITS[basis.unit]&&!conversions[basis.unit]?[]:Object.keys(MASS_UNITS);
 if(basis?.unit&&!units.includes(basis.unit))units.push(basis.unit);
 for(const unit of ['mL','cup','tbsp','tsp','piece','stalk','serving','tablet','capsule','scoop','drop'])if(Number.isFinite(conversions[unit])&&conversions[unit]>0&&( !['cup','tbsp','tsp'].includes(unit)||food.volumeStandard==='metric-240')||unit==='mL'&&Number.isFinite(conversions.gPerML)&&conversions.gPerML>0)units.push(unit);
 if(conversions.gPerML>0&&food.volumeStandard==='metric-240')for(const unit of ['cup','tbsp','tsp'])if(!units.includes(unit))units.push(unit);
 return units;
}
export function grams(ingredient){
 const amount=quantity(ingredient.quantity),unit=ingredient.unit||'g',food=ingredient.food;
 if(amount>100000)problem(_mgText("Quantity is too large."));
 if(MASS_UNITS[unit])return amount*MASS_UNITS[unit];
 if(!availableUnits(food).includes(unit))problem(_mgText("No verified gram conversion exists for ")+unit+'.');
 const c=food.conversions;return amount*(Number.isFinite(c[unit])?c[unit]:c.gPerML*VOLUME_STANDARD[unit]);
}
export function nutrientFactor(ingredient){const basis=ingredient.food?.nutrientBasis;if(!basis)return grams(ingredient)/100;const amount=quantity(ingredient.quantity);if(amount>100000)problem(_mgText("Quantity is too large."));if(ingredient.unit===basis.unit)return amount/basis.quantity;return grams(ingredient)/grams({...ingredient,quantity:basis.quantity,unit:basis.unit});}
export function selectedIngredient(ingredient){
 if(!ingredient.selectedSwap)return ingredient;
 const swap=ingredient.swaps?.find(row=>row.id===ingredient.selectedSwap);if(!swap)problem(_mgText("This alternative is not in the approved list."));
 return {...swap,id:ingredient.id,copiedFrom:ingredient.copiedFrom,notes:ingredient.notes,swaps:ingredient.swaps,selectedSwap:ingredient.selectedSwap};
}
export function entries(meals){return (meals||[]).flatMap(meal=>(meal.ingredients||[]).map(ingredient=>({meal,ingredient:selectedIngredient(ingredient)})));}
export function nutrition(meals){
 const list=entries(meals),totals={};
 for(const key of Object.keys(NUTRIENTS)){
  let value=0,known=0,unknown=0,bounded=0,upperBound=0,trace=0,estimated=0;
  for(const {ingredient}of list){const factor=nutrientFactor(ingredient);if(factor===0)continue;const datum=ingredient.food?.nutrients?.[key];if(typeof datum==='number'&&Number.isFinite(datum)&&datum>=0){value+=datum*factor;known++;}else if(datum?.qualifier==='lt'&&Number.isFinite(datum.value)&&datum.value>=0){upperBound+=datum.value*factor;bounded++;}else if(datum?.qualifier==='trace'){trace++;}else if(datum?.qualifier==='estimate'&&Number.isFinite(datum.value)&&datum.value>=0){value+=datum.value*factor;known++;estimated++;}else unknown++;}
  totals[key]={value:known?value:unknown||bounded||trace?null:0,known,unknown,bounded,upperBound,partial:unknown>0||bounded>0||trace>0,trace,estimated};
 }
 return totals;
}
export function nutrientText(total,digits=1){if(!total||total.value===null){if(total?.bounded&&!total.unknown)return '< '+Number(total.upperBound.toFixed(digits));return 'Unknown';}const value=Number(total.value.toFixed(digits));return (total.partial?'≥ ':'')+value+(total.partial?' · partial':'');}
export function referencePercent(total,reference){return reference?.value>0&&text(reference.source)&&!total?.partial&&total?.value!==null?100*total.value/reference.value:null;}
export function foodName(food,language='en'){const code=String(language||'en').toLowerCase().replaceAll('_','-').split('-')[0];return food?.names?.[code]||food?.names?.en||food?.name||Object.values(food?.names||{}).find(Boolean)||'Food';}
export function emptyPlan(kind='nutrition'){
 return {schemaVersion:MODEL_VERSION,kind,title:kind==='nutrition'?_mgText("Nutrition plan"):_mgText("Training plan"),language:'en',mode:'meal-plan',targets:{kcal:null,protein:null,carbs:null,fat:null,fibre:null},displayNutrients:[...DEFAULT_NUTRIENTS],references:{},instructions:'',meals:[],supplements:'',routines:[],guides:{startHere:'',sleep:'',hydration:'',activity:'',supplements:'',trainingSetup:''}};
}
export function validFood(food){
 if(!food||typeof food!=='object'||!text(food.name||['en','de','fr','sr'].map(language=>food.names?.[language]).find(Boolean)))problem(_mgText("Enter a food name."));
 const result={id:text(food.id,120),name:text(food.name,500),names:{},state:text(food.state,100),source:text(food.source,150),sourceVersion:text(food.sourceVersion,100),category:food.category==='vegetable'?'vegetable':'other',nutrients:{},conversions:{},volumeStandard:food.volumeStandard==='metric-240'?'metric-240':undefined};
 for(const language of ['en','de','fr','sr'])if(food.names?.[language])result.names[language]=text(food.names[language],500);
 for(const key of Object.keys(NUTRIENTS)){const value=food.nutrients?.[key];if(value!==null&&value!==undefined&&value!==''&&!(typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1e9)&&!(value?.qualifier==='trace')&&!(['lt','estimate'].includes(value?.qualifier)&&Number.isFinite(value.value)&&value.value>=0&&value.value<=1e9))problem(_mgText("Enter a valid non-negative value for ")+NUTRIENTS[key].label+'.');result.nutrients[key]=typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1e9?value:value?.qualifier==='trace'?{qualifier:'trace'}:['lt','estimate'].includes(value?.qualifier)&&Number.isFinite(value.value)&&value.value>=0?{qualifier:value.qualifier,value:value.value}:null;}
 for(const [key,value]of Object.entries(food.conversions||{})){if(value!==null&&value!==undefined&&value!==''&&(!Number.isFinite(Number(value))||Number(value)<=0||Number(value)>=1e6))problem(_mgText("Enter a positive food conversion below 1,000,000."));if(['mL','cup','tbsp','tsp','piece','stalk','gPerML','serving','tablet','capsule','scoop','drop'].includes(key)&&Number.isFinite(Number(value))&&Number(value)>0&&Number(value)<1e6)result.conversions[key]=Number(value);}
 result.nutrientSources={};for(const [key,source]of Object.entries(food.nutrientSources||{}))if(NUTRIENTS[key]&&source&&typeof source==='object')result.nutrientSources[key]={source:text(source.source,150),version:text(source.version,100),foodId:text(source.foodId,120),method:text(source.method,100)};
 if(food.owner)result.owner=text(food.owner,160);if(food.brand)result.brand=text(food.brand,200);if(food.activeIngredient)result.activeIngredient=text(food.activeIngredient,200);
 if(food.nutrientBasis){const basis=food.nutrientBasis;if(!['g','mg','mL','serving','tablet','capsule','scoop','drop','piece'].includes(basis.unit)||!Number.isFinite(basis.quantity)||basis.quantity<=0||basis.quantity>100000)problem(_mgText("Enter a valid composition basis."));result.nutrientBasis={quantity:basis.quantity,unit:basis.unit};}
 return result;
}
export const normaliseNotes=value=>({coach:text(value?.coach,8000),client:text(value?.client,8000)});
export function normaliseNoteEdits(value){const result={};for(const key of ['preparation','notes','plan','instructions'])if(value?.[key]){const n=value[key];result[key]={value:text(n.value,40000),original:text(n.original,40000),originalVersion:text(n.originalVersion,160),updatedAt:Number.isSafeInteger(n.updatedAt)?n.updatedAt:0,history:(Array.isArray(n.history)?n.history:[]).slice(-30).map(row=>({value:text(row.value,40000),at:Number.isSafeInteger(row.at)?row.at:0}))};}return result;}
export function normaliseIngredient(value,{swaps=true}={}){
 const ingredient={id:text(value.id,100)||uid(),copiedFrom:text(value.copiedFrom,100),notes:normaliseNotes(value.notes),food:validFood(value.food),quantity:quantity(value.quantity),unit:text(value.unit||'g',10)};
 nutrientFactor(ingredient);
 if(swaps){if((value.swaps||[]).length>20)problem(_mgText("Use at most 20 alternatives per ingredient."));ingredient.swaps=(value.swaps||[]).map(row=>normaliseIngredient(row,{swaps:false}));if(value.selectedSwap){if(!ingredient.swaps.some(row=>row.id===value.selectedSwap))problem(_mgText("Unknown approved alternative."));ingredient.selectedSwap=value.selectedSwap;}}
 return ingredient;
}
export function normaliseMeal(value){
 if(!value||!text(value.name,200))problem(_mgText("Each meal needs a name."));if(!Array.isArray(value.ingredients)||value.ingredients.length>100)problem(_mgText("A meal supports up to 100 ingredients."));
 const meal={id:text(value.id,100)||uid(),name:text(value.name,200),copiedFrom:text(value.copiedFrom,100),notes:normaliseNotes(value.notes),instructions:text(value.instructions,12000),ingredients:value.ingredients.map(row=>normaliseIngredient(row)),servings:value.servings==null?1:quantity(value.servings)};
 if(value.timing&&!meal.notes.coach)meal.notes.coach='Timing: '+text(value.timing,200);
 if(value.originalName)meal.originalName=text(value.originalName,200);if(value.coachVersion)meal.coachVersion=text(value.coachVersion,160);if(value.noteEdits)meal.noteEdits=normaliseNoteEdits(value.noteEdits);
 if(value.copiedMeals){if(!Array.isArray(value.copiedMeals)||value.copiedMeals.length>50)problem(_mgText("Use at most 50 copied meal records."));meal.copiedMeals=value.copiedMeals.map(row=>({id:text(row.id,100),name:text(row.name,200),originalName:text(row.originalName,200),coachVersion:text(row.coachVersion,160),instructions:text(row.instructions,12000),notes:normaliseNotes(row.notes),noteEdits:normaliseNoteEdits(row.noteEdits)}));}
 if(meal.servings<=0||meal.servings>10000)problem(_mgText("Recipe servings must be greater than zero."));
 return meal;
}
const safeLink=(value,{strong=false}={})=>{if(!value)return '';let url;try{url=new URL(value);}catch{problem(_mgText("Enter a valid HTTPS link."));}if(url.protocol!=='https:'||url.username||url.password||strong&&!['link.strong.app','strong.app','www.strong.app'].includes(url.hostname))problem(strong?_mgText("Use a Strong routine HTTPS link."):_mgText("Use an HTTPS demonstration link."));return url.href;};
// Use only for mutable submissions. Historical readers retain their original identities.
export function normaliseNewPlan(value){const plan=normalisePlan(value);if(plan.kind==='nutrition')for(const day of plan.dayTemplates||[plan]){const ids=day.meals.flatMap(meal=>[meal.id,...meal.ingredients.flatMap(row=>[row.id,...(row.swaps||[]).map(swap=>swap.id)])]);if(new Set(ids).size!==ids.length)problem(_mgText("Duplicate identifiers in nutrition plan."));}return plan;}
export function normalisePlan(value){
 if(!value||!['nutrition','training'].includes(value.kind))problem(_mgText("Select a nutrition or training plan."));
 const plan=emptyPlan(value.kind);plan.title=text(value.title,200)||plan.title;plan.language=['en','de','fr','sr'].includes(value.language)?value.language:'en';
 plan.instructions=text(value.instructions,40000);
 if(value.changeNotes!==undefined){if(!value.changeNotes||typeof value.changeNotes!=='object'||Array.isArray(value.changeNotes)||Object.keys(value.changeNotes).length>300)problem(_mgText("Use at most 300 change notes."));plan.changeNotes=Object.fromEntries(Object.entries(value.changeNotes).filter(([key,note])=>key.length<=320&&typeof note==='string'&&note.trim()).map(([key,note])=>[key,text(note,2000)]));}
 for(const key of Object.keys(plan.guides))plan.guides[key]=text(value.guides?.[key],20000);
 if(value.kind==='nutrition'){
  if(!['meal-plan','targets'].includes(value.mode))problem(_mgText("Select meal-plan or targets mode."));plan.mode=value.mode;
  for(const key of Object.keys(plan.targets)){const n=value.targets?.[key];plan.targets[key]=n===null||n===''||n===undefined?null:quantity(n);if(plan.targets[key]>100000)problem(_mgText("Target is too large."));}
  plan.displayNutrients=(value.displayNutrients||DEFAULT_NUTRIENTS).filter((key,index,all)=>NUTRIENTS[key]&&!['kcal','protein','carbs','fat','fibre'].includes(key)&&all.indexOf(key)===index).slice(0,12);
  for(const [key,ref]of Object.entries(value.references||{}))if(NUTRIENTS[key]&&ref?.value>0&&text(ref.source))plan.references[key]={value:quantity(ref.value),source:text(ref.source,500)};
  if(!Array.isArray(value.meals)||value.meals.length>30)problem(_mgText("Use at most 30 meals per plan."));plan.meals=value.meals.map(normaliseMeal);plan.supplements=text(value.supplements,12000);
  if(value.dayTemplates!==undefined){
   if(!Array.isArray(value.dayTemplates)||!value.dayTemplates.length||value.dayTemplates.length>30)problem(_mgText("Use between 1 and 30 day templates."));
   plan.dayTemplates=value.dayTemplates.map(day=>{if(!text(day.id,100)||!text(day.name,200))problem(_mgText("Each day template needs an ID and name."));if(!Array.isArray(day.meals)||day.meals.length>30)problem(_mgText("Use at most 30 meals per day template."));if(!Array.isArray(day.supplementItems||[])||(day.supplementItems||[]).length>50)problem(_mgText("Use at most 50 supplements per template."));const result={id:text(day.id,100),name:text(day.name,200),meals:day.meals.map(normaliseMeal),instructions:text(day.instructions,40000),...(typeof day.planNotesOverride==='string'?{planNotesOverride:text(day.planNotesOverride,40000)}:{}),supplementItems:(day.supplementItems||[]).map(normaliseSupplement)};const ids=result.meals.flatMap(meal=>[meal.id,...meal.ingredients.map(row=>row.id)]);if(new Set(ids).size!==ids.length)problem(_mgText("Duplicate identifiers in day template."));return result;});
   const ids=new Set(plan.dayTemplates.map(day=>day.id));if(ids.size!==plan.dayTemplates.length)problem(_mgText("Day template IDs must be unique."));
   plan.defaultTemplateId=ids.has(value.defaultTemplateId)?value.defaultTemplateId:plan.dayTemplates[0].id;plan.meals=clone(plan.dayTemplates.find(day=>day.id===plan.defaultTemplateId).meals);
   if(value.weekdayAssignments!==undefined){plan.weekdayAssignments={};for(const [weekday,id]of Object.entries(value.weekdayAssignments)){if(!/^[0-6]$/.test(weekday)||!ids.has(id))problem(_mgText("Unknown nutrition weekday or template."));plan.weekdayAssignments[weekday]=id;}}
   plan.dayAssignments={};if(value.dayAssignments){if(Object.keys(value.dayAssignments).length>366)problem(_mgText("Use at most 366 date assignments."));for(const [date,id]of Object.entries(value.dayAssignments)){dateRange(date,date);if(!ids.has(id))problem(_mgText("Unknown day template."));plan.dayAssignments[date]=id;}}
  }
  if(value.noteEdits)plan.noteEdits=normaliseNoteEdits(value.noteEdits);
  if(value.supplementItems){if(!Array.isArray(value.supplementItems)||value.supplementItems.length>50)problem(_mgText("Use at most 50 supplements."));plan.supplementItems=value.supplementItems.map(normaliseSupplement);}
 }else{
  if(!Array.isArray(value.routines)||value.routines.length>30)problem(_mgText("Use at most 30 routines."));
  plan.routines=value.routines.map((routine,routineIndex)=>{safeLink(routine.strongUrl,{strong:true});for(const [exerciseIndex,exercise] of (routine.exercises||[]).entries()){safeLink(exercise.demoUrl);if(!String(exercise.name||'').trim())problem(_mgText("Enter an exercise name."),'routines.'+routineIndex+'.exercises.'+exerciseIndex+'.name');}return legacyRoutine(routine,plan.language);});
 }
 if(JSON.stringify(plan).length>400000)problem(_mgText("This plan is too large."));return plan;
}
export function makeDiary(planVersion,date,personal=null){
 return {date,planId:planVersion?.id||null,targets:clone(planVersion?.plan.targets||{}),mode:planVersion?.plan.mode||'targets',meals:clone(personal?.meals||planVersion?.plan.meals||[]).map(meal=>({...meal,logged:false,changeKind:personal?'client':'original'})),complete:false,revision:0};
}
export function normaliseSupplement(value){const ingredient=normaliseIngredient(value);return {...ingredient,name:text(value.name||value.food?.name,200),prescribedQuantity:quantity(value.prescribedQuantity??value.quantity),prescribedUnit:text(value.prescribedUnit||value.unit||'g',10),timing:text(value.timing,500),frequency:text(value.frequency||'Daily',200),weekdays:(Array.isArray(value.weekdays)?value.weekdays:[0,1,2,3,4,5,6]).filter(n=>Number.isInteger(n)&&n>=0&&n<=6),instructions:text(value.instructions,12000),description:text(value.description,12000),taken:value.taken===true,origin:['coach','personal','diary'].includes(value.origin)?value.origin:'personal',coachVersion:text(value.coachVersion,160),limitForms:Object.fromEntries(Object.entries(value.limitForms||{}).filter(([key,val])=>NUTRIENTS[key]&&['applicable','not-applicable','unknown'].includes(val))),...(value.noteEdits?{noteEdits:normaliseNoteEdits(value.noteEdits)}:{})};}
export function diaryTotals(day){return nutrition([...(day.nutritionVersion===2?(day.foodConfirmed?day.meals||[]:[]):(day.meals||[]).filter(meal=>meal.logged)),{ingredients:(day.supplementEntries||[]).filter(row=>row.taken)}]);}
export function dayStatus(day){return day?.complete?'complete':day?.meals?.some(meal=>meal.logged)?'partial':'unlogged';}
export function portionMeal(recipe,servings){const result=clone(recipe),factor=quantity(servings)/(recipe.servings||1);if(factor<=0)problem(_mgText("Enter a positive portion."));for(const ingredient of result.ingredients){ingredient.quantity=quantity(ingredient.quantity)*factor;for(const alternative of ingredient.swaps||[])alternative.quantity=quantity(alternative.quantity)*factor;}result.servings=quantity(servings);result.id=uid();return result;}
export function shoppingList(days){
 const items=new Map();
 for(const day of days)for(const {ingredient}of entries([...(day.meals||[]),{ingredients:(day.supplementEntries||[]).filter(row=>row.taken)}])){const food=ingredient.food;let mass=null;try{mass=grams(ingredient);}catch(error){if(!food.nutrientBasis||ingredient.unit!==food.nutrientBasis.unit)throw error;}const key=[food.id||foodName(food),food.sourceVersion||'',food.state||'',...(mass===null?[ingredient.unit]:[])].join('|'),existing=items.get(key)||{key,food:clone(food),grams:mass===null?null:0,owned:false,...(mass===null?{quantity:0,unit:ingredient.unit}:{})};if(mass===null)existing.quantity+=quantity(ingredient.quantity);else existing.grams+=mass;items.set(key,existing);}
 return [...items.values()].sort((a,b)=>foodName(a.food).localeCompare(foodName(b.food)));
}
export function dateRange(start,end,max=62){const valid=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;if(!valid(start)||!valid(end)||end<start)problem(_mgText("Select a valid date range."));const result=[];for(let date=start;date<=end;){result.push(date);if(result.length>max)problem(_mgText("Select at most ")+max+' days.');date=new Date(Date.parse(date+'T12:00:00Z')+86400000).toISOString().slice(0,10);}return result;}
export const metricQuantity=(ingredient)=>Number(grams(selectedIngredient(ingredient)).toFixed(2))+' g';
export const csvCell=value=>{let text=String(value??'');if(/^[\s]*[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
export function planChanges(base,personal){
 const clean=plan=>{const value=clone(plan);delete value.changeNotes;for(const meal of value.meals||[])for(const ingredient of meal.ingredients||[])delete ingredient.selectedSwap;return value;};
 const clientChanges=JSON.stringify(clean(base))!==JSON.stringify(clean(personal)),approvedSwaps=[];
 for(const meal of personal.meals||[])for(const ingredient of meal.ingredients||[]){const original=base.meals?.find(m=>m.id===meal.id)?.ingredients.find(i=>i.id===ingredient.id);if(!original||!ingredient.selectedSwap)continue;const a=clone(original),b=clone(ingredient);delete a.selectedSwap;delete b.selectedSwap;if(JSON.stringify(a)===JSON.stringify(b)&&original.swaps?.some(s=>s.id===ingredient.selectedSwap))approvedSwaps.push(ingredient.id);}
 return {clientChanges,approvedSwaps};
}
