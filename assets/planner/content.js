import {clone,normalisePlan,uid} from './model.js';
export const modifiedPlan=(base,draft)=>{
 const content=value=>{const plan=normalisePlan(value);return {meals:plan.meals,instructions:plan.instructions,supplements:plan.supplements,changeNotes:plan.changeNotes||{}};};
 return JSON.stringify(content(base))!==JSON.stringify(content(draft));
};
export const copyMeal=meal=>({...clone(meal),id:uid(),copiedFrom:meal.copiedFrom||meal.id,ingredients:meal.ingredients.map(item=>({...clone(item),id:uid(),copiedFrom:item.copiedFrom||item.id}))});
export const importPlanMeals=(existing,plan,mode='replace')=>[...(mode==='add'?clone(existing):[]),...plan.meals.map(copyMeal)];
// Notes are separate fields with a fixed author; clients and coaches edit only their side.
export function protectNotes(plan,sources,author='client'){
 const protectedAuthor=author==='client'?'coach':'client',plans=(Array.isArray(sources)?sources:[sources]).filter(Boolean);
 const allMeals=value=>(value.meals||[]).flatMap(meal=>[meal,...(meal.copiedMeals||[])]);
 const allIngredients=value=>(value.meals||[]).flatMap(meal=>(meal.ingredients||[]).flatMap(item=>[item,...(item.swaps||[])]));
 const notesFor=(item,kind)=>{
  const items=plans.flatMap(source=>kind==='meal'?allMeals(source):allIngredients(source));
  const note=row=>row?.notes?.[protectedAuthor]||(protectedAuthor==='coach'&&row?.timing?'Timing: '+String(row.timing).trim().slice(0,200):'');
  const existing=items.find(row=>row.id===item.id);if(existing)return note(existing);
  const origins=item.copiedFrom?items.filter(row=>row.id===item.copiedFrom):[];
  // A new copy can retain an earlier authorized source's note. Existing rows
  // always use their stored author's note, so the other party cannot edit it.
  return note(origins.find(row=>note(row)===(item.notes?.[protectedAuthor]||''))||origins[0]);
 };
 for(const meal of allMeals(plan)){meal.notes||={coach:'',client:''};meal.notes[protectedAuthor]=notesFor(meal,'meal');if(author==='client'){const original=plans.flatMap(allMeals).find(row=>row.id===meal.id||row.id===meal.copiedFrom);if(original){meal.originalName=original.originalName||original.name;if(original.coachVersion)meal.coachVersion=original.coachVersion;}}for(const ingredient of (meal.ingredients||[]).flatMap(item=>[item,...(item.swaps||[])])){ingredient.notes||={coach:'',client:''};ingredient.notes[protectedAuthor]=notesFor(ingredient,'ingredient');}}
 return plan;
}
