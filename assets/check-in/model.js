import {addDays,daysBetween} from '../coaching/billing-rules.js';

export const CHECKIN_DESIGN_VERSION='2026-12-14';
export const QUESTIONS=[
 {id:'trainingEnjoyment',label:'Training enjoyment',section:'training'},
 {id:'activity',label:'Daily activity',section:'training'},
 {id:'nutrition',label:'Adherence',section:'nutrition'},
 {id:'taste',label:'Meal plan taste',section:'nutrition',temporary:true},
 {id:'ease',label:'Ease of preparation',section:'nutrition',temporary:true},
 {id:'affordability',label:'Meal plan affordability',section:'nutrition',temporary:true},
 {id:'sleep',label:'Sleep quality',section:'overall'},
 {id:'feel',label:'General feeling',section:'overall'},
 {id:'coaching',label:'Satisfaction with coaching',section:'overall'}
];
export const LEGACY_QUESTIONS=[
 {id:'training',label:'Training consistency',section:'training'},
 {id:'cardio',label:'Cardio consistency',section:'training'}
];
export const questionById=id=>[...QUESTIONS,...LEGACY_QUESTIONS].find(row=>row.id===id);
export const permanentQuestions=()=>QUESTIONS.filter(row=>!row.temporary).map(row=>({...row}));
export const average=values=>{const valid=values.filter(value=>typeof value==='number'&&Number.isFinite(value));return valid.length?valid.reduce((sum,value)=>sum+value,0)/valid.length:null;};
export const inPeriod=(date,period)=>date>=period.start&&date<=period.end;
export function activeQuestions(configuration,draft={}){
 const rows=(configuration?.questions||permanentQuestions()).map(row=>({...row}));
 for(const id of draft.restored||[]){const row=(configuration?.removed||[]).find(row=>row.id===id);if(row&&!rows.some(q=>q.id===id))rows.push({...row});}
 return rows;
}
export function completion(configuration,draft={}){const questions=activeQuestions(configuration,draft),answered=questions.filter(q=>Number.isInteger(draft.scores?.[q.id])&&draft.scores[q.id]>=1&&draft.scores[q.id]<=5).length;return {answered,total:questions.length,percent:questions.length?answered/questions.length*100:0};}
export function graphRange(period,custom){
 const current=custom||{start:addDays(period.end,-6),end:period.end},length=daysBetween(current.start,current.end)+1;
 return {plot:custom||{start:addDays(period.end,-13),end:period.end},current,previous:{start:addDays(current.start,-length),end:addDays(current.start,-1)},custom:!!custom};
}
export function nutritionSeries(records,metric,range){
 const points=metric==='bodyweight'?(records.weights||[]).map(row=>({date:row.date,value:row.valueKg})):(records.nutrition?.days||[]).filter(row=>row.status==='with-entries').map(row=>({date:row.date,value:row.totals?.kcal?.partial?null:row.totals?.kcal?.value}));
 const valid=points.filter(row=>typeof row.value==='number'&&Number.isFinite(row.value)),current=average(valid.filter(row=>inPeriod(row.date,range.current)).map(row=>row.value)),previous=average(valid.filter(row=>inPeriod(row.date,range.previous)).map(row=>row.value));
 const macros=Object.fromEntries(['protein','carbs','fat'].map(key=>[key,average((records.nutrition?.days||[]).filter(row=>row.status==='with-entries'&&inPeriod(row.date,range.current)).map(row=>row.totals?.[key]?.partial?null:row.totals?.[key]?.value))]));
 return {points:valid.filter(row=>inPeriod(row.date,range.plot)),difference:current!==null&&previous!==null?current-previous:null,current,previous,macros};
}
// First completed normal working set. Exercise identity and weight mode must match;
// warm-ups, drops/failures, missing loads and >30-repetition estimates are excluded.
export function performanceSamples(sessions,weights=[]){
 const result=[];
 for(const session of sessions||[]){if(session.status!=='complete'||session.deleted)continue;
  for(const exercise of session.exercises||[]){if(!exercise.exerciseId||!['weighted','bodyweight','assisted'].includes(exercise.type))continue;
   const set=(exercise.setRows||[]).find(row=>row.completed&&(!row.type||row.type==='normal'));
   if(!set||!Number.isInteger(set.reps)||set.reps<1||set.reps>30)continue;
   let load=set.weightKg;
   if(exercise.type!=='weighted'){
    const bodyweight=average(weights.filter(row=>row.date===session.date).map(row=>row.valueKg));
    if(bodyweight===null)continue;
    if(exercise.type==='bodyweight'){if(!(set.weightKg>0))continue;load=bodyweight+set.weightKg;}
    else {if(!(set.assistanceKg>=0))continue;load=bodyweight-set.assistanceKg;}
   }
   if(!(load>0)||!Number.isFinite(load))continue;
   result.push({date:session.date,sessionId:session.id,exerciseId:exercise.exerciseId,key:exercise.exerciseId+':'+exercise.type,muscles:exercise.muscleGroups||exercise.primaryMuscles||exercise.muscles||[exercise.muscleGroup].filter(Boolean),strength:load*(1+set.reps/30),load,reps:set.reps,setId:set.id});
  }
 }
 return result;
}
export function trainingSeries(records,range,muscle=null){
 const samples=performanceSamples(records.training?.sessions,records.weights).filter(row=>!muscle||row.muscles.includes(muscle)),baseline=new Map(),current=new Map();
 for(const row of samples){for(const [period,map]of [[range.previous,baseline],[range.current,current]])if(inPeriod(row.date,period)){if(!map.has(row.key))map.set(row.key,[]);map.get(row.key).push(row.strength);}}
 const comparable=[...current.keys()].filter(key=>baseline.has(key)),changes=comparable.map(key=>(average(current.get(key))/average(baseline.get(key))-1)*100);
 const prior=new Map([...baseline].map(([key,values])=>[key,average(values)])),dates=[...new Set(samples.filter(row=>inPeriod(row.date,range.plot)&&comparable.includes(row.key)).map(row=>row.date))].sort();
 const points=dates.map(date=>({date,value:average(comparable.map(key=>{const values=samples.filter(row=>row.date===date&&row.key===key).map(row=>row.strength);return values.length?average(values)/prior.get(key)*100:null;}))})).filter(row=>row.value!==null);
 return {points,difference:average(changes),comparable:comparable.length,samples};
}
export function reportingStats(records,period){
 const days=(records.nutrition?.days||[]).filter(row=>inPeriod(row.date,period)&&row.status==='with-entries'),weights=(records.weights||[]).filter(row=>inPeriod(row.date,period));
 return {days,weights,averageKg:average(weights.map(row=>row.valueKg)),totalDays:daysBetween(period.start,period.end)+1};
}
