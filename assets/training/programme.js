import {homeSchedule,localDay,cardioEntries,weekBounds} from '../planner/home-model.js';
import {addCalendarDays} from '../planner/schedule-model.js';

export function programmeMode(schedule){
 return schedule.trainingMode||((schedule.workouts||[]).some(row=>row.weekdays?.length)?'calendar':'rotation');
}
const completed=state=>(state.sessions||[]).filter(row=>!row.deleted&&row.status==='complete');
export function plannedOccurrenceComplete(state,entry){
 return completed(state).some(row=>row.source?.kind==='coach'&&row.source.id===entry.id&&row.date===entry.date||row.programmeDecision?.mode==='calendar'&&row.programmeDecision.advance&&row.programmeDecision.expectedTemplateId===entry.id&&row.programmeDecision.expectedDate===entry.date);
}
export function calendarEntries(state,schedule,status,now=new Date()){
 const today=localDay(now);
 if(status)return [...(status.workouts||[]),...(status.upcoming||[])].filter(row=>row.date>=today).sort((a,b)=>a.date.localeCompare(b.date));
 const list=[];
 for(let offset=0;offset<14;offset++){
  const date=addCalendarDays(today,offset),weekday=new Date(date+'T12:00').getDay();
  for(const slot of schedule.workouts||[]){
   const entry=state.coachTemplates?.find(row=>row.id===slot.templateId);
   if(entry&&slot.weekdays?.includes(weekday)&&!list.some(row=>row.date===date&&row.id===entry.id))list.push({...entry,date});
  }
 }return list;
}
export function nextWorkout(state,preferences={},status=null,now=new Date()){
 const schedule=homeSchedule(status?.schedule||preferences.homeSchedule),mode=programmeMode(schedule),entries=state.coachTemplates||[];
 if(mode==='calendar'){const entry=calendarEntries(state,schedule,status,now).find(row=>!plannedOccurrenceComplete(state,row));return entry?{...entry,mode}:null;}
 if(!entries.length)return null;
 const rows=completed(state).sort((a,b)=>(b.completedAt||b.startedAt)-(a.completedAt||a.startedAt));
 for(const row of rows){
  if(row.programmeDecision?.advance===false)continue;
  const after=row.programmeDecision?.afterTemplateId||(row.source?.kind==='coach'?row.source.id:null),at=entries.findIndex(entry=>entry.id===after);
  if(at>=0)return {...entries[(at+1)%entries.length],mode};
 }return {...entries[0],mode};
}
export function nextCardio(state,preferences={},status=null,now=new Date()){
 const schedule=homeSchedule(status?.schedule||preferences.homeSchedule),mode=programmeMode(schedule),logs=cardioEntries(state),entries=state.coachTemplates||[];
 if(mode==='calendar'){
  const entry=calendarEntries(state,schedule,status,now).find(row=>row.template.cardio?.minutes&&!logs.some(log=>(log.prescription?.templateId||log.templateId)===row.id&&(log.prescription?.date||log.date)===row.date));
  if(entry)return {...entry.template.cardio,templateId:entry.id,date:entry.date,mode};
 }else{
  const prescribed=entries.filter(row=>row.template.cardio?.minutes);
  if(prescribed.length){let next=prescribed[0];for(const log of [...logs].sort((a,b)=>b.recordedAt-a.recordedAt)){const at=prescribed.findIndex(row=>row.id===(log.prescription?.templateId||log.templateId));if(at>=0){next=prescribed[(at+1)%prescribed.length];break;}}return {...next.template.cardio,templateId:next.id,mode};}
 }
 if(schedule.cardio.weeklyMinutes){const bounds=weekBounds(now),done=logs.filter(row=>row.date>=bounds.start&&row.date<bounds.end).reduce((sum,row)=>sum+row.minutes,0);if(done<schedule.cardio.weeklyMinutes)return {...schedule.cardio,minutes:null,remaining:Math.max(0,schedule.cardio.weeklyMinutes-done),mode:'weekly'};}
 return null;
}
export function workoutDecision(expected,selected,advance=true){
 if(!expected)return null;
 return {mode:expected.mode,expectedTemplateId:expected.id,expectedDate:expected.date||'',afterTemplateId:advance&&selected?.kind==='coach'?selected.id:expected.id,advance};
}
