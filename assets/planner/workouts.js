import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {e,button,p,field,selectField,panel} from './ui.js';
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
export function workoutGroups(sets){
 const sessions=new Map();for(const set of sets){const key=(set.timestamp||set.date)+'|'+(set.workout||'Workout');if(!sessions.has(key))sessions.set(key,{name:set.workout||'Workout',date:set.date,exercises:new Map()});const session=sessions.get(key);if(!session.exercises.has(set.exercise))session.exercises.set(set.exercise,[]);session.exercises.get(set.exercise).push(set);}return [...sessions.values()];
}
export async function workoutImport({api,start,end,weightUnit='',coach=false,onSaved=()=>{}}){
 end??=today();start??=new Date(Date.parse(end+'T12:00Z')-6*86400000).toISOString().slice(0,10);
 return panel(_mgText("Import workout log"),(body,close)=>{
  let text='',source=coach?'whatsapp':'strong',preview=null,generation=0,timer;
  const output=e('div',{'aria-live':'polite'}),error=e('p',{class:'notice error',role:'alert',hidden:true}),run=fn=>async()=>{error.hidden=true;try{await fn();}catch(value){error.textContent=value.message||String(value);error.hidden=false;}};
  const file=e('input',{type:'file',accept:'.csv,text/csv','aria-label':_mgText("Upload Strong CSV"),class:'workout-import-file'});
  const manual=field(_mgText("Paste Strong CSV"),'',value=>{text=value;invalidate();clearTimeout(timer);if(text.trim())timer=setTimeout(()=>void review(),300);},{multiline:true});manual.hidden=true;
  const commit=button(_mgText("Import workouts"),run(async()=>{if(!preview)return;const reviewed=preview,job=generation;commit.disabled=true;try{const result=await api('workout-import',{...reviewed.input,commit:true});if(job!==generation)return;await onSaved(result);close(result);}finally{if(body.isConnected)commit.disabled=!preview||preview.blocked;}}),'');commit.disabled=true;
  function invalidate(){generation++;preview=null;commit.disabled=true;error.hidden=true;output.replaceChildren();}
  async function review(){
   if(!text.trim())return;const job=++generation,input={text,start,end,weightUnit,source},isCurrent=()=>job===generation&&body.isConnected;preview=null;commit.disabled=true;error.hidden=true;output.replaceChildren(p(_mgText("Preparing your workout preview…"),'muted'));
   try{
    const result=await api('workout-import',input);if(!isCurrent())return;const blocked=!!(result.errors.length||result.conflicts.length||!result.ready);preview={input,blocked};
    output.replaceChildren(p(_mgFormat("{value1} new sets · {value2} duplicates skipped · {value3} outside these dates", {value1: result.ready, value2: result.duplicates, value3: result.outsidePeriod}),'muted'));
    for(const issue of [...result.errors,...result.conflicts].slice(0,20))output.append(p(_mgFormat("Row {value1}: {value2}", {value1: issue.row, value2: issue.message}),'notice error'));
    for(const session of workoutGroups(result.sets)){const card=e('section',{class:'workout-preview-session'},e('div',{class:'workout-preview-heading'},e('h3',{},session.name),e('time',{datetime:session.date},session.date)));for(const [name,sets]of session.exercises){const entries=e('div',{class:'workout-preview-sets'});for(const set of sets){const weight=set.weightKg===null?'Bodyweight':Number(set.weightKg.toFixed(2))+' kg';entries.append(e('span',{},weight+(set.reps!==null&&set.reps!==undefined?' × '+set.reps:set.seconds?' · '+set.seconds+' s':'')));}card.append(e('div',{class:'workout-preview-exercise'},e('strong',{},name),entries));}output.append(card);}
    if(result.ready>result.sets.length)output.append(p(_mgFormat("Showing the first {value1} new sets. Import workouts saves all {value2} sets in the selected dates.", {value1: result.sets.length, value2: result.ready}),'muted'));
    if(!result.ready&&!result.errors.length&&!result.conflicts.length)output.append(p(_mgText("There are no new workouts to import in these dates. Check the range or choose another export.")));commit.disabled=blocked;
   }catch(value){if(!isCurrent())return;output.replaceChildren();error.textContent=value.message;error.hidden=false;}
  }
  const changed=()=>{invalidate();if(text.trim())void review();};
  const clipboard=button(_mgText("Paste from clipboard"),run(async()=>{try{if(!navigator.clipboard?.readText)throw new Error(_mgText("Clipboard access is unavailable"));const copied=await navigator.clipboard.readText();if(!copied.trim())throw new Error(_mgText("Clipboard is empty"));text=copied;manual.querySelector('textarea').value='';manual.hidden=true;invalidate();await review();}catch{manual.hidden=false;manual.querySelector('textarea').focus();throw new Error(_mgText("Paste your Strong CSV into the field below, or upload the CSV file."));}}));
  file.addEventListener('change',run(async()=>{const selected=file.files[0];if(!selected)return;if(selected.size>8*1024*1024)throw new Error(_mgText("Use an export smaller than 8 MB."));text=await selected.text();manual.hidden=true;manual.querySelector('textarea').value='';invalidate();await review();}));
  body.append(p(_mgText("Copy your Strong export or upload the CSV. Your workouts appear below for review before you import them."),'muted'),e('div',{class:'planner-grid'},field(_mgText("From"),start,value=>{start=value;changed();},{type:'date'}),field(_mgText("To"),end,value=>{end=value;changed();},{type:'date'}),selectField(_mgText("Export weight unit"),weightUnit,[['',_mgText("Choose kg or lb")],['kg','Kilograms'],['lb','Pounds']],value=>{weightUnit=value;changed();})),e('div',{class:'workout-import-source'},clipboard,file),manual,error,output,e('div',{class:'planner-actions workout-import-actions'},commit));
  if(coach){body.prepend(selectField(_mgText("Received through"),source,[['whatsapp','WhatsApp'],['strong',_mgText("Strong export")]],value=>{source=value;changed();}));body.append(e('hr'),p(_mgText("For unstructured workout messages, attach the original text as notes."),'muted'),button(_mgText("Attach text as workout notes"),run(async()=>{if(!text.trim())throw new Error(_mgText("Paste or choose a text log first."));const result=await api('workout-notes',{text,start,end,source,filename:file.files[0]?.name||'Workout notes.txt'});await onSaved(result);close(result);}),'quiet'));}
 },{wide:true});
}
