import {addDays,berlinTimestamp,isoDate} from './billing-rules.js';

export const REMINDER_TRIGGERS=[
 ['date','A date I choose'],['first_training_plan','First training plan'],['first_meal_plan','First meal plan'],['first_plan','First plan published'],
 ['first_workout','First completed workout recorded'],['plan_update','A plan adjustment published'],
 ['checkin_review','A weekly review completed']
];
const preset=(id,title,note,trigger,offsetDays=0,intervalDays=0,standard=false)=>({id,title,note,standard,config:{trigger,offsetDays,intervalDays,cadence:'completion',time:'09:00',startAt:null,endAt:null,maxOccurrences:null,endAfterDays:null},revision:0,builtin:true});
export const REMINDER_TEMPLATES=[
 preset('first-plan','First training plan','Check whether the training plan fits their actual week and whether anything needs explaining before starting.','first_training_plan',1,0,true),
 preset('first-workout','First workout follow-up','Ask about their first session: setup, clarity, time and how it felt.','first_workout',1,0,true),
 preset('meal-trial','First meal plan follow-up','Give them a few days to try the meals. Discuss practicality, portions, preparation and shopping; move the reminder if they start later.','first_meal_plan',3,0,true),
 preset('weekly-review','Follow up on the weekly review','Return to a specific issue or proposed adjustment from the review.','checkin_review',2),
 preset('adjustment','Did the adjustment help?','Check whether the change solved the problem you discussed.','plan_update',3,0,true),
 preset('technique','After technique feedback','Choose a date after their next relevant session and note the cue you want to follow up on.','date'),
 preset('quiet-week','Personal check-in','Reach out personally about how things are going. If this week’s conversation already covered it, mark it done or skip it.','date',0,7,true),
 preset('progress','Notice their progress','Look for a specific improvement worth acknowledging, including confidence, consistency or something becoming easier.','date',0,14),
 preset('travel','Before travel or a routine change','Discuss realistic time, equipment and a manageable plan before the change.','date'),
 preset('contact','Check contact preferences','Check whether they are getting the amount and kind of contact they want.','date',0,21,true),
 preset('promise','A follow-up I promised','Record what you promised to check, explain or send, and choose the date.','date'),
 preset('return','Returning after a break','Agree a manageable return after travel, a pause or a busy period.','date')
];
const invalid=()=>{throw Object.assign(new Error('Check the reminder dates, frequency and duration.'),{code:'invalid_reminder_config'});};
export function reminderLocalParts(stamp){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(stamp)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
 return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute};
}
export function reminderTimestamp(date,time='09:00'){
 if(!isoDate(date)||!/^\d{2}:\d{2}$/.test(time))invalid();
 let at;try{at=berlinTimestamp(date,time)*1000;}catch{invalid();}
 const roundtrip=reminderLocalParts(at);if(roundtrip.date!==date||roundtrip.time!==time)invalid();
 return at;
}
export function reminderAfterDays(stamp,days,time){
 const local=reminderLocalParts(stamp);return reminderTimestamp(addDays(local.date,days),time||local.time);
}
export function normaliseReminderConfig(input={}, {template=false}={}){
 const trigger=input.trigger||'date',offsetDays=Number(input.offsetDays??0),intervalDays=Number(input.intervalDays??0),cadence=input.cadence||'completion',time=input.time||'09:00';
 const nullable=value=>value===null||value===undefined||value===''?null:Number(value);
 const startAt=nullable(input.startAt),endAt=nullable(input.endAt),maxOccurrences=nullable(input.maxOccurrences),endAfterDays=nullable(input.endAfterDays);
 if(!REMINDER_TRIGGERS.some(([id])=>id===trigger)||!Number.isInteger(offsetDays)||offsetDays<0||offsetDays>365||!Number.isInteger(intervalDays)||intervalDays<0||intervalDays>365||!['completion','scheduled'].includes(cadence))invalid();
 const validStamp=value=>Number.isSafeInteger(value)&&value>=0&&value<=253402300799999;
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!template&&!validStamp(startAt)||startAt!==null&&!validStamp(startAt))invalid();
 if(endAt!==null&&(!validStamp(endAt)||endAt<=Number(startAt)))invalid();
 if(maxOccurrences!==null&&(!Number.isInteger(maxOccurrences)||maxOccurrences<1||maxOccurrences>1000))invalid();
 if(endAfterDays!==null&&(!Number.isInteger(endAfterDays)||endAfterDays<1||endAfterDays>3650))invalid();
 if(trigger!=='date'&&intervalDays)invalid();
 return {trigger,offsetDays,intervalDays,cadence,time,startAt:template?null:startAt,endAt:template?null:endAt,maxOccurrences,endAfterDays};
}
export function reminderEnd(config){return config.endAt??(config.endAfterDays&&config.startAt!==null?reminderAfterDays(config.startAt,config.endAfterDays,config.time):null);}
export function clientReminderConfig(template,stamp,{createdAt=stamp,agreedStart=null}={}){
 const config={...template.config};let anchor=stamp;
 if(agreedStart&&isoDate(agreedStart))anchor=Math.max(anchor,reminderTimestamp(agreedStart,config.time));
 // Include recent milestones, without turning a long-existing client’s first
 // plans into a historic backlog when reminders are first installed.
 config.startAt=config.trigger==='date'?reminderAfterDays(anchor,config.intervalDays||1,config.time):Math.max(createdAt,stamp-7*86400000);
 return normaliseReminderConfig(config);
}
export function reminderTiming(config){
 if(config.trigger==='date')return config.intervalDays?'Every '+config.intervalDays+' days':'Once';
 return config.offsetDays+' '+(config.offsetDays===1?'day':'days')+' after';
}
export function reminderSchedule(config){
 const trigger=REMINDER_TRIGGERS.find(([id])=>id===config.trigger)?.[1]||'Reminder';
 if(config.trigger!=='date')return trigger+' · '+config.offsetDays+' '+(config.offsetDays===1?'day':'days')+' later';
 if(!config.intervalDays)return 'Once';
 return 'Every '+config.intervalDays+' '+(config.intervalDays===1?'day':'days')+(config.cadence==='completion'?' after completion':' on a fixed schedule');
}
export function whatsappWebLink(phone){
 if(typeof phone!=='string'||!/^\+[\d\s().-]+$/.test(phone.trim()))return null;
 const digits=phone.replace(/\D/g,'');if(!/^[1-9]\d{6,14}$/.test(digits))return null;
 return 'https://web.whatsapp.com/send?'+new URLSearchParams({phone:digits});
}
