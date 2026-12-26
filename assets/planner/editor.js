import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {getLanguage} from '../i18n/core.js';
import {nutritionText as nt} from './nutrition/locale.js';
import {freshMealIdentities,repairMutableMealIds,planDay} from './nutrition/day-templates.js';
import {showNutritionSnapshot} from './nutrition/client.js';
import {referenceFor} from './nutrition/references.js';
import {nutrientGroup} from './nutrition/nutrients.js';
import {programmeEditor} from '../training/editor.js';
import {mealReordering} from './reorder.js';
import {copyMeal} from './content.js';
import {e,button,p,field,selectField,panel,foodPicker,macroText,analysis,ringSummary,nutrientStrip,askText,askQuantity,validateFields,safe,confirm} from './ui.js';
import {mealCard,newMeal,trainingView} from './meals.js';
import {NUTRIENTS,MASS_UNITS,nutrition,grams,entries,clone,uid,normalisePlan,normaliseNewPlan,DEFAULT_NUTRIENTS,portionMeal} from './model.js';
import {supplementEditor} from './nutrition/supplements.js';
export function planEditor({plan,api,changed=()=>{},language=getLanguage(),foodLanguage=language,templates=[],saveMeal,weightUnit='kg',massUnit='g',insideDay=false}={}){
 if(plan.kind==='nutrition'&&!insideDay)return multiDayEditor({plan,api,changed,foodLanguage,language,templates,saveMeal,massUnit});
 const root=e('div',{class:'planner-editor'}),header=e('div'),contents=e('div'),totals=e('div');root.append(header,totals,contents);
 const save=()=>{changed(plan);recalculate();};
 function recalculate(){totals.replaceChildren();if(plan.kind!=='nutrition')return;const mass=entries(plan.meals).reduce((sum,{ingredient})=>sum+grams(ingredient),0),vegetables=entries(plan.meals).filter(({ingredient})=>ingredient.food.category==='vegetable').reduce((sum,{ingredient})=>sum+grams(ingredient),0);totals.append(p(nt('Planned: ')+macroText(nutrition(plan.meals)),'planner-unsaved'),p(nt('Total food ')+Number((mass/(MASS_UNITS[massUnit]||1)).toFixed(1))+' '+massUnit+' · '+nt('Vegetables')+' '+Number((vegetables/(MASS_UNITS[massUnit]||1)).toFixed(1))+' '+massUnit,'planner-unsaved'));}
 function render(){
  header.replaceChildren(field(nt('Plan title'),plan.title,value=>{plan.title=value;save();}));contents.replaceChildren();
  if(plan.kind==='nutrition'){
   const settings=e('div',{class:'planner-grid'},selectField(nt('Client nutrition mode'),plan.mode,[['meal-plan',nt('Prescribed meal plan')],['targets',nt('Calories & macros targets')]],value=>{plan.mode=value;save();}),selectField(nt('Plan instructions language'),plan.language,[['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']],value=>{plan.language=value;save();})),targets=e('div',{class:'planner-targets'});
   for(const key of ['kcal','protein','carbs','fat','fibre'])targets.append(field(nt(NUTRIENTS[key].label)+' ('+NUTRIENTS[key].unit+')',plan.targets[key],value=>{plan.targets[key]=value===''?null:Number(value);save();},{type:'number',min:0,step:'any'}));
   contents.append(settings,targets,e('details',{class:'planner-note'},e('summary',{},nt('General nutrition instructions (optional)')),field(nt('Nutrition instructions'),plan.instructions,value=>{plan.instructions=value;save();},{multiline:true})));
   const meals=e('div'),renderMeals=(openedIds=null)=>{meals.replaceChildren();for(const [index,meal]of plan.meals.entries())meals.append(mealCard(meal,{api,language:foodLanguage,preferredUnit:massUnit,coach:true,open:openedIds?openedIds.includes(meal.id):index===0,changed:save,remove:()=>{plan.meals=plan.meals.filter(m=>m!==meal);save();renderMeals();},duplicate:()=>{const copy=copyMeal(meal);copy.name=meal.name+nt(' (copy)');plan.meals.splice(plan.meals.indexOf(meal)+1,0,copy);save();renderMeals([copy.id]);queueMicrotask(()=>[...meals.querySelectorAll('input')].find(input=>input.value===copy.name)?.focus());},move:direction=>{const at=plan.meals.indexOf(meal),to=at+direction;if(to>=0&&to<plan.meals.length){plan.meals.splice(at,1);plan.meals.splice(to,0,meal);save();renderMeals();}},saveMeal}));};mealReordering(meals,{meals:()=>plan.meals,changed:save,render:renderMeals});
   contents.append(meals,e('div',{class:'planner-actions'},button(nt('+ Add meal'),()=>{plan.meals.push(newMeal());save();renderMeals();},'quiet'),button(nt('Import saved meal'),safe(async()=>{const selected=await chooseMealTemplate(api?(await api('templates')).templates:templates);if(selected){plan.meals.push(selected);save();renderMeals();}}),'quiet')),field(nt('Optional supplements'),plan.supplements,value=>{plan.supplements=value;save();},{multiline:true}),button(nt('Nutrients and reference values'),()=>nutrientSettings(plan,save),'quiet'));
   const supplements=e('section'),renderSupplements=()=>{supplements.replaceChildren(e('h3',{},nt('Supplement prescriptions')));for(const item of plan.supplementItems||[])supplements.append(e('div',{class:'saved-plan-row'},e('strong',{},item.name),p(item.prescribedQuantity+' '+item.prescribedUnit+' · '+item.frequency),button(nt('Edit'),()=>supplementEditor({value:item,coach:true,onSave:value=>{plan.supplementItems[plan.supplementItems.indexOf(item)]={...value,origin:'coach'};save();renderSupplements();}}),'quiet'),button(nt('Remove'),()=>{plan.supplementItems=plan.supplementItems.filter(row=>row!==item);save();renderSupplements();},'quiet')));supplements.append(button(nt('Add supplement prescription'),()=>supplementEditor({coach:true,onSave:value=>{plan.supplementItems??=[];plan.supplementItems.push({...value,origin:'coach'});save();renderSupplements();}}),'quiet'));};contents.append(supplements);renderSupplements();renderMeals();
  }else{contents.append(programmeEditor({plan,api,changed:save,language,weightUnit}));}

  recalculate();
 }
 render();return root;
}
export function previewPlan(plan,{language=getLanguage(),weightUnit='kg'}={}){const copy=normalisePlan(clone(plan));if(copy.kind==='nutrition'){const date=new Date().toISOString().slice(0,10),day=planDay(copy,copy.defaultTemplateId);return showNutritionSnapshot({date,targets:copy.targets,prescribed:{id:'preview',plan:copy},day:{date,preview:true,meals:day.meals,targets:copy.targets,supplementEntries:day.supplementItems,source:{type:'diary'},planNotes:day.instructions,revision:0}},{preferences:{language,weightUnit:'kg'}});}return panel(nt('Client preview'),body=>body.append(e('h1',{},copy.title),trainingView(copy,{language,weightUnit})),{wide:true});}
export function nutrientSettings(plan,changed){return panel(nt('Nutrients & reference values'),body=>{
 const search=e('input',{type:'search',placeholder:nt('Find a nutrient'),'aria-label':nt('Find a nutrient reference')}),groups=e('div'),population={sex:'male',age:30,ageBand:'18–64',lifeStage:'ordinary'};
 const controls=e('div',{class:'planner-grid'},selectField(nt('EFSA reference sex'),population.sex,[['male',nt('Male')],['female',nt('Female')]],value=>population.sex=value),selectField(nt('EFSA age group'),population.ageBand,[['16–17','16–17'],['18–64','18–64'],['65+','65+']],value=>{population.ageBand=value;population.age=value==='16–17'?17:value==='65+'?65:30;}));
 body.append(p(nt('Edit references and source metadata. EFSA presets use the selected demographic and retain unknown values rather than inventing a target.'),'muted'),controls,button(nt('Apply EFSA references'),()=>{for(const key of Object.keys(NUTRIENTS)){const ref=referenceFor(key,population);if(ref.value!=null)plan.references[key]={value:ref.value,source:ref.source+' · '+ref.category+' · '+population.sex+' · '+population.ageBand+' · '+ref.url};}changed();draw();}),search,groups);
 const frequent=['fibre','calcium','iron','magnesium','potassium','sodium','vitaminD','vitaminB12','vitaminC'];
 function draw(){groups.replaceChildren();const keys=Object.keys(NUTRIENTS).filter(k=>!['kcal','protein','carbs','fat'].includes(k)),ordered=[...frequent,...keys.filter(k=>!frequent.includes(k))];const buckets=new Map();for(const key of ordered){if(!(nt(NUTRIENTS[key].label)+' '+key).toLowerCase().includes(search.value.toLowerCase()))continue;const group=frequent.includes(key)?nt('Common nutrients'):({minerals:nt('Minerals'),vitamins:nt('Vitamins'),amino:nt('Amino acids'),fat:nt('Fatty acids'),carbs:nt('Carbohydrates')})[nutrientGroup(key)]||nt('Other nutrients');if(!buckets.has(group))buckets.set(group,[]);buckets.get(group).push(key);}for(const [title,values]of buckets){const section=e('details',{open:title===nt('Common nutrients')||!!search.value},e('summary',{},title+' ('+values.length+')'));for(const key of values){const def=NUTRIENTS[key],checkbox=e('input',{type:'checkbox',checked:plan.displayNutrients.includes(key)});checkbox.addEventListener('change',()=>{plan.displayNutrients=checkbox.checked?[...new Set([...plan.displayNutrients,key])]:plan.displayNutrients.filter(x=>x!==key);changed();});section.append(e('div',{class:'planner-grid nutrient-setting'},e('label',{class:'planner-checkbox'},checkbox,nt(def.label)),field(nt('Reference ')+def.unit,plan.references[key]?.value??'',value=>{plan.references[key]??={value:null,source:''};plan.references[key].value=value===''?null:Number(value);changed();},{type:'number',min:0,step:'any'}),field(nt('Reference source / intended group'),plan.references[key]?.source||'',value=>{plan.references[key]??={value:null,source:''};plan.references[key].source=value;changed();})));}groups.append(section);}if(!buckets.size)groups.append(p(nt('No matching nutrients.'),'muted'));}search.addEventListener('input',draw);draw();
 },{wide:true});}
