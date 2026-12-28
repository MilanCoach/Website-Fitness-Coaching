import {e,button,p,safe,macroText} from './ui.js';
import {clone,foodName,nutrition,uid} from './model.js';
import {loadCatalogue,searchFoods} from './catalogue.js';
import {nutritionText as t} from './nutrition/locale.js';

// Arrange the real day editor and its controls; all edits retain their original
// validation, unit conversions, day scopes and publication semantics.
export function coachNutritionLayout({host,inner,getDays,getSelectedDay,selectDay,addDay,controls,wideNotes}){
 host.classList.add('coach-nutrition-shell');
 const top=e('div',{class:'coach-nutrition-top'}),layout=e('div',{class:'coach-nutrition-layout'}),rail=e('aside',{class:'coach-nutrition-rail','aria-label':t('Day templates')}),dayList=e('div'),mealList=e('div'),main=e('section',{class:'coach-nutrition-main'}),settings=e('details',{class:'coach-nutrition-options'},e('summary',{},t('Plan settings'))),settingsBody=e('div'),title=inner.querySelector('.planner-editor-title');
 settings.append(settingsBody);if(title)top.append(title);host.prepend(top,layout);layout.append(rail,main);main.append(inner,settings);rail.append(e('h3',{},t('Day templates')),dayList,button(t('+ Add day template'),safe(addDay),'quiet'),e('h3',{},t('Meals for the day')),mealList);
 if(controls){const dayOptions=e('details',{class:'coach-day-options'},e('summary',{},t('Day template')));controls.querySelector('select')?.closest('label')?.remove();dayOptions.append(controls);rail.append(dayOptions);}if(wideNotes)settingsBody.append(wideNotes);
 let selectedMeal=null,count=0,modes=null,totals=null,actions=null;
 function refresh({preferredMeal}={}){
  const currentModes=inner.querySelector('.audit-nutrition-modes');if(currentModes){modes?.remove();modes=currentModes;top.append(modes);}
  const currentTotals=inner.querySelector('.audit-nutrition-totals');if(currentTotals){totals=currentTotals;top.append(totals);}if(modes&&totals)top.insertBefore(modes,totals);
  const moved=[...inner.querySelectorAll(':scope>div:last-child>.planner-grid,:scope>div:last-child>.planner-note')];if(moved.length){settingsBody.replaceChildren(...(wideNotes?[wideNotes]:[]),...moved);}
  const mealCards=[...inner.querySelectorAll('.planner-meal')],days=getDays();if(preferredMeal)selectedMeal=preferredMeal;else if(mealCards.length>count&&count)selectedMeal=mealCards.at(-1)?.dataset.mealId;if(!mealCards.some(node=>node.dataset.mealId===selectedMeal))selectedMeal=mealCards[0]?.dataset.mealId;count=mealCards.length;
  dayList.replaceChildren();for(const day of days){const b=button('',()=>selectDay(day.id),'coach-nutrition-choice');b.append(e('strong',{},day.name),e('small',{},macroText(nutrition(day.meals))));b.setAttribute('aria-pressed',String(day.id===getSelectedDay()));dayList.append(b);}
  mealList.replaceChildren();for(const card of mealCards){const name=card.querySelector('.meal-name')?.textContent||card.querySelector('.meal-title')?.textContent||'',b=button('',()=>{selectedMeal=card.dataset.mealId;refresh();},'coach-nutrition-choice');b.append(e('strong',{},name),e('small',{},[...(card.querySelector('.meal-summary')?.children||[])].map(node=>node.textContent).join(' · ')));b.setAttribute('aria-pressed',String(card.dataset.mealId===selectedMeal));mealList.append(b);card.hidden=card.dataset.mealId!==selectedMeal;card.open=true;}
  const currentActions=inner.querySelector('[data-coach-meal-actions]');if(currentActions){actions?.remove();actions=currentActions;rail.append(actions);}
  host.dataset.nutritionMode=modes?.querySelector('[aria-pressed=true]')?.textContent===t('Calories & macros targets')?'targets':'meal-plan';if(actions)actions.hidden=host.dataset.nutritionMode==='targets';
 }
 refresh();return {refresh};
}

export function coachFoodSearch({meal,api,language,changed}){
 const input=e('input',{type:'search','aria-label':t('Search foods'),placeholder:t('Search foods'),autocomplete:'off'}),results=e('div',{class:'coach-food-results',role:'region','aria-label':t('Food search results'),hidden:true}),root=e('div',{class:'coach-food-search'},input,results);let source=null,serial=0;
 input.addEventListener('input',safe(async()=>{const marker=++serial,query=input.value.trim();if(!query){results.replaceChildren();results.hidden=true;return;}results.hidden=false;results.replaceChildren(p(t('Loading…'),'muted'));source??=Promise.all([loadCatalogue(),api?api('foods'):Promise.resolve({foods:[]})]).then(([catalogue,custom])=>[...(custom.foods||custom.entries?.filter(row=>!row.archived_at).map(row=>row.food)||[]),...catalogue.foods]).catch(error=>{source=null;throw error;});const foods=await source;if(marker!==serial)return;results.replaceChildren();for(const food of searchFoods(foods,query,language,8)){const b=button('',()=>{meal.ingredients.push({id:uid(),food:clone(food),quantity:100,unit:'g',swaps:[]});input.value='';results.hidden=true;results.replaceChildren();serial++;changed();input.focus();},'coach-food-result');b.append(e('strong',{},foodName(food,language)),e('small',{},macroText(nutrition([{ingredients:[{food,quantity:100,unit:'g'}]}]))+' / 100 g'));results.append(b);}if(!results.childElementCount)results.append(p(t('No foods found.'),'muted'));}));
 input.addEventListener('keydown',event=>{if(event.key==='Escape'){serial++;results.hidden=true;results.replaceChildren();}if(event.key==='ArrowDown'){event.preventDefault();results.querySelector('button')?.focus();}});return root;
}
