import {protectNotes} from '../assets/planner/content.js';
import {json,fail,clean} from './onboarding-core.js';
import {clone,uid,normaliseMeal,normalisePlan,makeDiary,diaryTotals,dayStatus,dateRange,NUTRIENTS,csvCell,shoppingList,planChanges,nutrientText} from '../assets/planner/model.js';
import {validate,plannerEvent} from './planner-store.js';
import {planDay,planTemplates,templateFor} from '../assets/planner/nutrition/day-templates.js';
import {upgradeDay,validDay,endOfZonedDay,hasRecordedIntake,dayTotals} from '../assets/planner/nutrition/core.js';
import {readScheduleCalendar,calendarPrescription} from './schedule-calendar.js';
import {templateForDate} from '../assets/planner/nutrition/day-templates.js';
export function createPlannerDiary({now=()=>Date.now(),store}){
 const db=env=>env.ONBOARDING_DB;
 const personalRow=async(env,id,source='adjustments',planId=null)=>db(env).prepare("SELECT * FROM planner_templates WHERE client_id=?1 AND scope='client' AND kind='personal-plan' AND id=?2").bind(id,source==='own'?(planId||'own:'+id):'personal:'+id).first();
 const personalValue=row=>row?{id:row.id,revision:row.revision,updatedAt:row.updated_at,...JSON.parse(row.snapshot)}:null;
 async function personalPlan(env,id,{source='adjustments',planId=null}={}){return personalValue(await personalRow(env,id,source,planId));}
 async function personalPlans(env,id){return ((await db(env).prepare("SELECT * FROM planner_templates WHERE client_id=?1 AND scope='client' AND kind='personal-plan' AND id<>?2 ORDER BY created_at,id").bind(id,'personal:'+id).all()).results||[]).map(personalValue);}
 async function noteSources(env,id,base,previous){return [previous?.plan,base?.plan,...(await personalPlans(env,id)).map(row=>row.plan)].filter(Boolean);}
 // Copying from an older day may refer to a different historical baseline.
 // Retrieve only this client's matching snapshots; never trust submitted
 // coach notes or traverse another client's diary.
 async function copyNoteSources(env,id,plan,sources){
  const items=value=>(value.meals||[]).flatMap(meal=>[meal,...(meal.copiedMeals||[]),...(meal.ingredients||[]).flatMap(row=>[row,...(row.swaps||[])])]),known=new Set(sources.filter(Boolean).flatMap(items).map(row=>row.id)),refs=[...new Set(items(plan).map(row=>row.copiedFrom||row.coachVersion&&row.id).filter(value=>value&&!known.has(value)))],found=new Map();
  for(let offset=0;offset<refs.length;offset+=40){const part=refs.slice(offset,offset+40),where=part.map((_,n)=>'instr(snapshot,?'+(n+2)+')>0').join(' OR '),rows=(await db(env).prepare('SELECT date,snapshot FROM planner_diaries WHERE client_id=?1 AND ('+where+') ORDER BY updated_at DESC LIMIT 50').bind(id,...part.map(value=>JSON.stringify(value))).all()).results||[];for(const row of rows)found.set(row.date,JSON.parse(row.snapshot));}
  return [...sources,...found.values()];
 }
 async function preparePersonal(env,id,input){
  const base=await store.version(env,input.baseVersionId,id);if(base.kind!=='nutrition')fail('nutrition_plan_required');
  const source=input.source==='own'?'own':'adjustments',templateId=source==='own'?(input.id||'own:'+id):'personal:'+id;
  if(!/^[a-zA-Z0-9_:-]{1,160}$/.test(templateId))fail('invalid_request');
  const occupied=await db(env).prepare('SELECT client_id,scope,kind FROM planner_templates WHERE id=?1').bind(templateId).first();if(occupied&&(occupied.client_id!==id||occupied.scope!=='client'||occupied.kind!=='personal-plan'))fail('plan_not_found',404);
  const previous=await personalPlan(env,id,{source,planId:templateId}),expected=input.revision||0;if(expected!==(previous?.revision||0))fail('planner_conflict',409);
  // Saved personal plans may use the latest prescribed targets without changing their meals.
  const targets=await store.latest(env,id,'nutrition')||base;
  const plan=validate(()=>normalisePlan({...input.plan,kind:'nutrition',mode:source==='own'?'meal-plan':base.plan.mode,targets:targets.plan.targets,references:targets.plan.references,displayNutrients:targets.plan.displayNutrients}));
  protectNotes(plan,await copyNoteSources(env,id,plan,await noteSources(env,id,base,previous)),'client');
  return {templateId,expected,source,base,snapshot:{source,baseVersionId:base.id,plan,changes:planChanges(base.plan,plan)}};
 }
 async function savePersonal(env,id,input,actor){
  const {templateId,expected,source,base,snapshot}=await preparePersonal(env,id,input),stamp=now();
  const row=await db(env).prepare("INSERT INTO planner_templates (id,client_id,scope,kind,title,snapshot,revision,created_at,updated_at,author) VALUES (?1,?2,'client','personal-plan',?3,?4,1,?5,?5,?6) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot,title=excluded.title,revision=planner_templates.revision+1,updated_at=excluded.updated_at WHERE planner_templates.revision=?7 RETURNING revision").bind(templateId,id,snapshot.plan.title,JSON.stringify(snapshot),stamp,actor,expected).first();if(!row)fail('planner_conflict',409);
  await plannerEvent(env,{clientId:id,subjectId:templateId,kind:'personal_plan_saved',actor,at:stamp,detail:{baseVersionId:base.id,revision:row.revision}}).run();return personalPlan(env,id,{source,planId:templateId});
 }
 async function deletePersonal(env,id,input,actor){
  const previous=await db(env).prepare("SELECT revision FROM planner_templates WHERE id=?1 AND client_id=?2 AND scope='client' AND kind='personal-plan'").bind(input.id,id).first();
  if(!previous)fail('plan_not_found',404);if(input.revision!==previous.revision)fail('planner_conflict',409);
  const deleted=await db(env).prepare("DELETE FROM planner_templates WHERE id=?1 AND client_id=?2 AND scope='client' AND kind='personal-plan' AND revision=?3 RETURNING id").bind(input.id,id,input.revision).first();if(!deleted)fail('planner_conflict',409);
  return {ok:true,id:input.id};
 }
 async function restore(env,id,actor,{source='adjustments',planId=null}={}){await db(env).prepare("DELETE FROM planner_templates WHERE client_id=?1 AND scope='client' AND kind='personal-plan' AND id=?2").bind(id,source==='own'?(planId||'own:'+id):'personal:'+id).run();await plannerEvent(env,{clientId:id,kind:'personal_plan_restored',actor,at:now()}).run();return {ok:true};}
 async function baseForDate(env,id,date,timeZone='UTC'){
  const end=validate(()=>endOfZonedDay(date,timeZone));
  const row=await db(env).prepare("SELECT id FROM planner_versions WHERE client_id=?1 AND kind='nutrition' AND published_at<=?2 ORDER BY sequence DESC LIMIT 1").bind(id,end).first();return row?store.version(env,row.id,id):null;
 }
 async function prescribedDay(env,id,date,{timeZone='UTC',calendar=null}={}){
  validate(()=>dateRange(date,date));calendar??=await readScheduleCalendar(env,id);
  const {sourceDate}=calendarPrescription(calendar,date,timeZone),version=await baseForDate(env,id,sourceDate,timeZone),latest=await store.latest(env,id,'nutrition');
  if(!version&&!latest)fail('nutrition_plan_required',409);const base=version||latest;
  return {...makeDiary(base,date),meals:[],baseline:base,assignedTemplateId:templateForDate(base.plan,sourceDate).id,scheduleDate:sourceDate};
 }
 async function getDay(env,id,date,{timeZone='UTC'}={}){validate(()=>dateRange(date,date));const row=await db(env).prepare('SELECT * FROM planner_diaries WHERE client_id=?1 AND date=?2').bind(id,date).first();if(row){const day={...JSON.parse(row.snapshot),revision:row.revision,updatedAt:row.updated_at};if(!day.baseline&&day.planId)day.baseline=await store.version(env,day.planId,id);return day;}
  return prescribedDay(env,id,date,{timeZone});
 }
 async function prepareDay(env,id,input){
  const previous=await getDay(env,id,input.day?.date,{timeZone:input.timeZone||'UTC'});if(input.day.revision!==previous.revision)fail('planner_conflict',409);
  if(input.day.nutritionVersion!==2)return null;
  const base=upgradeDay(previous,previous.baseline),day=validate(()=>validDay(input.day,base));
  const personal=await personalPlans(env,id),sources=[previous,base.prescribed?.plan,previous.baseline?.plan,...personal.map(row=>row.plan)];
  if(day.source.type==='coach'){const source=await store.version(env,day.source.id,id);if(source.kind!=='nutrition')fail('nutrition_plan_required');if(!planTemplates(source.plan).some(row=>row.id===day.source.templateId))fail('day_template_not_found',404);day.prescribed=source.id===previous.baseline?.id?null:clone(source);sources.push(source.plan);}
  if(day.source.type==='personal'&&day.source.id!==base.source?.id&&!personal.some(row=>row.id===day.source.id))fail('plan_not_found',404);
  if(day.source.type==='personal'){const frozen=base.prescribed?.id===day.source.id&&base.prescribed.revision===day.source.revision?base.prescribed:null,latest=personal.find(row=>row.id===day.source.id),source=frozen||latest;if(!source||!planTemplates(source.plan).some(row=>row.id===day.source.templateId))fail('day_template_not_found',404);if(day.source.revision!==null&&day.source.revision!==source.revision)fail('planner_conflict',409);day.source.revision=source.revision;day.prescribed=clone(source);}
  day.assignedTemplateId=day.source.type==='diary'?base.assignedTemplateId:day.source.templateId;
  protectNotes(day,await copyNoteSources(env,id,day,sources),'client');day.planId=previous.planId;day.baseline=previous.baseline;day.targets=clone(previous.targets);day.revision=previous.revision+1;return {previous,day};
 }
 async function saveDay(env,id,input,actor){
  const date=input.day?.date;validate(()=>dateRange(date,date));const latest=await store.latest(env,id,'nutrition');if(!latest)fail('nutrition_plan_required',409);
  const prepared=await prepareDay(env,id,input),previous=prepared?.previous||await getDay(env,id,date);if(input.day.revision!==previous.revision)fail('planner_conflict',409);
  const meals=validate(()=>{if(!Array.isArray(input.day.meals)||input.day.meals.length>50)throw new Error('Use at most 50 meals per day.');return input.day.meals.map(m=>({...normaliseMeal(m),logged:true,changeKind:'client'}));});
  const sourcePlan=await store.version(env,previous.planId||latest.id,id);protectNotes({meals},[previous,sourcePlan.plan,...(await personalPlans(env,id)).map(row=>row.plan)],'client');
  const day=prepared?.day||{date,planId:previous.planId,targets:clone(previous.targets),mode:previous.mode,meals,complete:false,revision:previous.revision+1},stamp=now(),snapshot=JSON.stringify(day);
  const result=await db(env).batch([
   db(env).prepare('INSERT INTO planner_diaries (client_id,date,snapshot,revision,updated_at,updated_by) VALUES (?1,?2,?3,1,?4,?5) ON CONFLICT(client_id,date) DO UPDATE SET snapshot=excluded.snapshot,revision=planner_diaries.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE planner_diaries.revision=?6 RETURNING revision').bind(id,date,snapshot,stamp,actor,previous.revision),
   db(env).prepare('INSERT INTO planner_diary_history (id,client_id,date,revision,snapshot,actor,created_at) SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS(SELECT 1 FROM planner_diaries WHERE client_id=?2 AND date=?3 AND revision=?4 AND snapshot=?5) ON CONFLICT(client_id,date,revision) DO NOTHING').bind(uid(),id,date,day.revision,snapshot,actor,stamp)
  ]);if(!result[0].results?.length)fail('planner_conflict',409);return getDay(env,id,date);
 }
 async function week(env,id,start,end,{maxDays=62,timeZone='UTC'}={}){
  const dates=validate(()=>dateRange(start,end,maxDays)),rows=(await db(env).prepare('SELECT date,snapshot,revision FROM planner_diaries WHERE client_id=?1 AND date>=?2 AND date<=?3 ORDER BY date').bind(id,start,end).all()).results||[],days=[];
  for(const date of dates){const row=rows.find(row=>row.date===date),day=row?{...JSON.parse(row.snapshot),revision:row.revision}:null,version=day?null:await baseForDate(env,id,date,timeZone),recorded=hasRecordedIntake(day);days.push({date,status:recorded?'with-entries':'unlogged',targets:day?.targets||version?.plan.targets||{},day,savedEntries:(day?.meals||[]).reduce((sum,meal)=>sum+meal.ingredients.length,0),progress:day?.foodConfirmed||day?.complete?'complete':day?.meals?.some(meal=>meal.ingredients.length)?'in-progress':'empty',provisionalTotals:day&&!day.foodConfirmed&&day.nutritionVersion===2?dayTotals(day):null,totals:recorded?diaryTotals(day):null});}
  const completed=days.filter(day=>day.status==='with-entries'),averages={};
  for(const key of Object.keys(NUTRIENTS)){const totals=completed.map(day=>day.totals[key]);averages[key]={value:completed.length&&totals.every(t=>t.value!==null)?totals.reduce((sum,t)=>sum+t.value,0)/completed.length:null,partial:totals.some(t=>t.partial),...(completed.length&&totals.every(t=>!t.unknown&&(t.value!==null||t.bounded))?{upperBound:totals.reduce((sum,t)=>sum+(t.value||0)+(t.upperBound||0),0)/completed.length,lowerBound:totals.reduce((sum,t)=>sum+(t.value||0),0)/completed.length,bounded:totals.some(t=>t.bounded)?1:0,unknown:0,trace:totals.some(t=>t.trace)?1:0}:{}),days:completed.length};}
  const versions=await store.versions(env,id);return {start,end,days,averages,daysWithEntries:completed.length,currentPlan:versions.find(v=>v.kind==='nutrition')||null,personalPlan:await personalPlan(env,id),ownPlan:await personalPlan(env,id,{source:'own'})};
 }
 function weekCSV(summary){
  const rows=[['Date','Status','Calories','Target kcal','Protein g','Target protein g','Carbs g','Target carbs g','Fat g','Target fat g','Dish','Food','Grams','Changes']];
  for(const item of summary.days){const macros=['kcal','protein','carbs','fat'].flatMap(key=>[item.totals?.[key]?.value===null||item.totals===null?'Unknown':(item.totals[key].partial?'>= ':'')+item.totals[key].value,item.targets[key]??'']);const ingredients=(item.day?.meals||[]).flatMap(meal=>meal.ingredients.map(ingredient=>({meal,ingredient})));if(!ingredients.length)rows.push([item.date,item.status,...macros]);for(const {meal,ingredient}of ingredients)rows.push([item.date,item.status,...macros,meal.name,ingredient.food.name,validate(()=>shoppingList([{meals:[{ingredients:[ingredient]}]}]))[0]?.grams,meal.changeKind||'client']);}
  rows.push(['Averages for days with entries',summary.daysWithEntries,...['kcal','protein','carbs','fat'].flatMap(key=>[nutrientText(summary.averages[key]),''])]);return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
 }
 async function prepareReview(env,id,input){
  const base=await store.version(env,input.baseVersionId,id);if(base.kind!=='nutrition'||base.plan.mode!=='meal-plan')fail('meal_plan_review_only');
  const plan=validate(()=>normalisePlan({...input.plan,kind:'nutrition',mode:'meal-plan',targets:base.plan.targets,references:base.plan.references,displayNutrients:base.plan.displayNutrients})),ids=planTemplates(base.plan).map(row=>row.id),templateIds=input.templateIds||[base.plan.defaultTemplateId||ids[0]],planNotesScope=input.planNotesScope==='plan'?'plan':'template';
  if(!Array.isArray(templateIds)||!templateIds.length||new Set(templateIds).size!==templateIds.length||templateIds.some(id=>!ids.includes(id)))fail('day_template_not_found',404);
  if(base.plan.dayTemplates?.length){
   if(!plan.dayTemplates||JSON.stringify(plan.dayTemplates.map(row=>row.id))!==JSON.stringify(ids))fail('invalid_day_template_scope');
   for(const day of plan.dayTemplates)if(!templateIds.includes(day.id)){const original=base.plan.dayTemplates.find(row=>row.id===day.id),allowed={...day};if(planNotesScope==='plan')allowed.planNotesOverride=original.planNotesOverride;if(JSON.stringify(allowed)!==JSON.stringify(original))fail('invalid_day_template_scope');}
   if(planNotesScope!=='plan'&&plan.instructions!==base.plan.instructions)fail('invalid_day_template_scope');
  }
  protectNotes(plan,await copyNoteSources(env,id,plan,[base.plan]),'client');
  if(base.plan.dayTemplates?.length){for(let i=0;i<plan.dayTemplates.length;i++)if(!templateIds.includes(plan.dayTemplates[i].id)){const override=plan.dayTemplates[i].planNotesOverride;plan.dayTemplates[i]=clone(base.plan.dayTemplates[i]);if(planNotesScope==='plan'&&override!==undefined)plan.dayTemplates[i].planNotesOverride=override;}plan.meals=clone(templateFor(plan).meals);}
  return {base,plan,templateIds,planNotesScope};
 }

 async function submitReview(env,id,input,actor){const {base,plan}=await prepareReview(env,id,input),reviewId=uid();await db(env).batch([
  db(env).prepare("UPDATE planner_reviews SET status='superseded',resolved_at=?1,resolved_by=?2 WHERE client_id=?3 AND status='pending'").bind(now(),actor,id),
  db(env).prepare("INSERT INTO planner_reviews (id,client_id,base_version_id,snapshot,note,submitted_at,submitted_by) VALUES (?1,?2,?3,?4,?5,?6,?7)").bind(reviewId,id,base.id,JSON.stringify(plan),clean(input.note||'',8000),now(),actor),plannerEvent(env,{clientId:id,subjectId:reviewId,kind:'plan_change_requested',actor,at:now(),detail:{baseVersionId:base.id}})]);return {id:reviewId,status:'pending',baseVersionId:base.id,plan,note:clean(input.note||'',8000)};}

 return {personalPlan,personalPlans,preparePersonal,deletePersonal,prepareReview,prepareDay,prescribedDay,baseForDate,savePersonal,restore,getDay,saveDay,week,weekCSV,submitReview};
}