export function normaliseEditorPlan(root,plan){
 validateFields(root);
 try{return normaliseNewPlan(plan.kind==='nutrition'?repairMutableMealIds(plan):plan);}catch(error){
  const input=error.path?[...root.querySelectorAll('[data-plan-path]')].find(input=>input.dataset.planPath===error.path):null;
  if(input){for(let node=input.parentElement;node&&node!==root;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;input.focus();input.scrollIntoView({block:'center'});}
  throw error;
 }
}
export async function chooseMealTemplate(templates){return panel(nt('Saved meals'),(body,close)=>{
 const meals=templates.filter(t=>t.kind==='meal');if(!meals.length)body.append(p(nt('No saved meal templates yet.')));
 for(const item of meals){const recipe=item.snapshot,count=recipe.servings||1;body.append(e('div',{class:'saved-plan-row'},e('div',{},e('strong',{},item.title),p(nt('Whole recipe: ')+count+nt(' serving')+(count===1?'':'s')+' · '+macroText(nutrition([recipe])),'muted')),button(nt('Choose servings'),safe(async()=>{const servings=await askQuantity(item.title,nt('Servings to import'),1,{hint:_mgFormat("Saved ingredient quantities and nutrients describe the whole recipe ({value1} servings). Importing 1 serving uses 1/{value2} of that recipe.", {value1: count, value2: count})});if(servings!==null)close(portionMeal(recipe,servings));}),'quiet')));}
});}

function multiDayEditor(options){
 const {plan,changed}=options,root=e('div',{class:'planner-day-editor'});let selected=plan.defaultTemplateId||plan.dayTemplates?.[0]?.id||null;
 const save=()=>{if(plan.dayTemplates?.length)plan.meals=clone(plan.dayTemplates.find(day=>day.id===plan.defaultTemplateId)?.meals||plan.dayTemplates[0].meals);changed(plan);};
 async function add(){const name=await askText(nt('Add day template'),nt('Day name'),nt('Training day'));if(!name?.trim())return;if(!plan.dayTemplates){plan.dayTemplates=[{id:uid(),name:nt('Day 1'),meals:freshMealIdentities(plan.meals),instructions:'',supplementItems:[]}];plan.defaultTemplateId=plan.dayTemplates[0].id;}const day={id:uid(),name:name.trim(),meals:[],instructions:'',supplementItems:[]};plan.dayTemplates.push(day);selected=day.id;save();render();}
 function render(){
  root.replaceChildren();if(!plan.dayTemplates?.length){root.append(planEditor({...options,insideDay:true}),button(nt('+ Add day template'),safe(add),'quiet'));return;}
  const day=plan.dayTemplates.find(row=>row.id===selected)||plan.dayTemplates[0];selected=day.id;
  const controls=e('div',{class:'planner-actions'});if(plan.dayTemplates.length>1)controls.append(selectField(nt('Day template'),selected,plan.dayTemplates.map(row=>[row.id,row.name]),value=>{selected=value;render();}));
  controls.append(button(nt('Rename day'),safe(async()=>{const name=await askText(nt('Rename day template'),nt('Day name'),day.name);if(name?.trim()){day.name=name.trim();save();render();}}),'quiet'),button(nt('Duplicate day'),()=>{const copy={...clone(day),id:uid(),name:day.name+nt(' (copy)'),meals:freshMealIdentities(day.meals)};plan.dayTemplates.push(copy);selected=copy.id;save();render();},'quiet'),button(nt('+ Add day template'),safe(add),'quiet'));
  if(plan.dayTemplates.length>1)controls.append(button(nt('Remove day'),safe(async()=>{if(!await confirm(nt('Remove day template'),nt('Remove ')+day.name+nt('? Saved diary days keep their contents.')))return;plan.dayTemplates=plan.dayTemplates.filter(row=>row!==day);if(plan.defaultTemplateId===day.id)plan.defaultTemplateId=plan.dayTemplates[0].id;for(const [date,id]of Object.entries(plan.dayAssignments||{}))if(id===day.id)delete plan.dayAssignments[date];for(const [weekday,id]of Object.entries(plan.weekdayAssignments||{}))if(id===day.id)delete plan.weekdayAssignments[weekday];selected=plan.defaultTemplateId;save();render();}),'quiet'));
  controls.append(button(nt('Assign dates & default'),()=>assignDayTemplates(plan,save),'quiet'));
  root.append(controls,field(nt('Plan-wide notes'),plan.instructions,value=>{plan.instructions=value;save();},{multiline:true}));
  const shared=e('details',{class:'planner-secondary'},e('summary',{},nt('Plan-wide supplements')));
  for(const item of plan.supplementItems||[])shared.append(e('div',{class:'saved-plan-row'},e('span',{},item.name+' · '+item.prescribedQuantity+' '+item.prescribedUnit),button(nt('Edit'),()=>supplementEditor({value:item,coach:true,onSave:value=>{plan.supplementItems[plan.supplementItems.indexOf(item)]={...value,origin:'coach'};save();render();}}),'quiet'),button(nt('Remove'),()=>{plan.supplementItems=plan.supplementItems.filter(row=>row!==item);save();render();},'quiet')));
  shared.append(button(nt('Add plan-wide supplement'),()=>supplementEditor({coach:true,onSave:value=>{plan.supplementItems??=[];plan.supplementItems.push({...value,origin:'coach'});save();render();}}),'quiet'));root.append(shared);

  const view={...clone(plan),dayTemplates:undefined,defaultTemplateId:undefined,dayAssignments:undefined,meals:clone(day.meals),instructions:day.planNotesOverride??day.instructions,supplementItems:clone(day.supplementItems||[])};
  root.append(planEditor({...options,plan:view,insideDay:true,changed:()=>{for(const key of ['title','language','mode','targets','references','displayNutrients','supplements','guides'])plan[key]=clone(view[key]);day.meals=clone(view.meals);if(day.planNotesOverride!==undefined)day.planNotesOverride=view.instructions;else day.instructions=view.instructions;day.supplementItems=clone(view.supplementItems||[]);save();}}));
 }
 render();return root;
}

// Date and default assignments already belong to the issued nutrition plan.
function assignDayTemplates(plan,changed){
 return panel(nt('Assign nutrition days'),(body)=>{
  const days=plan.dayTemplates||[];body.append(selectField(nt('Default day'),plan.defaultTemplateId||days[0]?.id,days.map(day=>[day.id,day.name]),value=>{plan.defaultTemplateId=value;changed();}),p(nt('Explicit dates override weekdays; weekdays override the default. Changes are issued with the next plan version.'),'muted'));
  const weekdays=e('div',{class:'planner-grid'});for(const [number,label]of [[1,nt('Monday')],[2,nt('Tuesday')],[3,nt('Wednesday')],[4,nt('Thursday')],[5,nt('Friday')],[6,nt('Saturday')],[0,nt('Sunday')]])weekdays.append(selectField(label,plan.weekdayAssignments?.[number]||'',[['',nt('Use default')],...days.map(day=>[day.id,day.name])],value=>{plan.weekdayAssignments??={};if(value)plan.weekdayAssignments[number]=value;else delete plan.weekdayAssignments[number];changed();}));body.append(e('h3',{},nt('Recurring weekdays')),weekdays);
  const listing=e('div'),draw=()=>{listing.replaceChildren();for(const [date,id]of Object.entries(plan.dayAssignments||{}).sort())listing.append(e('div',{class:'saved-plan-row'},e('strong',{},date),selectField(nt('Template for ')+date,id,days.map(day=>[day.id,day.name]),value=>{plan.dayAssignments[date]=value;changed();}),button(nt('Remove date'),()=>{delete plan.dayAssignments[date];changed();draw();},'quiet')));};
  let date='',selected=days[0]?.id;body.append(listing,e('div',{class:'planner-grid'},field(nt('Assignment date'),date,value=>date=value,{type:'date'}),selectField(nt('Day to assign'),selected,days.map(day=>[day.id,day.name]),value=>selected=value)),button(nt('Add date'),safe(()=>{if(!date||!selected)throw new Error(nt('Choose a date and day template.'));plan.dayAssignments??={};plan.dayAssignments[date]=selected;changed();draw();})));draw();
 });
}
