import {normaliseReminderConfig,reminderAfterDays,reminderEnd} from '../coaching/reminder-model.js';

/** Planning preview only. Completion-based dates stay estimates until actioned. */
export function taskSchedule(input,{now=Date.now(),items=[],exampleAt=now,limit=5,ordinal=0,usePending=true}={}){
 const config=normaliseReminderConfig(input),event=config.trigger!=='date',end=reminderEnd(config),pending=usePending?items.find(row=>row.status==='pending'):null;
 const result={dates:[],conditional:event&&!pending,completionBased:!event&&config.intervalDays>0&&config.cadence==='completion',more:false};
 let at,index=ordinal;
 if(pending){at=Math.max(pending.due_at,pending.snoozed_until||0);index=pending.ordinal||0;}
 else if(event){if(exampleAt<config.startAt)return result;at=Math.max(exampleAt,reminderAfterDays(exampleAt,config.offsetDays,config.time));}
 else{const last=items.filter(row=>row.status!=='pending').toSorted((a,b)=>(b.ordinal||0)-(a.ordinal||0))[0];if(last){if(!config.intervalDays)return result;index=(last.ordinal||0)+1;at=reminderAfterDays(config.cadence==='completion'?last.completed_at:last.due_at,config.intervalDays,config.time);if(config.cadence==='scheduled')while(at<=now)at=reminderAfterDays(at,config.intervalDays,config.time);}else at=config.startAt;}
 for(let n=0;n<=limit;n++){
  if(end!==null&&at>end||config.maxOccurrences!==null&&index>=config.maxOccurrences)break;
  if(n===limit){result.more=true;break;}
  result.dates.push({at,ordinal:index,past:at<now,estimated:result.conditional||result.completionBased&&n>0});
  if(event||!config.intervalDays)break;
  at=reminderAfterDays(config.cadence==='completion'?Math.max(at,now):at,config.intervalDays,config.time);index++;
 }
 return result;
}
