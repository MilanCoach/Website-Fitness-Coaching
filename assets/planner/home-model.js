import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
export const localDay=(value=Date.now())=>{const d=new Date(value);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
export function homeSchedule(value={}, {strict=false}={}){
 const cardio=value.cardio||{};for(const [key,max]of [['weeklyMinutes',10080],['bpmMin',250],['bpmMax',250]]){const n=cardio[key];if(strict&&n!=null&&n!==''&&(!Number.isInteger(Number(n))||Number(n)<1||Number(n)>max))throw new Error(_mgText("Enter whole positive cardio values within the displayed bounds."));}if(strict&&cardio.bpmMin&&cardio.bpmMax&&Number(cardio.bpmMin)>Number(cardio.bpmMax))throw new Error(_mgText("Minimum heart rate must not exceed maximum heart rate."));const number=(v,max)=>Number.isFinite(Number(v))&&Number(v)>0?Math.min(max,Number(v)):null;
 return {...(['rotation','calendar'].includes(value.trainingMode)?{trainingMode:value.trainingMode}:{}),weightDaily:value.weightDaily!==false,workouts:(Array.isArray(value.workouts)?value.workouts:[]).slice(0,100).filter(row=>typeof row.templateId==='string').map(row=>({templateId:row.templateId.slice(0,150),weekdays:[...new Set((Array.isArray(row.weekdays)?row.weekdays:[]).filter(day=>Number.isInteger(day)&&day>=0&&day<=6))]})),cardio:{weeklyMinutes:number(cardio.weeklyMinutes,10080),bpmMin:number(cardio.bpmMin,250),bpmMax:number(cardio.bpmMax,250),intensity:String(cardio.intensity||'').trim().slice(0,500),activity:String(cardio.activity||'').trim().slice(0,500)}};
}
// A standalone weekly total takes priority. Otherwise scheduled template durations
// form the prescribed weekly total; unscheduled templates never invent a target.
export function cardioPrescription(schedule,state){
 const value={...schedule.cardio},prescriptions=[],slots=new Set();let minutes=0;
 for(const row of schedule.trainingMode==='rotation'?[]:schedule.workouts||[]){const cardio=state.coachTemplates?.find(entry=>entry.id===row.templateId)?.template.cardio;if(!cardio?.minutes)continue;for(const weekday of row.weekdays){const key=row.templateId+':'+weekday;if(!slots.has(key)){slots.add(key);minutes+=cardio.minutes;}}if(row.weekdays.length)prescriptions.push(cardio);}
 value.weeklyMinutes=value.weeklyMinutes||minutes||null;
 for(const key of ['bpmMin','bpmMax','intensity','activity'])if(!value[key]){const distinct=[...new Set(prescriptions.map(row=>row[key]).filter(Boolean))];if(distinct.length===1)value[key]=distinct[0];}
 return value;
}
export function greeting(name,now=new Date()){
 const hour=now.getHours(),key=hour<5?'late':hour<12?'morning':hour<18?'afternoon':'evening';
 return {key,firstName:String(name||'').trim().split(/\s+/u)[0]||''};
}
export function weekBounds(now=new Date()){
 const start=new Date(now.getFullYear(),now.getMonth(),now.getDate());start.setDate(start.getDate()-(start.getDay()+6)%7);const end=new Date(start);end.setDate(end.getDate()+7);return {start:localDay(start),end:localDay(end)};
}
export function cardioEntries(state){
 const rows=(state.cardioLogs||[]).filter(row=>!row.deleted&&!row.embedded),seen=new Set(rows.map(row=>row.id));
 for(const session of state.sessions||[]){if(session.deleted||session.status!=='complete')continue;for(const entry of session.cardioEntries||[]){if(seen.has(entry.id))continue;seen.add(entry.id);rows.push({...entry,date:session.date,sessionId:session.id,templateId:entry.prescription?.templateId||session.source?.id||'',embedded:true,workoutName:session.name,revision:session.revision});}}
 return rows;
}
export function cardioMinutes(state,now=new Date()){
 const {start,end}=weekBounds(now),inside=row=>!row.deleted&&row.date>=start&&row.date<end;
 const manual=cardioEntries(state).filter(inside).reduce((sum,row)=>sum+row.minutes,0);
 const logged=(state.sessions||[]).filter(row=>inside(row)&&row.status==='complete').reduce((sum,row)=>sum+(row.exercises||[]).filter(ex=>ex.type==='distance'||['mg:jump-rope','mg:stair-climber','mg:elliptical'].includes(ex.exerciseId)||ex.category==='cardio').reduce((seconds,ex)=>seconds+(ex.setRows||[]).filter(set=>set.completed).reduce((total,set)=>total+(set.seconds||0),0),0)/60,0);
 return Math.round((manual+logged)*10)/10;
}
export function homeTasks({schedule,state,checkins=[],checkinSummary={},now=new Date(),prescribed=null}){
 const date=localDay(now),tasks=[],weights=(state.bodyWeights||[]).filter(row=>!row.deleted);
 if(schedule.weightDaily)tasks.push({id:'weight',kind:'weight',key:'logWeight',complete:weights.some(row=>row.date===date)});
 const last=checkinSummary.last,submitted=last?.submittedAt&&localDay(last.submittedAt)===date;
 const outstanding=checkinSummary.active?.length??checkins.length;
 if(outstanding||submitted)tasks.push({id:'checkin',kind:'checkin',key:'completeCheckin',complete:!outstanding&&!!submitted});
 for(const entry of prescribed||schedule.workouts.filter(row=>row.weekdays.includes(now.getDay())).map(row=>(state.coachTemplates||[]).find(entry=>entry.id===row.templateId)).filter(Boolean))tasks.push({id:'workout:'+entry.id,kind:'workout',label:entry.template.name,templateId:entry.id,...(prescribed?{entry}:{}),complete:(state.sessions||[]).some(session=>!session.deleted&&session.status==='complete'&&session.date===date&&session.source?.kind==='coach'&&session.source.id===entry.id)});
 return tasks;
}
export function normaliseHomeEntry(kind,value,now=Date.now()){
 const recordedAt=Number(value.recordedAt),date=String(value.date||'');
 if(!Number.isSafeInteger(recordedAt)||recordedAt<0||recordedAt>now+86400000||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T12:00Z').toISOString().slice(0,10)!==date)throw new Error(_mgText("Enter a valid recording date."));
 if(kind==='weight'){const valueKg=Number(value.valueKg);if(!Number.isFinite(valueKg)||valueKg<=0||valueKg>1000)throw new Error(_mgText("Enter a body weight between 0 and 1,000 kg."));return {valueKg:Math.round(valueKg*1000)/1000,recordedAt,date};}
 const averageBpm=value.averageBpm===''||value.averageBpm==null?null:Number(value.averageBpm);if(averageBpm!==null&&(!Number.isInteger(averageBpm)||averageBpm<20||averageBpm>250))throw new Error(_mgText("Enter an average heart rate between 20 and 250 bpm."));
 const minutes=Number(value.minutes);if(!Number.isFinite(minutes)||minutes<=0||minutes>1440)throw new Error(_mgText("Enter cardio minutes between 0 and 1,440."));
 const extras={};
 if(value.distanceM!=null&&value.distanceM!==''){const distanceM=Number(value.distanceM);if(!Number.isFinite(distanceM)||distanceM<0||distanceM>1e7)throw new Error('Invalid cardio distance.');extras.distanceM=distanceM;}
 if(value.effort!=null&&value.effort!==''){const effort=Number(value.effort);if(!Number.isInteger(effort)||effort<1||effort>10)throw new Error('Invalid cardio effort.');extras.effort=effort;}
 if(value.note)extras.note=String(value.note).trim().slice(0,12000);
 if(value.prescription){const p=value.prescription;if(!['rotation','calendar','weekly'].includes(p.mode))throw new Error('Invalid cardio programme.');extras.prescription={mode:p.mode,templateId:String(p.templateId||'').slice(0,150),date:String(p.date||'').slice(0,10)};if(extras.prescription.date&&!/^\d{4}-\d{2}-\d{2}$/.test(extras.prescription.date))throw new Error('Invalid cardio date.');for(const key of ['minutes','bpmMin','bpmMax'])if(p[key]!=null){const n=Number(p[key]);if(!Number.isFinite(n)||n<0||n>(key==='minutes'?1440:250))throw new Error('Invalid cardio target.');extras.prescription[key]=n;}}
 return {minutes:Math.round(minutes*100)/100,averageBpm,...extras,...(value.sessionId?{sessionId:String(value.sessionId).slice(0,150)}:{}),...(value.templateId?{templateId:String(value.templateId).slice(0,150)}:{}),activity:String(value.activity||'').trim().slice(0,500),recordedAt,date};
}
