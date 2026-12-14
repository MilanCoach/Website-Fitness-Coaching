import {homeSchedule} from './home-model.js';

export const addCalendarDays=(date,count)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+count);return d.toISOString().slice(0,10);};
export const zonedDay=(at,timeZone)=>new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
// Every event contributes only on/after its own calendar boundary. An Undo is
// a compensating event, so earlier dates and independent later moves survive.
export function scheduleDate(date,events=[]){return addCalendarDays(date,-events.filter(row=>row.effectiveDate<=date).reduce((sum,row)=>sum+row.delta,0));}
export function scheduleForDate(calendar,date,endAt=Infinity){
 const history=(calendar?.history||[]).filter(row=>row.effectiveAt<=endAt).sort((a,b)=>b.effectiveAt-a.effectiveAt||b.revision-a.revision);
 return homeSchedule(history[0]?.schedule||{weightDaily:true});
}
export const workoutLogged=(sessions,date,templateId)=>(sessions||[]).some(row=>!row.deleted&&row.status==='complete'&&row.date===date&&row.source?.kind==='coach'&&row.source.id===templateId);
