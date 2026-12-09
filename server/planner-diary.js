import {json,fail,clean} from './onboarding-core.js';
import {clone,uid,normaliseMeal,normalisePlan,makeDiary,diaryTotals,dayStatus,dateRange,NUTRIENTS,csvCell,shoppingList,planChanges,nutrientText} from '../assets/planner/model.js';
import {validate,plannerEvent} from './planner-store.js';
export function createPlannerDiary({now=()=>Date.now(),store}){
 const db=env=>env.ONBOARDING_DB;
 const personal=async(env,id,source='adjustments')=>(await db(env).prepare("SELECT * FROM planner_templates WHERE client_id=?1 AND scope='client' AND kind='personal-plan' AND ((?2='own' AND id=?3) OR (?2='adjustments' AND id<>?3)) ORDER BY updated_at DESC LIMIT 1").bind(id,source,'own:'+id).first());
 async function personalPlan(env,id,{source='adjustments'}={}){const row=await personal(env,id,source);return row?{id:row.id,revision:row.revision,updatedAt:row.updated_at,...JSON.parse(row.snapshot)}:null;}
 async function savePersonal(env,id,input,actor){
  const base=await store.version(env,input.baseVersionId,id);if(base.kind!=='nutrition')fail('nutrition_plan_required');
  const source=input.source==='own'?'own':'adjustments';
  const plan=validate(()=>normalisePlan({...input.plan,kind:'nutrition',mode:source==='own'?'meal-plan':base.plan.mode,targets:base.plan.targets,references:base.plan.references,displayNutrients:base.plan.displayNutrients}));
  const previous=await personal(env,id,source);if((input.revision||0)!==(previous?.revision||0))fail('planner_conflict',409);
  const templateId=previous?.id||(source==='own'?'own:':'personal:')+id,snapshot=JSON.stringify({source,baseVersionId:base.id,plan,changes:planChanges(base.plan,plan)}),stamp=now();
  const row=await db(env).prepare("INSERT INTO planner_templates (id,client_id,scope,kind,title,snapshot,revision,created_at,updated_at,author) VALUES (?1,?2,'client','personal-plan',?3,?4,1,?5,?5,?6) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot,title=excluded.title,revision=planner_templates.revision+1,updated_at=excluded.updated_at WHERE planner_templates.revision=?7 RETURNING revision").bind(templateId,id,plan.title,snapshot,stamp,actor,input.revision||0).first();if(!row)fail('planner_conflict',409);
  await plannerEvent(env,{clientId:id,subjectId:templateId,kind:'personal_plan_saved',actor,at:stamp,detail:{baseVersionId:base.id,revision:row.revision}}).run();return personalPlan(env,id,{source});
 }
 async function restore(env,id,actor,{source='adjustments'}={}){await db(env).prepare("DELETE FROM planner_templates WHERE client_id=?1 AND scope='client' AND kind='personal-plan' AND ((?2='own' AND id=?3) OR (?2='adjustments' AND id<>?3))").bind(id,source,'own:'+id).run();await plannerEvent(env,{clientId:id,kind:'personal_plan_restored',actor,at:now()}).run();return {ok:true};}
 async function baseForDate(env,id,date){
  // The end of the selected Berlin calendar date, with an explicit timezone offset.
  const end=Date.parse(date+'T23:59:59+01:00')+(date>='2000'&&new Intl.DateTimeFormat('en',{timeZone:'Europe/Berlin',timeZoneName:'shortOffset'}).format(new Date(date+'T12:00:00Z')).includes('GMT+2')?-3600000:0);
  const row=await db(env).prepare("SELECT id FROM planner_versions WHERE client_id=?1 AND kind='nutrition' AND published_at<=?2 ORDER BY sequence DESC LIMIT 1").bind(id,end).first();return row?store.version(env,row.id,id):null;
 }
 async function getDay(env,id,date){validate(()=>dateRange(date,date));const row=await db(env).prepare('SELECT * FROM planner_diaries WHERE client_id=?1 AND date=?2').bind(id,date).first();if(row)return {...JSON.parse(row.snapshot),revision:row.revision,updatedAt:row.updated_at};
  const version=await baseForDate(env,id,date),latest=await store.latest(env,id,'nutrition');if(!version&&!latest)fail('nutrition_plan_required',409);return {...makeDiary(version||latest,date),meals:[]};
 }
 async function saveDay(env,id,input,actor){
  const date=input.day?.date;validate(()=>dateRange(date,date));const latest=await store.latest(env,id,'nutrition');if(!latest)fail('nutrition_plan_required',409);
  const previous=await getDay(env,id,date);if(input.day.revision!==previous.revision)fail('planner_conflict',409);
  const meals=validate(()=>{if(!Array.isArray(input.day.meals)||input.day.meals.length>50)throw new Error('Use at most 50 meals per day.');return input.day.meals.map(m=>({...normaliseMeal(m),logged:true,changeKind:'client'}));});
  const day={date,planId:previous.planId,targets:clone(previous.targets),mode:previous.mode,meals,complete:false,revision:previous.revision+1},stamp=now(),snapshot=JSON.stringify(day);
  const result=await db(env).batch([
   db(env).prepare('INSERT INTO planner_diaries (client_id,date,snapshot,revision,updated_at,updated_by) VALUES (?1,?2,?3,1,?4,?5) ON CONFLICT(client_id,date) DO UPDATE SET snapshot=excluded.snapshot,revision=planner_diaries.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE planner_diaries.revision=?6 RETURNING revision').bind(id,date,snapshot,stamp,actor,previous.revision),
   db(env).prepare('INSERT INTO planner_diary_history (id,client_id,date,revision,snapshot,actor,created_at) SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS(SELECT 1 FROM planner_diaries WHERE client_id=?2 AND date=?3 AND revision=?4 AND snapshot=?5) ON CONFLICT(client_id,date,revision) DO NOTHING').bind(uid(),id,date,day.revision,snapshot,actor,stamp)
  ]);if(!result[0].results?.length)fail('planner_conflict',409);return getDay(env,id,date);
 }
 async function week(env,id,start,end,{maxDays=62}={}){
  const dates=validate(()=>dateRange(start,end,maxDays)),rows=(await db(env).prepare('SELECT date,snapshot,revision FROM planner_diaries WHERE client_id=?1 AND date>=?2 AND date<=?3 ORDER BY date').bind(id,start,end).all()).results||[],days=[];
  for(const date of dates){const row=rows.find(row=>row.date===date),day=row?{...JSON.parse(row.snapshot),revision:row.revision}:null,version=day?null:await baseForDate(env,id,date);days.push({date,status:day?.meals?.length?'with-entries':'unlogged',targets:day?.targets||version?.plan.targets||{},day,totals:day?.meals?.length?diaryTotals(day):null});}
  const completed=days.filter(day=>day.status==='with-entries'),averages={};
  for(const key of Object.keys(NUTRIENTS)){const totals=completed.map(day=>day.totals[key]);averages[key]={value:completed.length&&totals.every(t=>t.value!==null)?totals.reduce((sum,t)=>sum+t.value,0)/completed.length:null,partial:totals.some(t=>t.partial),days:completed.length};}
  const versions=await store.versions(env,id);return {start,end,days,averages,daysWithEntries:completed.length,currentPlan:versions.find(v=>v.kind==='nutrition')||null,personalPlan:await personalPlan(env,id),ownPlan:await personalPlan(env,id,{source:'own'})};
 }
 function weekCSV(summary){
  const rows=[['Date','Status','Calories','Target kcal','Protein g','Target protein g','Carbs g','Target carbs g','Fat g','Target fat g','Dish','Food','Grams','Changes']];
  for(const item of summary.days){const macros=['kcal','protein','carbs','fat'].flatMap(key=>[item.totals?.[key]?.value===null||item.totals===null?'Unknown':(item.totals[key].partial?'>= ':'')+item.totals[key].value,item.targets[key]??'']);const ingredients=(item.day?.meals||[]).flatMap(meal=>meal.ingredients.map(ingredient=>({meal,ingredient})));if(!ingredients.length)rows.push([item.date,item.status,...macros]);for(const {meal,ingredient}of ingredients)rows.push([item.date,item.status,...macros,meal.name,ingredient.food.name,validate(()=>shoppingList([{meals:[{ingredients:[ingredient]}]}]))[0]?.grams,meal.changeKind||'client']);}
  rows.push(['Averages for days with entries',summary.daysWithEntries,...['kcal','protein','carbs','fat'].flatMap(key=>[nutrientText(summary.averages[key]),''])]);return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
 }
 async function submitReview(env,id,input,actor){const base=await store.version(env,input.baseVersionId,id);if(base.kind!=='nutrition'||base.plan.mode!=='meal-plan')fail('meal_plan_review_only');const plan=validate(()=>normalisePlan({...input.plan,kind:'nutrition',mode:'meal-plan',targets:base.plan.targets,references:base.plan.references,displayNutrients:base.plan.displayNutrients}));const reviewId=uid();await db(env).batch([db(env).prepare("INSERT INTO planner_reviews (id,client_id,base_version_id,snapshot,note,submitted_at,submitted_by) VALUES (?1,?2,?3,?4,?5,?6,?7)").bind(reviewId,id,base.id,JSON.stringify(plan),clean(input.note||'',8000),now(),actor),plannerEvent(env,{clientId:id,subjectId:reviewId,kind:'plan_change_requested',actor,at:now(),detail:{baseVersionId:base.id}})]);return {id:reviewId,status:'pending'};}
 return {personalPlan,savePersonal,restore,getDay,saveDay,week,weekCSV,submitReview};
}
