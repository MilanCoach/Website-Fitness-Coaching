import {e,button,p,safe,downloadBlob} from './ui.js';
import {nutrientText,foodName,grams,selectedIngredient} from './model.js';
export function weeklyNutrition(summary,{api,clientId}={}){
 const root=e('section',{class:'planner planner-home-card'},e('div',{class:'planner-section-head'},e('h2',{},'Nutrition · '+summary.start+' – '+summary.end),clientId?button('Export diary CSV',safe(async()=>{const response=await fetch('/api/onboarding/admin/plans/week-csv',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId,start:summary.start,end:summary.end})});if(!response.ok)throw new Error('Diary export unavailable.');downloadBlob(await response.blob(),'nutrition-'+summary.start+'-'+summary.end+'.csv');}),'quiet'):null));
 if(summary.currentPlan?.plan.mode==='meal-plan'){
  root.append(p('Meal plan · reference versions. This view does not imply consumption.','muted'));
  const renderPlan=(plan,label)=>{const group=e('details',{open:true},e('summary',{},label));for(const meal of plan.meals){const details=e('details',{},e('summary',{},meal.name));for(const original of meal.ingredients){const ingredient=selectedIngredient(original);details.append(p(foodName(ingredient.food)+' · '+Number(grams(ingredient).toFixed(2))+' g'+(original.selectedSwap?' · selected alternative':'')));}if(meal.instructions)details.append(p(meal.instructions,'planner-prose'));group.append(details);}root.append(group);};
  renderPlan(summary.currentPlan.plan,'Coach-issued plan · v'+summary.currentPlan.sequence);
  if(summary.personalPlan){root.append(p(summary.personalPlan.changes?.clientChanges?'Client changes — not reviewed':'Approved alternatives selected','planner-changes'));renderPlan(summary.personalPlan.plan,'Client personal copy');}
  return root;
 }
 const table=e('table',{class:'planner-table'},e('thead',{},e('tr',{},['Day','Entries','kcal / target','Protein / target','Carbs / target','Fat / target'].map(label=>e('th',{},label))))),body=e('tbody');
 for(const day of summary.days){body.append(e('tr',{},e('td',{},day.date),e('td',{},day.status==='unlogged'?'Unlogged':'With entries'),...['kcal','protein','carbs','fat'].map(key=>e('td',{},day.totals?nutrientText(day.totals[key])+' / '+(day.targets[key]??'—'):'— / '+(day.targets[key]??'—')))));}
 table.append(body);root.append(e('div',{class:'planner-table-scroll'},table),p('Averages across '+(summary.daysWithEntries||0)+' days with entries: '+['kcal','protein','carbs','fat'].map(key=>nutrientText(summary.averages[key])+(key==='kcal'?' kcal':' g '+key)).join(' · '),'muted'));
 for(const item of summary.days){if(!item.day?.meals.length)continue;const detail=e('details',{},e('summary',{},item.date+' · meals and quantities'));for(const meal of item.day.meals){detail.append(e('h3',{},meal.name));for(const original of meal.ingredients){const ingredient=selectedIngredient(original);detail.append(p(foodName(ingredient.food)+' · '+Number(grams(ingredient).toFixed(2))+' g'));}if(meal.instructions)detail.append(p(meal.instructions,'planner-prose'));}root.append(detail);}return root;
}
