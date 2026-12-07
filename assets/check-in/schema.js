import {MAX_CHECKIN_DAYS} from './schedule.js';
import {isoDate,addDays,daysBetween} from '../coaching/billing-rules.js';
export const CHECKIN_VERSION='2026-12-07-2';
export const CHECKIN_SCALES=[
 {id:'training',label:'Training consistency',low:'Inconsistent',high:'Consistent',tip:'Consider how closely you followed your planned sessions, exercises, working sets and intended effort. Include any adjustments we agreed on.'},
 {id:'cardio',label:'Cardio consistency',low:'Inconsistent',high:'Consistent',tip:'Consider how often you completed your cardio, for how long, and at the prescribed intensity.'},
 {id:'activity',label:'Activity consistency',low:'Inconsistent',high:'Consistent',tip:'Consider how consistently you met your agreed activity or step target throughout the week.'},
 {id:'nutrition',label:'Nutrition consistency',low:'Inconsistent',high:'Consistent',tip:'Consider the targets we agreed on—such as meals, portions, calories or protein—and how consistently you followed them throughout the week.'},
 {id:'sleep',label:'Sleep quality',low:'Poor',high:'Good',tip:'Consider how easily you fell asleep, interruptions during the night, and how rested you felt on waking across the week.'},
 {id:'feel',label:'Overall feel',low:'Poor',high:'Good',tip:'Consider your general energy, mood and wellbeing throughout the week.'}
];
export const CHECKIN_TIPS={weight:'Use morning measurements under similar conditions where possible.',photos:'Please include this week’s photos where possible, using similar lighting, positioning and clothing.',trainingLog:'Include exercise names, weights, sets and repetitions.'};
export class WeightError extends Error{constructor(code,line){super(code);this.code=code;this.line=line;}}
const invalid=(code,line)=>{throw new WeightError(code,line);};
export function weekRange(date){if(!isoDate(date))invalid('invalid_week');const day=new Date(date).getUTCDay(),start=addDays(date,-((day+6)%7));return {start,end:addDays(start,6)};}
export function weightDate(value,week){
 value=String(value||'').trim();if(isoDate(value))return value;
 const match=value.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?\.?$/);if(!match)invalid('weight_date_format');const day=Number(match[1]),month=Number(match[2]);
 if(match[3]){const year=match[3].length===2?2000+Number(match[3]):Number(match[3]),result=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;if(!isoDate(result))invalid('weight_date_format');return result;}
 const years=[...new Set([Number(week.start.slice(0,4)),Number(week.end.slice(0,4))])],dates=years.map(year=>`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`).filter(date=>isoDate(date)&&date>=week.start&&date<=week.end);if(dates.length!==1)invalid('weight_date_outside_week');return dates[0];
}
export function weightValue(value,unit='kg'){
 const raw=String(value??'').trim();if(!/^\d{1,3}(?:[.,]\d{1,3})?$/.test(raw)||!['kg','lb'].includes(unit))invalid('invalid_weight');const original=Number(raw.replace(',','.')),kg=original*(unit==='lb'?0.45359237:1);if(kg<15||kg>500)invalid('invalid_weight');return {value:original,unit,kg:Math.round(kg*1000)/1000};
}
export function parseWeights({text='',rows=[],unit='kg'},week){
 const count=isoDate(week?.start)&&isoDate(week?.end)?daysBetween(week.start,week.end)+1:0;if(count<1||count>MAX_CHECKIN_DAYS)invalid('invalid_week');if(typeof text!=='string'||text.length>20000||!Array.isArray(rows)||rows.length>MAX_CHECKIN_DAYS)invalid('too_many_weights');const entries=[];
 for(const [index,line]of text.split(/\r?\n/).entries()){
  if(!line.trim())continue;try{const dates=[...line.matchAll(/(?<![\d.,])(?:\d{4}-\d{2}-\d{2}|(?:[0-2]?\d|3[01])[./](?:0?[1-9]|1[0-2])(?:[./](?:\d{4}|\d{2}))?\.?)(?![\d\p{L}])/gu)];if(dates.length!==1)invalid('weight_line_format');const date=dates[0],rest=(line.slice(0,date.index)+' '+line.slice(date.index+date[0].length)).replace(/^[\s:;|–—-]+|[\s:;|–—-]+$/g,'').trim(),match=rest.match(/^(\d{1,3}(?:[.,]\d{1,3})?)\s*(kg|kgs|lb|lbs)?$/i);if(!match)invalid('weight_line_format');entries.push({date:weightDate(date[0],week),...weightValue(match[1],match[2]?.toLowerCase().startsWith('lb')?'lb':match[2]?'kg':unit)});}catch(error){invalid(error.code||'weight_line_format',index+1);}
 }
 for(const row of rows){if(!row||!String(row.date||'').trim()&&!String(row.value??'').trim())continue;entries.push({date:weightDate(row.date,week),...weightValue(row.value,row.unit||unit)});}
 if(entries.length>count)invalid('too_many_weights');const seen=new Set();for(const entry of entries){if(entry.date<week.start||entry.date>week.end)invalid('weight_date_outside_week');if(seen.has(entry.date))invalid('duplicate_weight_date');seen.add(entry.date);}entries.sort((a,b)=>a.date.localeCompare(b.date));return {entries,averageKg:entries.length?Math.round(entries.reduce((sum,row)=>sum+row.kg,0)/entries.length*100)/100:null};
}
export function validateCheckIn(input,week){
 if(!input||typeof input!=='object')invalid('invalid_checkin');const weights=parseWeights(input.weights||{},week),scores={};for(const scale of CHECKIN_SCALES){const value=input.scores?.[scale.id];if(value===undefined||value===null||value==='')scores[scale.id]=null;else if(value==='na')scores[scale.id]='na';else if(Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=5)scores[scale.id]=Number(value);else invalid('invalid_score');}
 const text=value=>{if(typeof value!=='string'||value.length>12000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))invalid('invalid_checkin_text');return value.trim();};const trainingLog=text(input.trainingLog||''),notes=text(input.notes||'');if(input.accurate!==true)invalid('accuracy_confirmation_required');if(!['email','whatsapp'].includes(input.preferredChannel||'email'))invalid('invalid_delivery_channel');
 return {week,weights:weights.entries,averageKg:weights.averageKg,scores,trainingLog,notes,accurate:true,preferredChannel:input.preferredChannel||'email',version:CHECKIN_VERSION};
}
