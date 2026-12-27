import {homeSchedule} from '../assets/planner/home-model.js';
import {scheduleDate,scheduleForDate,zonedDay} from '../assets/planner/schedule-model.js';
import {endOfZonedDay} from '../assets/planner/nutrition/core.js';
import {template} from '../assets/training/model.js';
import {hash} from './onboarding-core.js';

export async function readScheduleCalendar(env,clientId){
 const [row,history]=await Promise.all([
  env.ONBOARDING_DB.prepare('SELECT * FROM planner_schedule_state WHERE client_id=?1').bind(clientId).first(),
  env.ONBOARDING_DB.prepare('SELECT revision,effective_at,snapshot FROM planner_schedule_history WHERE client_id=?1 ORDER BY effective_at,revision').bind(clientId).all()
 ]);
 const state=row?JSON.parse(row.snapshot):{events:[],notices:[],actions:[]};
 return {revision:row?.revision||0,state,events:state.events,history:(history.results||[]).map(row=>({revision:row.revision,effectiveAt:row.effective_at,schedule:homeSchedule(JSON.parse(row.snapshot))}))};
}
export function calendarPrescription(calendar,date,timeZone){
 const sourceDate=scheduleDate(date,calendar.events),end=endOfZonedDay(sourceDate,timeZone),schedule=scheduleForDate(calendar,sourceDate,end);
 return {sourceDate,end,schedule,weekday:new Date(sourceDate+'T12:00Z').getUTCDay()};
}
async function baseWorkouts(versions,calendar,date,timeZone){
 const {sourceDate,end,schedule,weekday}=calendarPrescription(calendar,date,timeZone),version=versions.filter(row=>row.kind==='training'&&row.publishedAt<=end).sort((a,b)=>b.sequence-a.sequence)[0],entries=[];
 for(const slot of schedule.workouts.filter(row=>row.weekdays.includes(weekday))){
  if(entries.some(row=>row.id===slot.templateId))continue;
  const routine=version?.plan.routines.find(row=>row.id===slot.templateId);if(!routine)continue;
  const snapshot=template(routine,version.plan.language);
  entries.push({id:snapshot.id,kind:'coach',versionId:version.id,templateVersion:await hash(JSON.stringify(snapshot)),programme:version.title,sequence:version.sequence,publishedAt:version.publishedAt,template:snapshot,date,sourceDate});
 }
 return entries;
}
export async function scheduledWorkouts(versions,calendar,date,timeZone){
 if(calendarPrescription(calendar,date,timeZone).schedule.trainingMode==='rotation')return [];
 const overrides=(calendar.state?.overrides||[]).filter(row=>!row.undone);
 // Track the original occurrence through later client shifts, rather than
 // suppressing only its former display date and accidentally duplicating it.
 const entries=(await baseWorkouts(versions,calendar,date,timeZone)).filter(entry=>!overrides.some(row=>row.templateId===entry.id&&(row.entry.sourceDate||row.fromDate)===entry.sourceDate));
 const end=endOfZonedDay(date,timeZone),version=versions.filter(row=>row.kind==='training'&&row.publishedAt<=end).sort((a,b)=>b.sequence-a.sequence)[0];
 for(const row of overrides.filter(row=>row.toDate===date))if(!entries.some(entry=>entry.id===row.templateId)){
  const routine=version?.plan.routines.find(routine=>routine.id===row.templateId);if(!routine)continue;
  const snapshot=template(routine,version.plan.language);
  entries.push({id:snapshot.id,kind:'coach',versionId:version.id,templateVersion:await hash(JSON.stringify(snapshot)),programme:version.title,sequence:version.sequence,publishedAt:version.publishedAt,template:snapshot,date,sourceDate:row.entry.sourceDate||row.fromDate,overriddenFrom:row.fromDate});
 }
 return entries;
}
export {zonedDay};
