import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {emptyPlan,normalisePlan,nutrition,clone} from './model.js';
import {template,startWorkout} from '../training/model.js';
import {localDay} from './home-model.js';
import {upgradeDay,monthSummary} from './nutrition/core.js';
import {planDay} from './nutrition/day-templates.js';
import {permanentQuestions} from '../check-in/model.js';

// An isolated transport, with no fetch, PWA vault, or production API fallback.
// The same real UI components use this transport during every walkthrough.
export function createGuidePractice({language='en',weightUnit='kg',name='Alex',feedbackReady=false}={}){
 const date=localDay(),listeners=new Set(),days=new Map(),templates=[],personalPlans=[];
 const foods=[
  {id:'practice:banana',name:'Banana',names:{de:'Banane',fr:'Banane',sr:'Banana'},source:_mgText("Practice example"),sourceVersion:'1',conversions:{piece:120},nutrientBasis:{quantity:100,unit:'g'},nutrients:{kcal:89,protein:1.1,carbs:22.8,fat:.3,fibre:2.6,potassium:358}},
  {id:'practice:oats',name:'Oats',names:{de:'Haferflocken',fr:'Flocons d’avoine',sr:'Ovsene pahuljice'},source:_mgText("Practice example"),sourceVersion:'1',nutrientBasis:{quantity:100,unit:'g'},nutrients:{kcal:370,protein:13,carbs:60,fat:7,fibre:10}},
  {id:'practice:yogurt',name:'Greek yogurt',source:_mgText("Practice example"),sourceVersion:'1',nutrientBasis:{quantity:100,unit:'g'},nutrients:{kcal:73,protein:10,carbs:4,fat:2,fibre:0}}
 ];
 const meal={id:'practice-breakfast',name:'Breakfast',label:_mgText("Breakfast"),instructions:_mgText("Mix the oats and yogurt. Add the banana."),notes:{coach:_mgText("You can adjust portions or choose an alternative."),client:''},ingredients:[{id:'practice-oats',food:foods[1],quantity:60,unit:'g',swaps:[]},{id:'practice-yogurt',food:foods[2],quantity:150,unit:'g',swaps:[]}]};
 const plan=normalisePlan({...emptyPlan(),title:_mgText("Your meal plan"),targets:{kcal:2400,protein:160,carbs:290,fat:65,fibre:30},instructions:_mgText("A simple example plan. Your own plan will be tailored to you."),meals:[meal]});
 const version={id:'practice-nutrition',kind:'nutrition',title:plan.title,sequence:1,publishedAt:Date.now(),plan};
 const workout=template({id:'practice-push',name:'Full body',notes:{coach:_mgText("Record the weight and repetitions, then tick off each completed set.")},exercises:[{id:'practice-press',name:'Chest Press (Machine)',type:'weighted',restSeconds:90,setRows:[{id:'practice-set-1',weightKg:null,reps:8},{id:'practice-set-2',weightKg:null,reps:8}]}]});
 const coachTemplate={id:workout.id,kind:'coach',versionId:'practice-training',templateVersion:1,template:workout};
 const completed=startWorkout(coachTemplate,[],Date.now()-3*86400000,{defaultRestSeconds:90});completed.id='practice-previous';completed.status='complete';completed.completedAt=completed.startedAt+1800000;completed.durationSeconds=1800;completed.date=localDay(completed.startedAt);for(const exercise of completed.exercises)for(const set of exercise.setRows)Object.assign(set,{weightKg:20,reps:8,completed:true});
 const state={settings:{defaultRestSeconds:90,timeUnit:'s',distanceUnit:'km'},programme:{title:_mgText("Your training plan")},coachTemplates:[coachTemplate],pastTemplates:[],templates:[],archivedTemplates:[],drafts:[],requests:[],exercises:[],pins:[],sessions:[completed],legacy:[],cardioLogs:[],bodyWeights:Array.from({length:7},(_,i)=>({id:'practice-weight-'+i,date:localDay(Date.now()-(7-i)*86400000),recordedAt:Date.now()-(7-i)*86400000,valueKg:75+(i%3)*.1,revision:1}))};
 const period={start:localDay(Date.now()-6*86400000),end:date},invite={id:'practice-checkin',period,due:date,total:6,answered:0,percent:0,questions:permanentQuestions()};
 const data={firstVisit:true,departure:null,portalState:{},profile:{clientId:'guide-practice',name,email:'',phone:'',enabled:true,revision:0,coachingStart:localDay(Date.now()-60*86400000),preferences:{language,exerciseLanguage:language,weightUnit,massUnit:'g',theme:'black',nutritionDefault:'coach',homeSchedule:{weightDaily:true,workouts:[{templateId:workout.id,weekdays:[0,1,2,3,4,5,6]}],cardio:{weeklyMinutes:60,bpmMin:120,bpmMax:140,intensity:_mgText("Comfortable pace")}}},guides:{}},current:{nutrition:version,training:{id:'practice-training',kind:'training',title:_mgText("Your training plan"),plan:{kind:'training',title:_mgText("Your training plan"),routines:[]}}},versions:[version],personalPlan:null,ownPlan:null,personalPlans,reviews:[],templates,checkins:[{id:invite.id}],checkinSummary:{active:[invite],previous:[],nextDue:date,intervalDays:7}};
 const reviewed={id:'practice-feedback',period,status:'feedback',submittedAt:Date.now()-86400000,reviewedAt:Date.now(),feedback:_mgText('Practice feedback: your check-in has been reviewed.'),checkin:{scores:{},photos:[],notes:'',automaticSnapshot:{training:{sessions:[completed]},weights:state.bodyWeights,nutrition:{days:[]},cardio:{sessions:[]}}}};
 if(feedbackReady){data.checkinSummary={active:[],previous:[reviewed],last:reviewed,nextDue:null,intervalDays:7};data.checkins=[];}
 let draft={},draftRevision=0,shopping=null,shoppingRevision=0,disposed=false;
 function getDay(selected=date){if(!days.has(selected))days.set(selected,upgradeDay({date:selected,nutritionVersion:2,revision:0,meals:clone(planDay(plan).meals),source:{type:'coach',id:version.id,title:plan.title,templateId:'default'},baseline:clone(version),prescribed:clone(version),complete:false,foodConfirmed:false,supplementEntries:[],supplementIntake:{},noteEdits:{}}));return days.get(selected);}
 async function request(action,input={}){
  if(disposed)throw new Error(_mgText("This practice session has ended."));
  let result;
  if(action==='bootstrap')result=data;
  else if(action==='training-state')result=state;
  else if(action==='training-save'){
   const collections={weight:'bodyWeights',cardio:'cardioLogs',session:'sessions',template:'templates',draft:'drafts',exercise:'exercises',pin:'pins',request:'requests'};
   const revision=(input.revision||0)+1,value={...clone(input.value),id:input.id,revision};
   if(input.kind==='settings')state.settings=value;
   else{const key=collections[input.kind];if(!key)throw new Error(_mgText("Unsupported practice record."));state[key]=state[key].filter(row=>row.id!==input.id);if(!input.deleted)state[key].push(value);}
   result={revision};
  }else if(action==='training-item'){const key={session:'sessions',template:'templates',exercise:'exercises'}[input.kind];result=state[key]?.find(row=>row.id===input.id)||null;}
  else if(action==='schedule-state')result={schedule:data.profile.preferences.homeSchedule,notice:null,workouts:[],upcoming:[]};
  else if(action==='schedule-apply')result={ok:true};
  else if(action==='day')result=getDay(input.date);
  else if(action==='day-save'){const day=clone(input.day);day.revision=(days.get(day.date)?.revision||0)+1;days.set(day.date,day);result={revision:day.revision};}
  else if(action==='week'){
   const selected=[...days.values()].filter(day=>day.date>=input.start&&day.date<=input.end);if(!selected.length)selected.push(getDay(date));
   result={days:selected.map(day=>({date:day.date,day:clone(day),status:day.meals.some(meal=>meal.ingredients.length)?'with-entries':'unlogged',totals:nutrition(day.meals)})),summary:monthSummary(selected)};
  }else if(action==='foods')result={foods,entries:[]};
  else if(action==='nutrition-foods')result={foods:templates.filter(row=>row.kind==='food').map(row=>({...row,food:row.snapshot})),recent:foods.map(food=>({food,quantity:food.id==='practice:banana'?1:100,unit:food.id==='practice:banana'?'piece':'g',count:1,lastUsed:Date.now()}))};
  else if(action==='templates')result={templates};
  else if(action==='save-template'){const row={...clone(input),revision:(input.revision||0)+1};templates.push(row);result=row;}
  else if(action==='personal-save'){const row={...clone(input),revision:(input.revision||0)+1};const at=personalPlans.findIndex(p=>p.id===row.id);if(at>=0)personalPlans[at]=row;result=row;}
  else if(action==='personal-delete'){data.personalPlans=data.personalPlans.filter(row=>row.id!==input.id);result={ok:true};}
  else if(action==='profile'){data.profile={...clone(input),revision:data.profile.revision+1};result=data.profile;}
  else if(action==='version')result={version:input.id===version.id?version:data.versions.find(row=>row.id===input.id)};
  else if(action==='nutrition-shopping')result={list:shopping,revision:shoppingRevision};
  else if(action==='nutrition-shopping-save'){shopping=clone(input.list);result={revision:++shoppingRevision};}
  else if(action==='nutrition-review'){const row={id:'practice-request',status:'pending',note:input.note};data.reviews.push(row);result=row;}
  else if(action==='checkin-link')result={url:'https://practice.invalid/check-in#token=practice-only'};
  else if(action==='checkin-list')result=data.checkinSummary;
  else if(action==='checkin-submission')result=reviewed;
  else if(action==='form'){
   if(input.formAction==='view')result={inviteId:invite.id,kind:'checkin',snapshot:{checkinWeek:period},configuration:{questions:permanentQuestions(),removed:[]},draft:clone(draft),records:{training:{sessions:[completed],target:3},weights:clone(state.bodyWeights),nutrition:{days:[]},cardio:{sessions:[],target:60}},permissions:{media:false},limits:{maxBytes:10485760,photos:6,files:10}};
   else if(input.formAction==='checkin-draft-save'){draft=clone(input.formBody.draft);result={revision:++draftRevision};}
   else if(input.formAction==='checkin-records')result={training:{sessions:[completed]},weights:state.bodyWeights,nutrition:{days:[]},cardio:{sessions:[]}};
   else if(input.formAction==='submit'){data.checkinSummary.active=[];result={ok:true,submitted:true};}
   else throw new Error(_mgText("Attachments are not needed for this practice. Use the highlighted controls or Skip."));
  }else if(action==='notifications'||action==='notification-state')result={items:[],notifications:[],unread:0,preferences:{},subscriptions:[]};
  else if(action==='account')result={account:null};
  else if(action==='documents')result={documents:[],invoices:[]};
  else if(action==='referrals')result={code:'PRACTICE',link:'',credit:0,history:[]};
  else if(['activity','seen','sync-diagnostic','nutrition-request-withdraw','nutrition-food-delete'].includes(action))result={ok:true};
  else throw new Error(_mgText("This action is outside the practice session. No changes were saved to your account."));
  const response=clone(result);for(const fn of listeners)queueMicrotask(()=>{if(!disposed)fn({action,input:clone(input),result:response});});return response;
 }
 return {data,state,foods,days,request,getDay,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},dispose(){disposed=true;listeners.clear();days.clear();},get disposed(){return disposed;}};
}
