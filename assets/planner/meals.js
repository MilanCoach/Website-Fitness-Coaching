import {coachFoodSearch} from './coach-nutrition.js';
import {coachMenu} from '../training/coach-menu.js';
import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {getLanguage} from '../i18n/core.js';
import {nutritionText as nt} from './nutrition/locale.js';
import {action,sheet,workoutEditor} from '../training/editor.js';
import {template} from '../training/model.js';
import {tr} from '../training/locale.js';
import {e,button,p,field,panel,foodPicker,addIngredient,macroText,askText,safe,confirm} from './ui.js';
import {nutrientValue} from './ui.js';
import {nutrition,foodName,grams,availableUnits,selectedIngredient,quantity,clone,uid,MASS_UNITS} from './model.js';
export function ingredientRow(ingredient,{api,language=getLanguage(),changed=()=>{},remove,coach=false,editable=true,allowSwaps=true,preferredUnit=null}={}){
 const row=e('div',{class:'ingredient-row'}),actual=()=>ingredient.selectedSwap?ingredient.swaps.find(s=>s.id===ingredient.selectedSwap):ingredient;
 function render(){
  row.replaceChildren();const current=actual(),name=e('div',{class:'ingredient-name'});
  if(editable){const menu=e('select',{'aria-label':nt('Food and permitted alternatives')},e('option',{value:''},foodName(ingredient.food,language)),...(ingredient.swaps||[]).map(s=>e('option',{value:s.id},foodName(s.food,language)+' · '+s.quantity+' '+s.unit)),e('option',{value:'__other'},nt('Choose another food…')));menu.value=ingredient.selectedSwap||'';menu.addEventListener('change',safe(async()=>{if(menu.value==='__other'){const food=await foodPicker({api,language});if(!food){render();return;}ingredient.food=food;ingredient.quantity=100;ingredient.unit='g';ingredient.swaps=[];delete ingredient.selectedSwap;changed('client');}else{ingredient.selectedSwap=menu.value||undefined;changed('swap');}render();}));name.append(menu);if(coach&&allowSwaps)name.append(button(nt('Alternatives'),safe(async()=>{await alternatives(ingredient,{api,language,changed,coach:true});render();}),'ingredient-alternatives quiet'));}
  else name.append(e('strong',{},foodName(current.food,language)));
  let canonicalMass=grams(current);
  const format=value=>Number(value.toFixed(3));
  let displayUnit=preferredUnit&&MASS_UNITS[current.unit]&&MASS_UNITS[preferredUnit]?preferredUnit:current.unit;const displayQuantity=()=>grams(current)/grams({...current,quantity:1,unit:displayUnit});
  const amount=e('input',{type:'text',inputmode:'decimal',value:format(displayQuantity()),'aria-label':nt('Quantity of ')+foodName(current.food,language)}),units=e('select',{'aria-label':nt('Unit for ')+foodName(current.food,language)},availableUnits(current.food).map(unit=>e('option',{value:unit},unit)));units.value=displayUnit;
  amount.disabled=!editable;units.disabled=!editable;
  const invalid=e('small',{class:'planner-field-error',hidden:true}),metric=e('small',{class:'ingredient-grams'}),macros=e('div',{class:'ingredient-macros'});
  function update(){metric.hidden=coach&&document.body.classList.contains('mg-workspace')&&displayUnit==='g'&&!current.food.state;metric.textContent=Number(grams(current).toFixed(2))+' g'+(current.food.state?' · '+current.food.state:'')+(['cup','tbsp','tsp'].includes(current.unit)?_mgText(" · 240 mL cup / 15 mL tbsp / 5 mL tsp"):'');macros.replaceChildren();const totals=nutrition([{ingredients:[current]}]);for(const key of ['kcal','protein','carbs','fat'])macros.append(nutrientValue(totals[key],key==='kcal'?'kcal':({protein:'P',carbs:'C',fat:'F'}[key])));}
  amount.addEventListener('input',()=>{try{const n=quantity(amount.value);if(n>100000)throw new Error(nt('Quantity is too large.'));current.quantity=n;current.unit=displayUnit;canonicalMass=grams(current);amount.setCustomValidity('');amount.removeAttribute('aria-invalid');invalid.hidden=true;update();changed('client');}catch(error){amount.setCustomValidity(error.message);amount.setAttribute('aria-invalid','true');invalid.textContent=error.message+nt(' Last valid amount: ')+format(displayQuantity())+' '+displayUnit+'.';invalid.hidden=false;}});
  amount.addEventListener('change',()=>{if(!amount.checkValidity()){amount.value=format(displayQuantity());amount.setCustomValidity('');amount.removeAttribute('aria-invalid');invalid.textContent=nt('The quantity was not changed. Enter a valid amount to try again.');}});
  units.addEventListener('change',()=>{displayUnit=units.value;current.unit=displayUnit;const per=grams({...current,quantity:1});current.quantity=canonicalMass/per;amount.value=format(current.quantity);amount.setCustomValidity('');amount.removeAttribute('aria-invalid');invalid.hidden=true;update();changed('client');});
  name.append(metric,invalid);row.append(name,e('div',{class:'ingredient-quantity'},amount,units),macros);if(editable&&remove){const control=button('×',remove,'ingredient-remove quiet');control.setAttribute('aria-label',nt('Remove ')+foodName(current.food,language));row.append(control);}update();
  const notes=coach&&editable&&document.body.classList.contains('mg-workspace')?e('details',{class:'ingredient-notes'},e('summary',{},nt('Coach note'))):e('div',{class:'ingredient-notes'});authoredNotes(notes,ingredient,{coach,editable,changed});row.append(notes);
 }
 render();return row;
}
async function alternatives(ingredient,options){await panel(nt('Permitted alternatives'),(body)=>{const list=e('div'),render=()=>{list.replaceChildren();for(const alternative of ingredient.swaps||[])list.append(ingredientRow(alternative,{...options,coach:options.coach,allowSwaps:false,remove:()=>{ingredient.swaps=ingredient.swaps.filter(s=>s!==alternative);if(ingredient.selectedSwap===alternative.id)delete ingredient.selectedSwap;options.changed('client');render();}}));};body.append(p(nt('Set each alternative’s own quantity. Equal weights are not assumed to be equivalent.'),'muted'),list,button(nt('Add permitted food'),safe(async()=>{const value=await addIngredient(options);if(value){ingredient.swaps??=[];ingredient.swaps.push(value);options.changed('client');render();}})));render();},{wide:true});}
function authoredNotes(root,item,{coach=false,editable=true,changed=()=>{}}={}){
 item.notes||={coach:'',client:''};const own=coach?'coach':'client',other=coach?'client':'coach';
 if(item.notes[other])root.append(p((other==='coach'?nt('Coach note: '):nt('Client note: '))+item.notes[other],'planner-authored-note'));
 if(editable)root.append(field(coach?nt('Coach note'):nt('Your note'),item.notes[own],value=>{item.notes[own]=value;changed('notes');},{multiline:true}));
 else if(item.notes[own])root.append(p((own==='coach'?nt('Coach note: '):nt('Client note: '))+item.notes[own],'planner-authored-note'));
}
export function compactIngredient(ingredient,options={}){
 const row=e('div',{class:'ingredient-compact'}),openButton=e('button',{type:'button',class:'ingredient-open'});
 const render=()=>{const current=selectedIngredient(ingredient),totals=nutrition([{ingredients:[current]}]);openButton.replaceChildren(e('span',{class:'ingredient-compact-name'},e('strong',{},foodName(current.food,options.language)),e('small',{},current.quantity+' '+current.unit+(current.unit==='g'?'':' · '+Number(grams(current).toFixed(2))+' g')),ingredient.notes?.coach||ingredient.notes?.client?e('small',{class:'ingredient-note-indicator','aria-label':nt('Ingredient has notes')},nt('Note')):null));row.replaceChildren(openButton,e('span',{class:'ingredient-compact-energy'},nutrientValue(totals.kcal,'kcal')));};
 openButton.addEventListener('click',safe(async()=>{await panel(foodName(selectedIngredient(ingredient).food,options.language),(body,close)=>{
  const detail=ingredientRow(ingredient,{...options,changed:kind=>{options.changed?.(kind);render();},remove:options.remove?()=>{options.remove();close(true);}:null});body.append(detail);

 });render();}));render();return row;
}
export function mealCard(meal,{api,language=getLanguage(),changed=()=>{},coach=false,editable=true,remove,duplicate,move,saveMeal,open=false,preferredUnit=null,compact=false}={}){
 meal.notes||={coach:'',client:''};
 const root=e('details',{class:'planner-meal'+(compact?' diary-meal':''),open,'data-meal-id':meal.id}),heading=e('summary'),title=editable?button(meal.name,safe(async()=>{const value=await askText(nt('Rename meal'),nt('Meal name'),meal.name);if(value===null)return;if(!value.trim())throw new Error(nt('Enter a meal name.'));meal.name=value.trim();change('client');}),'meal-name quiet'):e('strong',{},meal.name),summary=e('span',{class:'meal-summary'}),body=e('div',{class:'planner-meal-body'}),list=e('div',{class:'ingredient-list'}),notes=e('div',{class:'meal-notes'});
 const instructions=()=>panel(nt('Cooking instructions'),box=>{if(editable)box.append(field(nt('Preparation & instructions'),meal.instructions,value=>{meal.instructions=value;change('client');},{multiline:true}));else box.append(p(meal.instructions,'planner-prose'));}),instructionsButton=button(nt('Cooking instructions'),instructions,'cooking-instructions quiet');
 const refresh=()=>{title.textContent=meal.name;instructionsButton.hidden=compact&&!meal.instructions;root.querySelector('.meal-menu')?.setAttribute('aria-label',nt('Actions for ')+meal.name);const values=nutrition([meal]);summary.replaceChildren(...(compact?['kcal']:['kcal','protein','carbs','fat']).map(key=>nutrientValue(values[key],key==='kcal'?'kcal':({protein:'P',carbs:'C',fat:'F'}[key]))));notes.replaceChildren();for(const [author,label]of [['coach',nt('Coach note')],['client',nt('Client note')]])if(meal.notes[author])notes.append(p(label+': '+meal.notes[author],'planner-authored-note'));},change=kind=>{refresh();changed(kind);};
 if(compact)heading.addEventListener('click',event=>event.preventDefault());
 if(editable)title.addEventListener('click',event=>event.stopPropagation());
 heading.append(e('span',{class:'meal-title'},title),summary);root.append(heading,body);
 if(coach&&meal.originalName&&meal.originalName!==meal.name)heading.querySelector('.meal-title').append(e('small',{class:'planner-authored-note'},_mgFormat("(Renamed from: {value1})", {value1: meal.originalName})));
 if(editable){const menu=button('⋯',safe(async event=>{if(coach&&document.body.classList.contains('mg-workspace')){coachMenu({anchor:event.currentTarget,title:meal.name,items:[...(duplicate?[{label:nt('Duplicate meal'),run:duplicate}]:[]),...(move?[{label:nt('Move earlier'),run:()=>move(-1)},{label:nt('Move later'),run:()=>move(1)}]:[]),{label:nt('Edit coach note'),run:async()=>{const note=await askText(nt('Meal note'),nt('Coach note'),meal.notes.coach,{multiline:true});if(note!==null){meal.notes.coach=note;change('notes');}}},...(saveMeal?[{label:nt('Save meal / recipe'),run:()=>saveMeal(meal)}]:[]),...(remove?[null,{label:nt('Remove meal'),danger:true,run:async()=>{if(await confirm(nt('Remove meal'),nt('Remove this meal from this editable copy?')))remove();}}]:[])]});return;}await panel(nt('Meal actions'),(box,close)=>{
  if(duplicate)box.append(button(nt('Duplicate meal'),()=>{duplicate();close(true);},'quiet'));
  if(move)box.append(button(nt('Move earlier'),()=>{move(-1);close(true);},'quiet'),button(nt('Move later'),()=>{move(1);close(true);},'quiet'));
  box.append(button(coach?nt('Edit coach note'):nt('Edit your note'),safe(async()=>{const own=coach?'coach':'client',note=await askText(nt('Meal note'),coach?nt('Coach note'):nt('Your note'),meal.notes[own],{multiline:true});if(note!==null){meal.notes[own]=note;change('notes');close(true);}}),'quiet'));
  if(compact)box.append(button(nt('Cooking instructions'),safe(async()=>{close(true);await instructions();}),'quiet'));
  if(saveMeal)box.append(button(nt('Save meal / recipe'),()=>{saveMeal(meal);close(true);},'quiet'));
  if(remove)box.append(button(nt('Remove meal'),safe(async()=>{if(await confirm(nt('Remove meal'),nt('Remove this meal from this editable copy?'))){remove();close(true);}}),'quiet'));
 });}),'meal-menu quiet');menu.setAttribute('aria-label',nt('Actions for ')+meal.name);menu.setAttribute('aria-haspopup',coach&&document.body.classList.contains('mg-workspace')?'menu':'dialog');menu.addEventListener('click',event=>event.stopPropagation());heading.append(menu);}
 const renderIngredients=()=>{list.replaceChildren();for(const ingredient of meal.ingredients)list.append((coach&&editable&&document.body.classList.contains('mg-workspace')?ingredientRow:compactIngredient)(ingredient,{api,language,changed:change,coach,editable,preferredUnit,remove:editable?()=>{meal.ingredients=meal.ingredients.filter(row=>row!==ingredient);change('client');renderIngredients();}:null}));};
 body.append(notes,list);const footer=e('div',{class:'nutrition-meal-actions'});if(editable)footer.append(button(nt('+ Add food'),safe(async()=>{const ingredient=await addIngredient({api,language});if(ingredient){meal.ingredients.push(ingredient);change('client');renderIngredients();}}),'add-food quiet'));
 if(coach&&editable&&document.body.classList.contains('mg-workspace'))body.append(e('details',{class:'audit-preparation'},e('summary',{},nt('Cooking instructions')),field(nt('Preparation & instructions'),meal.instructions,value=>{meal.instructions=value;change('client');},{multiline:true})));else if(editable||meal.instructions)footer.append(instructionsButton);if(coach&&editable&&document.body.classList.contains('mg-workspace')){footer.prepend(coachFoodSearch({meal,api,language,changed:()=>{change('client');renderIngredients();}}));footer.querySelector('.add-food')?.classList.add('coach-food-browse');}body.append(footer);
 renderIngredients();refresh();return root;
}
export function newMeal(){return {id:uid(),name:nt('New Meal'),notes:{coach:'',client:''},instructions:'',ingredients:[],servings:1};}
export function trainingView(plan,{language=getLanguage(),weightUnit='kg'}={}){
 const root=e('div',{class:'training-view training-surface'});if(plan.instructions)root.append(action(tr(language,'instructions'),()=>sheet(tr(language,'instructions'),body=>body.append(p(plan.instructions,'planner-prose')),language)));
 for(const routine of plan.routines)root.append(e('section',{class:'training-template-card'},e('h2',{},routine.name),workoutEditor({value:template(routine,language),mode:'reference',language,weightUnit})));return root;
}
