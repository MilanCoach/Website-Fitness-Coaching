import {grams,selectedIngredient,foodName,nutrition,nutrientText} from './model.js';
const amount=ingredient=>ingredient?foodName(ingredient.food)+' · '+Number(grams(ingredient).toFixed(2))+' g':'—';
export function mealPlanDifferences(original,requested){
 const changes=[],before=new Map((original.meals||[]).map(meal=>[meal.id,meal])),after=new Map((requested.meals||[]).map(meal=>[meal.id,meal]));
 for(const id of new Set([...before.keys(),...after.keys()])){
  const a=before.get(id),b=after.get(id),meal=b?.name||a?.name;
  if(!a||!b){changes.push({key:'meal:'+id+':presence',meal,item:a?'Meal removed':'Meal added',before:a?a.ingredients.map(item=>amount(selectedIngredient(item))).join('; '):'—',after:b?b.ingredients.map(item=>amount(selectedIngredient(item))).join('; '):'—'});continue;}
  for(const [key,label]of Object.entries({name:'Dish name',label:'Meal label',timing:'Timing',instructions:'Instructions'}))if((a[key]||'')!==(b[key]||''))changes.push({key:'meal:'+id+':'+key,meal,item:label,before:a[key]||'—',after:b[key]||'—'});
  const aItems=new Map(a.ingredients.map(item=>[item.id,selectedIngredient(item)])),bItems=new Map(b.ingredients.map(item=>[item.id,selectedIngredient(item)]));
  for(const ingredientId of new Set([...aItems.keys(),...bItems.keys()])){
   const first=aItems.get(ingredientId),next=bItems.get(ingredientId);
   if(!first||!next||first.food.id!==next.food.id||foodName(first.food)!==foodName(next.food)||Math.abs(grams(first)-grams(next))>0.000001||JSON.stringify(first.food.nutrients)!==JSON.stringify(next.food.nutrients))changes.push({key:'ingredient:'+id+':'+ingredientId,meal,item:!first?'Ingredient added':!next?'Ingredient removed':'Ingredient changed',before:amount(first),after:amount(next)});
  }
 }
 for(const [key,label]of Object.entries({instructions:'General instructions',supplements:'Supplements'}))if((original[key]||'')!==(requested[key]||''))changes.push({key:'plan:'+key,meal:'Plan',item:label,before:original[key]||'—',after:requested[key]||'—'});
 return changes.map(change=>({...change,note:requested.changeNotes?.[change.key]||''}));
}
export function changedNutritionTotals(original,requested){
 const a=nutrition(original.meals),b=nutrition(requested.meals);return ['kcal','protein','carbs','fat'].map(key=>({key,before:nutrientText(a[key]),after:nutrientText(b[key]),difference:a[key].partial||b[key].partial||a[key].value===null||b[key].value===null?'Unknown':Number((b[key].value-a[key].value).toFixed(1))}));
}
