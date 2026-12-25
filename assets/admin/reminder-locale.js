import {adminText,adminFormat} from './text.js';
import {REMINDER_TRIGGERS} from '../coaching/reminder-model.js';
export const reminderTrigger=trigger=>adminText(REMINDER_TRIGGERS.find(([id])=>id===trigger)?.[1]||'Reminder');
export function reminderTiming(config){
 if(config.trigger==='date')return config.intervalDays?adminFormat('Every {count} days',{count:config.intervalDays}):adminText('Once');
 return adminFormat('{count} {unit} after',{count:config.offsetDays,unit:adminText(config.offsetDays===1?'day':'days')});
}
export function reminderSchedule(config){
 if(config.trigger!=='date')return adminFormat('{trigger} · {count} {unit} later',{trigger:reminderTrigger(config.trigger),count:config.offsetDays,unit:adminText(config.offsetDays===1?'day':'days')});
 return config.intervalDays?adminFormat('Every {count} {unit}{cadence}',{count:config.intervalDays,unit:adminText(config.intervalDays===1?'day':'days'),cadence:adminText(config.cadence==='completion'?' after completion':' on a fixed schedule')}):adminText('Once');
}
