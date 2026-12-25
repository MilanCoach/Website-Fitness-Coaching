import {nutritionText as _mgText} from './nutrition/locale.js';
import {clone,grams,nutrientFactor,selectedIngredient,foodName,nutrition,nutrientText} from './model.js';
import {planTemplates,planDay} from './nutrition/day-templates.js';
import {noteValue,mealPreparation,mealNotes} from './nutrition/core.js';
const amount=ingredient=>ingredient?foodName(ingredient.food)+' · '+ingredient.quantity+' '+ingredient.unit:'—';
export function mealPlanDifferences(original,requested){
 if(original.dayTemplates?.length||requested.dayTemplates?.length){const before=new Map(planTemplates(original).map(day=>[day.id,day])),after=new Map(planTemplates(requested).map(day=>[day.id,day]));return [...new Set([...before.keys(),...after.keys()])].flatMap(id=>{const a=before.get(id),b=after.get(id);if(!a||!b)return [{key:'template:'+id+':presence',templateId:id,meal:b?.name||a?.name,item:b?_mgText("Day template added"):_mgText("Day template removed"),before:a?.name||'—',after:b?.name||'—'}];return mealPlanDifferences(planDay(original,id),planDay(requested,id)).map(change=>({...change,key:'template:'+id+':'+change.key,templateId:id,templateName:b.name}));});}

 const changes=[],before=new Map((original.meals||[]).map(meal=>[meal.id,meal])),after=new Map((requested.meals||[]).map(meal=>[meal.id,meal]));
 for(const id of new Set([...before.keys(),...after.keys()])){
  const a=before.get(id),b=after.get(id),meal=b?.name||a?.name;
  if(!a||!b){changes.push({key:'meal:'+id+':presence',meal,item:a?_mgText("Meal removed"):_mgText("Meal added"),before:a?a.ingredients.map(item=>amount(selectedIngredient(item))).join('; '):'—',after:b?b.ingredients.map(item=>amount(selectedIngredient(item))).join('; '):'—'});continue;}
  for(const [key,label]of Object.entries({name:'Meal name',instructions:_mgText("Cooking instructions")})){const first=key==='instructions'?noteValue(a,'preparation',mealPreparation(a)):a[key],next=key==='instructions'?noteValue(b,'preparation',mealPreparation(b)):b[key];if((first||'')!==(next||''))changes.push({key:'meal:'+id+':'+key,meal,item:label,before:first||'—',after:next||'—'});}
  const firstNotes=noteValue(a,'notes',mealNotes(a)),nextNotes=noteValue(b,'notes',mealNotes(b));if(firstNotes!==nextNotes)changes.push({key:'meal:'+id+':notes',meal,item:_mgText("Meal notes"),before:firstNotes||'—',after:nextNotes||'—'});
  for(const author of ['coach','client'])if((a.notes?.[author]||'')!==(b.notes?.[author]||''))changes.push({key:'meal:'+id+':note:'+author,meal,item:author==='coach'?_mgText("Coach note"):_mgText("Client note"),before:a.notes?.[author]||'—',after:b.notes?.[author]||'—'});
  const aItems=new Map(a.ingredients.map(item=>[item.id,selectedIngredient(item)])),bItems=new Map(b.ingredients.map(item=>[item.id,selectedIngredient(item)]));
  if(aItems.size===bItems.size&&[...aItems.keys()].every(id=>bItems.has(id))&&JSON.stringify([...aItems.keys()])!==JSON.stringify([...bItems.keys()]))changes.push({key:'meal:'+id+':ingredient-order',meal,item:_mgText("Ingredient order"),before:[...aItems.values()].map(item=>foodName(item.food)).join(' → '),after:[...bItems.values()].map(item=>foodName(item.food)).join(' → ')});
  for(const ingredientId of new Set([...aItems.keys(),...bItems.keys()])){
   const first=aItems.get(ingredientId),next=bItems.get(ingredientId);
   if(!first||!next||first.food.id!==next.food.id||foodName(first.food)!==foodName(next.food)||Math.abs(nutrientFactor(first)-nutrientFactor(next))>0.00000001||JSON.stringify(first.food.nutrients)!==JSON.stringify(next.food.nutrients)||JSON.stringify(first.notes)!==JSON.stringify(next.notes))changes.push({key:'ingredient:'+id+':'+ingredientId,meal,item:!first?_mgText("Ingredient added"):!next?_mgText("Ingredient removed"):_mgText("Ingredient changed"),before:amount(first),after:amount(next)});
  }
 }
 if(JSON.stringify([...before.keys()])!==JSON.stringify([...after.keys()])&&before.size===after.size&&[...before.keys()].every(id=>after.has(id)))changes.push({key:'plan:meal-order',meal:'Plan',item:_mgText("Meal order"),before:[...before.values()].map(row=>row.name).join(' → '),after:[...after.values()].map(row=>row.name).join(' → ')});
 for(const [key,label]of Object.entries({instructions:_mgText("General instructions"),supplements:'Supplements'}))if((original[key]||'')!==(requested[key]||''))changes.push({key:'plan:'+key,meal:'Plan',item:label,before:original[key]||'—',after:requested[key]||'—'});
 return changes.map(change=>({...change,note:requested.changeNotes?.[change.key]||''}));
}
export function changedNutritionTotals(original,requested){
 const a=nutrition(original.meals),b=nutrition(requested.meals);return ['kcal','protein','carbs','fat'].map(key=>({key,before:nutrientText(a[key]),after:nutrientText(b[key]),difference:a[key].partial||b[key].partial||a[key].value===null||b[key].value===null?'Unknown':Number((b[key].value-a[key].value).toFixed(1))}));
}
// A meal-level request can include individual changes from other meals. Keep
// unchecked changes out of the immutable snapshot sent to the coach.
export function selectedNutritionChanges(original,requested,keys){
 const plan=clone(original),chosen=new Set(keys),requestedMeals=new Map(requested.meals.map(meal=>[meal.id,meal]));
 for(const change of mealPlanDifferences(original,requested)){
  if(!chosen.has(change.key))continue;const [kind,id,field,author]=change.key.split(':');
  if(kind==='plan'){if(id==='meal-order'){const order=requested.meals.map(meal=>meal.id);plan.meals.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));}else plan[id]=clone(requested[id]);continue;}
  const next=requestedMeals.get(id),at=plan.meals.findIndex(meal=>meal.id===id);
  if(kind==='meal'&&field==='presence'){if(at>=0)plan.meals.splice(at,1);if(next)plan.meals.splice(Math.min(at<0?requested.meals.indexOf(next):at,plan.meals.length),0,clone(next));continue;}
  const meal=plan.meals[at];if(!meal||!next)continue;
  if(kind==='ingredient'){const before=meal.ingredients.findIndex(item=>item.id===field),replacement=next.ingredients.find(item=>item.id===field);if(before>=0)meal.ingredients.splice(before,1);if(replacement)meal.ingredients.splice(before<0?meal.ingredients.length:before,0,clone(replacement));continue;}
  if(field==='ingredient-order'){const order=next.ingredients.map(item=>item.id);meal.ingredients.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));}
  else if(field==='note'){meal.notes??={};meal.notes[author]=next.notes?.[author]||'';}
  else if(field==='instructions'||field==='notes'){const key=field==='instructions'?'preparation':'notes';meal.noteEdits??={};meal.noteEdits[key]=clone(next.noteEdits?.[key])||{original:field==='instructions'?mealPreparation(meal):mealNotes(meal),value:field==='instructions'?noteValue(next,'preparation',mealPreparation(next)):noteValue(next,'notes',mealNotes(next))};}
  else meal[field]=clone(next[field]);
 }
 return plan;
}
