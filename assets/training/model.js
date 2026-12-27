import {nutritionText as _mgText} from '../planner/nutrition/locale.js';
import {normalizeLanguage} from '../i18n/core.js';
import {matchExercise,CATEGORIES,MUSCLE_GROUPS} from './catalogue.js';
import {normaliseHomeEntry} from '../planner/home-model.js';
// Training snapshots use canonical kg, metres and seconds. Display units never rewrite history.
export const copy = value => structuredClone(value);
export const id = () => crypto.randomUUID();
const text = (value, limit=12000) => String(value ?? '').trim().slice(0,limit);
const error = message => { throw new Error(message); };
export const TYPES = ['weighted','bodyweight','assisted','reps','time','distance'];
export const SET_TYPES = ['normal','warmup','drop','failure'];
export const VALUES = ['weightKg','assistanceKg','reps','seconds','distanceM','rpe'];
export const massFactor = unit => unit === 'lb' ? 0.45359237 : 1;
export const timeFactor=unit=>unit==='min'?60:1;
export const distanceFactor = unit => ({m:1,km:1000,mi:1609.344,yd:0.9144}[unit] || 1);
export const rounded = value => value == null ? '' : Number(value.toFixed(3));
export const day = stamp => new Date(stamp).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
export const sessionDate=value=>value.historicalDate||new Intl.DateTimeFormat('sv-SE',{timeZone:value.recordingTimeZone||'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value.startedAt));
export function numeric(value, max=1e7) {
 if (value === '' || value == null) return null;
 const number=Number(String(value).replace(',','.'));
 if (!Number.isFinite(number) || number<0 || number>max) error(_mgText("Enter a non-negative number within the supported range."));
 return number;
}
export const notes = value => ({coach:text(value?.coach),client:text(value?.client)});
export function exerciseDefinition(value) {
 const name=text(value?.name,200);if(!name)error(_mgText("Enter an exercise name."));
 const result={id:text(value.id,120)||id(),name,type:TYPES.includes(value.weightMode||value.type)?value.weightMode||value.type:'weighted',names:{},aliases:[]};
 for(const language of ['en','de','fr','sr'])if(value.names?.[language])result.names[language]=text(value.names[language],200);
 result.aliases=(value.aliases||[]).slice(0,30).map(alias=>text(alias,200));
 if(value.category!=null){if(!CATEGORIES.includes(value.category))error(_mgText("Choose a valid exercise category."));result.category=value.category;}
 if(value.muscleGroups!=null){if(!Array.isArray(value.muscleGroups)||value.muscleGroups.some(key=>!MUSCLE_GROUPS.includes(key)))error(_mgText("Choose valid muscle groups."));result.muscleGroups=[...new Set(value.muscleGroups)];}
 return result;
}
export const exerciseName=(exercise,language='en')=>exercise.names?.[normalizeLanguage(language)]||exercise.name;
export const legacyExerciseId=name=>'legacy:'+text(name,200).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
export function setRow(value={}) {
 const row={id:text(value.id,100)||id(),type:SET_TYPES.includes(value.type)?value.type:'normal',completed:value.completed===true};
 for(const key of VALUES){row[key]=numeric(value[key],key==='rpe'?10:key==='reps'?10000:1e7);}
 if(value.restHidden===true)row.restHidden=true;
 if(value.restSeconds!=null)row.restSeconds=numeric(value.restSeconds,86400);
 return row;
}
export function columns(type) {
 return type==='time'?['seconds']:type==='distance'?['distanceM','seconds']:type==='reps'||type==='bodyweight'?['reps']:type==='assisted'?['assistanceKg','reps']:['weightKg','reps'];
}
export function validCompleted(exercise,set) {
 if(!set.completed)return false;
 if(['weighted','bodyweight','assisted','reps'].includes(exercise.type))return set.reps!=null && set.reps>0 && (exercise.type==='weighted'?set.weightKg!=null:exercise.type==='assisted'?set.assistanceKg!=null:true);
 return exercise.type==='time'?set.seconds>0:set.distanceM>0;
}
export function restValue(value){if(value==null||value==='')return null;const match=String(value).trim().match(/^(\d+(?:[.,]\d+)?)\s*(s|sec|seconds?|m|min|minutes?)?$/i);return match?numeric(match[1],86400)*(/^(m|min|minute)/i.test(match[2]||'s')?60:1):null;}
export function normaliseExercise(value,language='en') {
 const match=matchExercise(value.name),definition=exerciseDefinition({...match,...value,id:value.exerciseId||match?.id||legacyExerciseId(value.name),type:value.type||match?.type});
 const legacyNotes=value.instructions?.[normalizeLanguage(language)]||value.instructions?.en||Object.values(value.instructions||{}).find(Boolean)||'';
 const legacyGuidance=[legacyNotes,value.effort && _mgText("Intensity guidance: ")+text(value.effort,200),value.reps && !/^\d+$/.test(String(value.reps)) && _mgText("Repetition guidance: ")+text(value.reps,100),value.rest && !/^\d+$/.test(String(value.rest)) && _mgText("Rest guidance: ")+text(value.rest,100),value.sets && !/^\d+$/.test(String(value.sets)) && _mgText("Set guidance: ")+text(value.sets,100)].filter(Boolean).join('\n');
 let rows=value.setRows;
 if(!Array.isArray(rows)){const count=/^\d+$/.test(String(value.sets))?Math.min(100,Number(value.sets)):1;rows=Array.from({length:count},(_,index)=>({id:text(value.id,70)+'-set-'+index,reps:/^\d+$/.test(String(value.reps))?Number(value.reps):null}));}
 if(rows.length>200)error(_mgText("Use at most 200 sets in one exercise."));
 return {id:text(value.id,100)||id(),exerciseId:definition.id,name:definition.name,names:definition.names,type:definition.type,...(['kg','lb'].includes(value.displayWeightUnit)?{displayWeightUnit:value.displayWeightUnit}:{}),...(value.category!=null?{category:definition.category}:{}),...(value.muscleGroups!=null?{muscleGroups:definition.muscleGroups}:{}),notes:{...notes(value.notes),coach:text(value.notes?.coach||legacyGuidance)},sessionNote:text(value.sessionNote),restSeconds:numeric(value.restSeconds??restValue(value.rest),86400),group:text(value.group,100),alternatives:(value.alternatives||[]).slice(0,30).map(exerciseDefinition),...(value.rir!=null&&value.rir!==''?{rir:numeric(value.rir,10)}:{}),setRows:rows.map(setRow),instructions:copy(value.instructions||{})};
}
export function templateCardio(value){
 if(!value)return null;const minutes=numeric(value.minutes,1440);if(!minutes)return null;return {minutes,bpmMin:numeric(value.bpmMin,250),bpmMax:numeric(value.bpmMax,250),intensity:text(value.intensity,500),activity:text(value.activity,500)};
}
export function template(value={},language='en') {
 if(!Array.isArray(value.exercises||[])||(value.exercises||[]).length>100)error(_mgText("Use at most 100 exercises in one template."));
 return {id:text(value.id,100)||id(),name:text(value.name||value.title,200)||'New template',notes:notes(value.notes||{coach:value.instructions||''}),...(value.cardio?{cardio:templateCardio(value.cardio)}:{}),exercises:(value.exercises||[]).map(row=>normaliseExercise(row,language)),restSeconds:numeric(value.restSeconds,86400),folder:text(value.folder,200),order:numeric(value.order??0,1e9)||0};
}
export function legacyRoutine(value,language='en') {
 const result=template(value,language);
 // The old archive/export format remains readable. Legacy intensity is now a note.
 return {...result,instructions:result.notes.coach,strongUrl:'',exercises:result.exercises.map(exercise=>({...exercise,sets:String(exercise.setRows.length),reps:'',effort:'',rest:exercise.restSeconds==null?'':String(exercise.restSeconds),demoUrl:''}))};
}
export function structure(value) {
 return JSON.stringify({name:value.name,restSeconds:value.restSeconds??null,exercises:(value.exercises||[]).map(exercise=>({id:exercise.exerciseId,type:exercise.type,group:exercise.group,sets:exercise.setRows.map(set=>set.type),rest:exercise.restSeconds,...(exercise.category?{category:exercise.category}:{}),...(exercise.muscleGroups?{muscleGroups:exercise.muscleGroups}:{})})),...(value.cardio?{cardio:value.cardio}:{})});
}
export function reusable(session) {
 const result=template(session);for(const exercise of result.exercises){exercise.sessionNote='';for(const set of exercise.setRows)set.completed=false;}return result;
}
export function latestExercise(sessions,exerciseId,before=Infinity) {
 for(const session of [...sessions].filter(row=>!row.deleted&&row.status==='complete'&&row.startedAt<before).sort((a,b)=>b.startedAt-a.startedAt)){
  const found=session.exercises.find(exercise=>exercise.exerciseId===exerciseId&&exercise.setRows.some(set=>validCompleted(exercise,set)));
  if(found)return found;
 }return null;
}
export function startWorkout(source,sessions=[],now=Date.now(),preferences={}) {
 const workout=template(source?.template||{name:'Workout',exercises:[]});workout.id=id();
 Object.assign(workout,{status:'active',startedAt:now,date:day(now),durationSeconds:null,completedAt:null,source:source?{kind:source.kind,id:source.id,versionId:source.versionId||null,templateVersion:source.templateVersion||null,name:workout.name}:null,startingTemplate:copy(workout),workoutNote:'',report:'',timer:null});
 workout.recordingTimeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';workout.date=sessionDate(workout);
 for(const exercise of workout.exercises){
  const previous=latestExercise(sessions,exercise.exerciseId);
  for(const [index,set]of exercise.setRows.entries()){
   const comparable=previous?.type===exercise.type?previous.setRows.filter(row=>validCompleted(previous,row)&&row.type===set.type):[];
   const previousSet=comparable[exercise.setRows.slice(0,index).filter(row=>row.type===set.type).length];
   if(previousSet)for(const key of columns(exercise.type))if(previousSet[key]!=null)set[key]=previousSet[key];
   set.completed=false;
  }
  exercise.restSeconds??=workout.restSeconds??preferences.defaultRestSeconds??90;
 }workout.startingTemplate=template(workout);return workout;
}
export function normaliseSession(value) {
 const result=template(value);result.id=text(value.id,100)||id();
 result.status=value.status==='complete'?'complete':'active';
 for(const key of ['startedAt','completedAt','durationSeconds'])result[key]=numeric(value[key],key==='durationSeconds'?31536000:1e15);
 if(result.startedAt==null)error(_mgText("Set a workout start date."));
 result.date=day(result.startedAt);
 if(value.recordingTimeZone){result.recordingTimeZone=text(value.recordingTimeZone,100);try{result.date=sessionDate(result);}catch{error(_mgText("Set a valid workout time zone."));}}
 if(value.historicalDate){const date=String(value.historicalDate);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T12:00Z').toISOString().slice(0,10)!==date)error(_mgText("Set a valid historical workout date."));result.historicalDate=date;result.date=date;}
 if(result.status==='complete'&&(result.completedAt==null||result.durationSeconds==null))error(_mgText("Set the workout duration and completion date."));
 result.source=value.source?{kind:['coach','personal'].includes(value.source.kind)?value.source.kind:'personal',id:text(value.source.id,100),versionId:text(value.source.versionId,100)||null,templateVersion:text(value.source.templateVersion,150)||null,name:text(value.source.name,200)}:null;
 result.startingTemplate=value.startingTemplate?template(value.startingTemplate):null;
 result.workoutNote=text(value.workoutNote);result.report=text(value.report);result.timer=value.timer?{endAt:numeric(value.timer.endAt,1e15),remaining:numeric(value.timer.remaining,86400),exerciseId:text(value.timer.exerciseId,100),...(value.timer.setId?{setId:text(value.timer.setId,100)}:{}),...(value.timer.durationSeconds!=null?{durationSeconds:numeric(value.timer.durationSeconds,86400)}:{}),paused:value.timer.paused===true}:null;
 if(value.programmeDecision){const decision=value.programmeDecision;if(!['rotation','calendar'].includes(decision.mode))error('Invalid programme mode.');const expectedDate=text(decision.expectedDate,10);if(expectedDate&&!/^\d{4}-\d{2}-\d{2}$/.test(expectedDate))error('Invalid programme date.');result.programmeDecision={mode:decision.mode,expectedTemplateId:text(decision.expectedTemplateId,150),expectedDate,afterTemplateId:text(decision.afterTemplateId,150),advance:decision.advance!==false};}
 if(value.cardioEntries!=null){if(!Array.isArray(value.cardioEntries)||value.cardioEntries.length>100)error('Use at most 100 cardio entries per workout.');const seen=new Set();result.cardioEntries=value.cardioEntries.map(entry=>{const key=text(entry.id,100);if(!key||seen.has(key))error('Cardio entries need unique identifiers.');seen.add(key);return {id:key,...normaliseHomeEntry('cardio',{...entry,date:result.date})};});}
 for(const exercise of result.exercises)for(const set of exercise.setRows)if(set.completed&&!validCompleted(exercise,set))error(_mgText("Complete the values for each checked set, or uncheck it."));
 return result;
}
export function trainingSettings(value={}){
 const result={id:'settings',defaultRestSeconds:Number(value.defaultRestSeconds??90),restEnabled:value.restEnabled!==false,timeUnit:value.timeUnit==='min'?'min':'s',distanceUnit:['m','km','mi','yd'].includes(value.distanceUnit)?value.distanceUnit:'km'};
 if(!Number.isFinite(result.defaultRestSeconds)||result.defaultRestSeconds<0||result.defaultRestSeconds>86400)error('Invalid rest duration.');
 if(value.folders!=null){if(!Array.isArray(value.folders)||value.folders.length>100)error('Use at most 100 folders.');const seen=new Set();result.folders=value.folders.map(folder=>{const key=text(folder.id,200),name=text(folder.name,200);if(!key||!name||seen.has(key))error('Invalid folder.');seen.add(key);return {id:key,name,collapsed:folder.collapsed===true};});}
 if(value.folderOrder!=null){if(!Array.isArray(value.folderOrder)||value.folderOrder.length>102)error('Invalid folder order.');result.folderOrder=[...new Set(value.folderOrder.map(key=>text(key,210)).filter(Boolean))];}
 return result;
}
export function editedMarkers(previous,next) {
 const markers=copy(previous?.edited||{sets:{},exercises:[],workout:false});
 if(previous?.status!=='complete')return markers;
 for(const exercise of next.exercises){const old=previous.exercises.find(row=>row.id===exercise.id);
  if(!old||old.exerciseId!==exercise.exerciseId||old.type!==exercise.type||old.setRows.length!==exercise.setRows.length||old.group!==exercise.group||old.sessionNote!==exercise.sessionNote||JSON.stringify(old.notes)!==JSON.stringify(exercise.notes)||JSON.stringify(old.setRows.map(row=>row.id))!==JSON.stringify(exercise.setRows.map(row=>row.id))){if(!markers.exercises.includes(exercise.id))markers.exercises.push(exercise.id);}
  for(const set of exercise.setRows){const was=old?.setRows.find(row=>row.id===set.id);if(was){const fields=[...VALUES,'type','completed'].filter(key=>was[key]!==set[key]);if(fields.length)markers.sets[set.id]=[...new Set([...(markers.sets[set.id]||[]),...fields])];}}
 }
 if(previous.name!==next.name||previous.startedAt!==next.startedAt||previous.durationSeconds!==next.durationSeconds||previous.workoutNote!==next.workoutNote||previous.report!==next.report||JSON.stringify(previous.cardioEntries||[])!==JSON.stringify(next.cardioEntries||[])||JSON.stringify(previous.exercises.map(row=>row.id))!==JSON.stringify(next.exercises.map(row=>row.id)))markers.workout=true;
 return markers;
}
export const completeSets=session=>session.exercises.flatMap(exercise=>exercise.setRows.filter(set=>validCompleted(exercise,set)).map(set=>({exercise,set})));
export const estimatedMax=set=>set.weightKg>0&&set.reps>0&&set.reps<=12?set.reps===1?set.weightKg:set.weightKg*(1+set.reps/30):null;
export function summary(sessions) {
 const completed=sessions.filter(session=>session.status==='complete'&&!session.deleted);let volume=0,sets=0,duration=0;
 for(const session of completed){duration+=session.durationSeconds||0;for(const {exercise,set}of completeSets(session)){sets++;if(exercise.type==='weighted'&&set.type!=='warmup')volume+=(set.weightKg||0)*(set.reps||0);}}
 return {sessions:completed.length,sets,durationSeconds:duration,volumeKg:volume};
}
export function progression(sessions,exerciseId) {
 return sessions.filter(session=>session.status==='complete'&&!session.deleted).sort((a,b)=>a.startedAt-b.startedAt).flatMap(session=>{
  const rows=completeSets(session).filter(row=>row.exercise.exerciseId===exerciseId&&row.set.type!=='warmup');if(!rows.length)return [];
  const type=rows[0].exercise.type,sets=rows.filter(row=>row.exercise.type===type).map(row=>row.set),max=key=>{const values=sets.map(set=>set[key]).filter(value=>value!=null);return values.length?Math.max(...values):null;};
  return [{sessionId:session.id,date:session.date,type,weightKg:type==='weighted'||type==='bodyweight'?max('weightKg'):null,assistanceKg:type==='assisted'?Math.min(...sets.map(set=>set.assistanceKg).filter(value=>value!=null)):null,reps:max('reps'),seconds:['time','distance'].includes(type)?max('seconds'):null,distanceM:type==='distance'?max('distanceM'):null,e1rm:type==='weighted'?Math.max(0,...sets.map(estimatedMax).filter(value=>value!=null))||null:null,volumeKg:type==='weighted'?sets.reduce((sum,set)=>sum+(set.weightKg||0)*(set.reps||0),0):null}];
 });
}
export function records(sessions,exerciseId) {
 const points=progression(sessions,exerciseId),result={};for(const key of ['weightKg','reps','e1rm','volumeKg','seconds','distanceM','assistanceKg']){const values=points.map(point=>point[key]).filter(value=>value!=null);if(values.length)result[key]=key==='assistanceKg'?Math.min(...values):Math.max(...values);}return result;
}
export function sessionRecords(session,previous) {
 const result=[];for(const exercise of session.exercises){const before=records(previous,exercise.exerciseId),after=records([session],exercise.exerciseId);for(const [metric,value]of Object.entries(after))if(before[metric]==null||(metric==='assistanceKg'?value<before[metric]:value>before[metric]))result.push({exercise:exercise.name,metric,value});}return result;
}
export function plateLoad(total,bar=20,available=[25,20,15,10,5,2.5,1.25]) {
 total=numeric(total);bar=numeric(bar);if(total==null||bar==null||total<bar)error(_mgText("The total must be at least the bar weight."));let remainder=(total-bar)/2;const plates=[];
 for(const weight of [...available].filter(value=>value>0).sort((a,b)=>b-a)){const count=Math.floor((remainder+1e-8)/weight);if(count){plates.push({weight,count});remainder-=weight*count;}}return {plates,remainder:rounded(remainder*2)};
}
export const warmupLoad=weight=>[.4,.6,.8].map((factor,index)=>({weight:rounded(numeric(weight)*factor),reps:[8,5,3][index]}));
export function csv(sessions,legacy=[]) {
 const cell=value=>'"'+String(value??'').replace(/^[\s]*[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
 const rows=[['Session ID','Date','Started at','Session','Duration seconds','Exercise ID','Exercise',_mgText("Exercise type"),'Set ID','Set type','Completed','Weight kg','Assistance kg','Reps','Seconds','Distance m','RPE',_mgText("Coach notes"),'Client template notes',_mgText("Session notes"),'Workout note',_mgText("Report to coach"),'Template source','Template ID','Template version','Edited after completion']];
 for(const session of sessions.filter(row=>row.status==='complete'&&!row.deleted))for(const exercise of session.exercises)for(const set of exercise.setRows)rows.push([session.id,session.date,new Date(session.startedAt).toISOString(),session.name,session.durationSeconds,exercise.exerciseId,exercise.name,exercise.type,set.id,set.type,set.completed,set.weightKg,set.assistanceKg,set.reps,set.seconds,set.distanceM,set.rpe,exercise.notes.coach,exercise.notes.client,exercise.sessionNote,session.workoutNote,session.report,session.source?.kind||'empty',session.source?.id,session.source?.templateVersion||session.source?.versionId,!!(session.edited?.workout||session.edited?.exercises?.includes(exercise.id)||session.edited?.sets?.[set.id])]);
 for(const set of legacy)rows.push(['',set.date,set.timestamp,set.workout||'Workout','',legacyExerciseId(set.exercise),set.exercise,'legacy',set.identity||'',set.setType||'normal',true,set.weightKg,'',set.reps,set.seconds,set.distanceM,'','','',set.notes||'','','','legacy','','',false]);
 return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
export function legacySessions(sets=[]) {
 const hash=value=>{let result=2166136261;for(const character of String(value)){result^=character.charCodeAt(0);result=Math.imul(result,16777619);}return (result>>>0).toString(16);},groups=new Map();
 for(const set of sets){const key=(set.timestamp||set.date)+'|'+set.workout;if(!groups.has(key)){const startedAt=Date.parse(set.timestamp||set.date+'T12:00Z');groups.set(key,{id:'legacy-'+hash(key),legacy:true,legacyIdentities:[],name:set.workout||'Workout',status:'complete',date:set.date,startedAt:Number.isFinite(startedAt)?startedAt:Date.parse(set.date+'T12:00Z'),completedAt:Number.isFinite(startedAt)?startedAt:Date.parse(set.date+'T12:00Z'),durationSeconds:0,source:null,notes:notes(),exercises:[],workoutNote:'',report:''});}const session=groups.get(key);session.legacyIdentities.push(set.identity);const exerciseId=set.exerciseId||matchExercise(set.exercise)?.id||legacyExerciseId(set.exercise);let exercise=session.exercises.find(row=>row.exerciseId===exerciseId);if(!exercise){const type=set.distanceM>0?'distance':set.seconds>0&&set.reps==null?'time':set.weightKg==null?'bodyweight':'weighted';exercise=normaliseExercise({id:'legacy-'+hash(exerciseId),exerciseId,name:set.exercise,type,setRows:[]});session.exercises.push(exercise);}exercise.setRows.push(setRow({id:'legacy-'+hash(set.identity||JSON.stringify(set)),type:SET_TYPES.includes(set.setType)?set.setType:'normal',weightKg:set.weightKg,reps:set.reps,seconds:set.seconds,distanceM:set.distanceM,rpe:set.rpe,completed:true}));}
 return [...groups.values()];
}
