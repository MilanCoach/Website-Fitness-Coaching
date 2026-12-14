import {programmeEditor} from '../training/editor.js';
import {mealReordering} from './reorder.js';
import {copyMeal} from './content.js';
import {e,button,p,field,selectField,panel,foodPicker,macroText,analysis,ringSummary,nutrientStrip,askText,askQuantity,validateFields,safe,confirm} from './ui.js';
import {mealCard,newMeal,trainingView} from './meals.js';
import {NUTRIENTS,nutrition,grams,entries,clone,uid,normalisePlan,DEFAULT_NUTRIENTS,portionMeal} from './model.js';
import {supplementEditor} from './nutrition/supplements.js';
export function planEditor({plan,api,changed=()=>{},foodLanguage='en',language='en',templates=[],saveMeal}={}){
 const root=e('div',{class:'planner-editor'}),header=e('div'),contents=e('div'),totals=e('div');root.append(header,totals,contents);
 const save=()=>{changed(plan);recalculate();};
 function recalculate(){totals.replaceChildren();if(plan.kind!=='nutrition')return;const mass=entries(plan.meals).reduce((sum,{ingredient})=>sum+grams(ingredient),0),vegetables=entries(plan.meals).filter(({ingredient})=>ingredient.food.category==='vegetable').reduce((sum,{ingredient})=>sum+grams(ingredient),0);totals.append(p('Planned: '+macroText(nutrition(plan.meals)),'planner-unsaved'),p('Total food '+Number(mass.toFixed(1))+' g · Vegetables '+Number(vegetables.toFixed(1))+' g','planner-unsaved'));}
 function render(){
  header.replaceChildren(field('Plan title',plan.title,value=>{plan.title=value;save();}));contents.replaceChildren();
  if(plan.kind==='nutrition'){
   const settings=e('div',{class:'planner-grid'},selectField('Client nutrition mode',plan.mode,[['meal-plan','Prescribed meal plan'],['targets','Calories & macros targets']],value=>{plan.mode=value;save();}),selectField('Plan instructions language',plan.language,[['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']],value=>{plan.language=value;save();})),targets=e('div',{class:'planner-targets'});
   for(const key of ['kcal','protein','carbs','fat','fibre'])targets.append(field(NUTRIENTS[key].label+' ('+NUTRIENTS[key].unit+')',plan.targets[key],value=>{plan.targets[key]=value===''?null:Number(value);save();},{type:'number',min:0,step:'any'}));
   contents.append(settings,targets,e('details',{class:'planner-note'},e('summary',{},'General nutrition instructions (optional)'),field('Nutrition instructions',plan.instructions,value=>{plan.instructions=value;save();},{multiline:true})));
   const meals=e('div'),renderMeals=(openedIds=null)=>{meals.replaceChildren();for(const [index,meal]of plan.meals.entries())meals.append(mealCard(meal,{api,language:foodLanguage,coach:true,open:openedIds?openedIds.includes(meal.id):index===0,changed:save,remove:()=>{plan.meals=plan.meals.filter(m=>m!==meal);save();renderMeals();},duplicate:()=>{const copy=copyMeal(meal);plan.meals.splice(plan.meals.indexOf(meal)+1,0,copy);save();renderMeals();},move:direction=>{const at=plan.meals.indexOf(meal),to=at+direction;if(to>=0&&to<plan.meals.length){plan.meals.splice(at,1);plan.meals.splice(to,0,meal);save();renderMeals();}},saveMeal}));};mealReordering(meals,{meals:()=>plan.meals,changed:save,render:renderMeals});
   contents.append(meals,e('div',{class:'planner-actions'},button('+ Add meal',()=>{plan.meals.push(newMeal());save();renderMeals();},'quiet'),button('Import saved meal',safe(async()=>{const selected=await chooseMealTemplate(api?(await api('templates')).templates:templates);if(selected){plan.meals.push(selected);save();renderMeals();}}),'quiet')),field('Optional supplements',plan.supplements,value=>{plan.supplements=value;save();},{multiline:true}),button('Nutrients and reference values',()=>nutrientSettings(plan,save),'quiet'));
   const supplements=e('section'),renderSupplements=()=>{supplements.replaceChildren(e('h3',{},'Supplement prescriptions'));for(const item of plan.supplementItems||[])supplements.append(e('div',{class:'saved-plan-row'},e('strong',{},item.name),p(item.prescribedQuantity+' '+item.prescribedUnit+' · '+item.frequency),button('Edit',()=>supplementEditor({value:item,coach:true,onSave:value=>{plan.supplementItems[plan.supplementItems.indexOf(item)]={...value,origin:'coach'};save();renderSupplements();}}),'quiet'),button('Remove',()=>{plan.supplementItems=plan.supplementItems.filter(row=>row!==item);save();renderSupplements();},'quiet')));supplements.append(button('Add supplement prescription',()=>supplementEditor({coach:true,onSave:value=>{plan.supplementItems??=[];plan.supplementItems.push({...value,origin:'coach'});save();renderSupplements();}}),'quiet'));};contents.append(supplements);renderSupplements();renderMeals();
  }else{contents.append(programmeEditor({plan,api,changed:save,language}));}

  recalculate();
 }
 render();return root;
}
export function previewPlan(plan,{language='en'}={}){return panel('Client preview',(body)=>{const copy=normalisePlan(clone(plan));body.append(e('h1',{},copy.title));if(copy.kind==='training')body.append(trainingView(copy,{language}));else{body.append(ringSummary(copy.meals,copy.targets,{onAnalysis:()=>analysis(copy)}),nutrientStrip(copy.meals,copy.displayNutrients,tab=>analysis(copy,copy.meals,{tab})));if(copy.instructions)body.append(p(copy.instructions,'planner-prose'));for(const [index,meal]of copy.meals.entries())body.append(mealCard(meal,{language,editable:false,open:index===0}));if(copy.supplements)body.append(e('h2',{},'Supplements'),p(copy.supplements,'planner-prose'));}},{wide:true});}
export function nutrientSettings(plan,changed){return panel('Nutrients & reference values',(body)=>{body.append(p('Choose compact summary nutrients. Reference percentages appear only when you enter a reference amount and its source.','muted'));for(const [key,def]of Object.entries(NUTRIENTS)){if(['kcal','protein','carbs','fat','fibre'].includes(key))continue;const checkbox=e('input',{type:'checkbox'});checkbox.checked=plan.displayNutrients.includes(key);checkbox.addEventListener('change',()=>{plan.displayNutrients=checkbox.checked?[...plan.displayNutrients,key]:plan.displayNutrients.filter(x=>x!==key);changed();});const row=e('div',{class:'planner-grid'},e('label',{class:'planner-checkbox'},checkbox,def.label),field('Reference '+def.unit,plan.references[key]?.value??'',value=>{plan.references[key]??={value:null,source:''};plan.references[key].value=value===''?null:Number(value);changed();},{type:'number',min:0,step:'any'}),field('Reference source / intended client group',plan.references[key]?.source||'',value=>{plan.references[key]??={value:null,source:''};plan.references[key].source=value;changed();}));body.append(row);}},{wide:true});}
export function normaliseEditorPlan(root,plan){
 validateFields(root);
 try{return normalisePlan(plan);}catch(error){
  const input=error.path?[...root.querySelectorAll('[data-plan-path]')].find(input=>input.dataset.planPath===error.path):null;
  if(input){for(let node=input.parentElement;node&&node!==root;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;input.focus();input.scrollIntoView({block:'center'});}
  throw error;
 }
}
export async function chooseMealTemplate(templates){return panel('Saved meals',(body,close)=>{
 const meals=templates.filter(t=>t.kind==='meal');if(!meals.length)body.append(p('No saved meal templates yet.'));
 for(const item of meals){const recipe=item.snapshot,count=recipe.servings||1;body.append(e('div',{class:'saved-plan-row'},e('div',{},e('strong',{},item.title),p('Whole recipe: '+count+' serving'+(count===1?'':'s')+' · '+macroText(nutrition([recipe])),'muted')),button('Choose servings',safe(async()=>{const servings=await askQuantity(item.title,'Servings to import',1,{hint:'Saved ingredient quantities and nutrients describe the whole recipe ('+count+' servings). Importing 1 serving uses 1/'+count+' of that recipe.'});if(servings!==null)close(portionMeal(recipe,servings));}),'quiet')));}
});}
