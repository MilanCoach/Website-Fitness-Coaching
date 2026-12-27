import {actionMenu,trainingIcon,setText} from './design-ui.js';
import {e,p,field,selectField,validateFields,showError} from '../planner/ui.js';
import {copy,id,setRow,normaliseExercise,exerciseName,columns,validCompleted,numeric,rounded,massFactor,distanceFactor,timeFactor,latestExercise,SET_TYPES} from './model.js';
import {tr} from './locale.js';
import {designText} from './design-copy.js';
import {inlineRest} from './rest.js';
import {swipeDelete,undoNotice} from './gestures.js';

export function strongWorkoutEditor({value,mode='template',language='en',exerciseLanguage=language,weightUnit='kg',settings={},history=[],custom=[],pins=[],changed=()=>{},onExercise=()=>{},onCustom,onPin,tools}){
 const {action,sheet,promptText,exercisePicker,calculators}=tools,t=key=>tr(language,key),d=(key,values)=>designText(key,language,values),readOnly=['read','reference'].includes(mode),session=['session','read'].includes(mode);
 const root=e('div',{class:'training-editor training-strong-editor'}),exercises=e('div',{class:'training-exercises'}),restStates=new Map(),restControls=[];
 const notify=()=>changed(value),distanceUnit=settings.distanceUnit||'km',distance=distanceFactor(distanceUnit),timeUnit=settings.timeUnit||'s',time=timeFactor(timeUnit);
 root.addEventListener('training-gesture-error',event=>showError(event.detail));
 function removeExercise(exercise){const at=value.exercises.indexOf(exercise);if(at<0)return;value.exercises.splice(at,1);if(value.timer?.exerciseId===exercise.id)value.timer=null;notify();render();undoNotice(language,()=>{value.exercises.splice(at,0,exercise);notify();render();});}
 function removeSet(exercise,set){const at=exercise.setRows.indexOf(set);if(at<0)return;exercise.setRows.splice(at,1);if(value.timer?.setId===set.id)value.timer=null;notify();render();undoNotice(language,()=>{exercise.setRows.splice(at,0,set);notify();render();});}
 async function setPin(exercise,note){if(!onPin)return;await onPin(exercise.exerciseId,note);let pin=pins.find(row=>row.id===exercise.exerciseId);if(pin)pin.note=note;else pins.push({id:exercise.exerciseId,note});render();}
 function removeNote(exercise,kind){
  const old=kind==='pinned'?pins.find(row=>row.id===exercise.exerciseId)?.note:kind==='session'?exercise.sessionNote:exercise.notes.client;
  const set=text=>kind==='pinned'?setPin(exercise,text):(kind==='session'?exercise.sessionNote=text:exercise.notes.client=text,notify(),render());
  return Promise.resolve(set('')).then(()=>undoNotice(language,()=>set(old)));
 }
 async function editNote(exercise,kind){const current=kind==='pinned'?pins.find(row=>row.id===exercise.exerciseId)?.note:kind==='session'?exercise.sessionNote:exercise.notes.client;
  const text=await promptText(t('editNote'),kind==='pinned'?t('pinned'):kind==='session'?t('sessionNotes'):t('yourNotes'),current||'',language,true);if(text===null)return;
  if(kind==='pinned')await setPin(exercise,text);else{if(kind==='session')exercise.sessionNote=text;else exercise.notes.client=text;notify();render();}
 }
 function note(exercise,text,kind){if(!text)return null;const item=readOnly?p(text,'training-exercise-note training-note-'+kind):action(text,()=>editNote(exercise,kind));item.classList.add('training-exercise-note','training-note-'+kind);if(!readOnly)swipeAfterAppend(item,()=>removeNote(exercise,kind));return item;}
 const pendingSwipes=[];
 function swipeAfterAppend(node,remove){pendingSwipes.push({node,remove});}
 function move(exercise,delta){const at=value.exercises.indexOf(exercise),to=at+delta;if(to<0||to>=value.exercises.length)return;value.exercises.splice(to,0,value.exercises.splice(at,1)[0]);notify();render();}
 async function replace(exercise){const selected=await exercisePicker({language,exerciseLanguage,custom,approved:exercise.alternatives,onCustom,onDetails:onExercise});if(!selected)return;
  const replacement=normaliseExercise({...selected,id:exercise.id,exerciseId:selected.id,notes:exercise.notes,setRows:exercise.setRows.map(row=>({id:row.id,type:row.type})),restSeconds:exercise.restSeconds,group:exercise.group,alternatives:exercise.alternatives});
  const previous=latestExercise(history,selected.id,value.startedAt||Infinity);if(previous)for(const [i,set]of replacement.setRows.entries())for(const key of columns(replacement.type))set[key]=previous.setRows.filter(row=>validCompleted(previous,row))[i]?.[key]??null;
  value.exercises[value.exercises.indexOf(exercise)]=replacement;notify();render();
 }
 function exerciseMenu(exercise,anchor){return actionMenu(sheet,anchor,exerciseName(exercise,exerciseLanguage),(body,close,item)=>{
 const option=(icon,label,fn)=>item(icon,action(label,fn));
  const key=session?'session':'client',text=session?exercise.sessionNote:exercise.notes.client,pinned=pins.find(row=>row.id===exercise.exerciseId)?.note;
  body.append(option(text?'trash':'note',text?d('deleteNote'):d('addNote'),()=>{close();return text?removeNote(exercise,key):editNote(exercise,key);}));
  if(onPin)body.append(option(pinned?'trash':'pin',pinned?d('deletePinned'):t('pin'),()=>{close();return pinned?removeNote(exercise,'pinned'):editNote(exercise,'pinned');}));
  body.append(option('clock',t('rest'),()=>{close();return sheet(t('rest'),(area,done)=>{let seconds=exercise.restSeconds??90;area.append(field(t('restSeconds'),seconds,text=>seconds=numeric(text,86400),{type:'number',min:0,max:86400,step:1}),action(t('save'),()=>{validateFields(area);exercise.restSeconds=seconds;for(const set of exercise.setRows){delete set.restHidden;delete set.restSeconds;restStates.delete(exercise.id+':'+set.id);}notify();render();done();},{primary:true}));},language);}));
  body.append(option('replace',t('replace'),()=>{close();return replace(exercise);}));
  body.append(option('link',d('exerciseGroup')+(exercise.group?' · '+exercise.group:''),()=>{close();return sheet(d('exerciseGroup'),(area,done)=>{
   let group=exercise.group;area.append(field(t('group'),group,text=>group=text,{placeholder:t('ungrouped'),maxlength:100}),action(t('save'),()=>{validateFields(area);exercise.group=group.trim();notify();render();done();},{primary:true}));
  },language);}));
  if(['weighted','assisted'].includes(exercise.type))body.append(option('settings',d('exercisePreferences'),()=>{close();return sheet(d('exercisePreferences'),(area,done)=>{
   let unit=exercise.displayWeightUnit||weightUnit;area.append(selectField(d('weightUnit'),unit,[['kg','kg'],['lb','lb']],text=>unit=text),action(t('save'),()=>{exercise.displayWeightUnit=unit;notify();render();done();},{primary:true}));
  },language);}));
  for(const [delta,key]of [[-1,'up'],[1,'down']]){const button=option(key==='up'?'up':'down',t(key),()=>{close();move(exercise,delta);});button.disabled=value.exercises.indexOf(exercise)+delta<0||value.exercises.indexOf(exercise)+delta>=value.exercises.length;if(!button.disabled)body.append(button);}
  body.append(option('plate',t('plates'),()=>{close();return calculators('plates',{language,weightUnit:exercise.displayWeightUnit||weightUnit});}),option('chart',t('warmupCalc'),()=>{close();return calculators('warmupCalc',{language,weightUnit:exercise.displayWeightUnit||weightUnit});}),option('trash',t('remove'),()=>{close();removeExercise(exercise);}));
 },language);}
 function setMenu(exercise,set,anchor){
  return actionMenu(sheet,anchor,t('set'),(body,close,item)=>{
   for(const kind of SET_TYPES){
    const button=action(t(kind),()=>{set.type=kind;notify();render();close();});
    button.setAttribute('aria-pressed',String(set.type===kind));
    body.append(item(set.type===kind?'check':'plate',button));
   }
   body.append(item('chart',action(t('rpe')+(set.rpe==null?'':' · '+set.rpe),()=>{
    close();
    return sheet(t('rpe'),(area,done)=>{
     let value=set.rpe;
     area.append(field(t('rpe'),value,text=>value=text,{type:'number',min:0,max:10,step:.5}),
      action(t('save'),()=>{validateFields(area);set.rpe=numeric(value,10);notify();done();},{primary:true}));
    },language);
   })),item('trash',action(t('remove'),()=>{close();removeSet(exercise,set);})));
  },language);
 }
 function render(){
  restControls.length=0;pendingSwipes.length=0;exercises.replaceChildren();
  for(const exercise of value.exercises){
   const unit=exercise.displayWeightUnit||weightUnit,mass=massFactor(unit);
   const card=e('section',{class:'training-exercise','data-exercise-id':exercise.id}),body=e('div',{class:'training-exercise-body'}),heading=e('div',{class:'training-exercise-heading'}),title=action(exerciseName(exercise,exerciseLanguage),()=>onExercise(exercise));title.classList.add('training-exercise-name');heading.append(title);
   if(!readOnly){const more=action('⋯',event=>exerciseMenu(exercise,event.currentTarget),{icon:true});more.setAttribute('aria-label',exerciseName(exercise,exerciseLanguage)+' · '+t('edit'));heading.append(more);}
   card.append(heading);if(!readOnly)swipeAfterAppend(heading,()=>removeExercise(exercise));
   if(exercise.group)body.append(p(t('group')+' · '+exercise.group,'training-group'));
   if(exercise.rir!=null)body.append(p('RIR · '+exercise.rir,'training-version'));
   const pinned=pins.find(row=>row.id===exercise.exerciseId)?.note;if(pinned)body.append(note(exercise,pinned,'pinned'));
   if(exercise.notes.coach){const instructions=e('details',{class:'training-notes training-note-coach'},e('summary',{},t('coachNotes')),p(exercise.notes.coach,'planner-prose'));body.append(instructions);}
   if(exercise.notes.client)body.append(note(exercise,exercise.notes.client,'client'));if(session&&exercise.sessionNote)body.append(note(exercise,exercise.sessionNote,'session'));
   const keys=columns(exercise.type),previous=latestExercise(history.filter(row=>row.id!==value.id),exercise.exerciseId,value.startedAt||Infinity),table=e('div',{class:'training-set-table training-session-table strong-set-table',role:'table','data-weight-mode':exercise.type,'aria-label':exerciseName(exercise,exerciseLanguage)}),head=e('div',{class:'strong-set-head',role:'row'});
   table.style.setProperty('--strong-value-count',String(keys.length));
   const label=key=>key==='weightKg'?unit:key==='assistanceKg'?t('assistance')+' '+unit:key==='seconds'?timeUnit:key==='distanceM'?distanceUnit:t('reps');
   head.append(e('span',{role:'columnheader'},t('set')),e('span',{role:'columnheader'},t('previous')),...keys.map(key=>key==='assistanceKg'?e('span',{role:'columnheader'},d('assistanceShort'),e('small',{class:'strong-set-unit'},unit)):e('span',{role:'columnheader'},label(key))),e('span',{role:'columnheader','aria-label':session?t('done'):t('edit')},session?'✓':trainingIcon('lock')));
   table.append(head);
   for(const [index,set]of exercise.setRows.entries()){
    const line=e('div',{class:'strong-set-line'+(set.completed?' training-set-complete':''),role:'row','data-set-id':set.id}),type=set.type==='normal'?String(index+1):({warmup:'W',drop:'D',failure:'F'})[set.type];
    const number=readOnly?e('span',{},type):action(type,event=>setMenu(exercise,set,event.currentTarget),{icon:true});number.classList.add('training-set-number');number.setAttribute('aria-label',t('set')+' '+(index+1)+' · '+t(set.type));line.append(number);
    const old=previous?.type===exercise.type?previous.setRows.filter(row=>validCompleted(previous,row)&&row.type===set.type)[exercise.setRows.slice(0,index).filter(row=>row.type===set.type).length]:null;
    const factor=key=>['weightKg','assistanceKg'].includes(key)?mass:key==='distanceM'?distance:key==='seconds'?time:1;
    line.append(e('span',{class:'training-previous',role:'cell'},old?setText(exercise,old,unit,settings):'—'));
    for(const key of keys){
     if(readOnly){line.append(e('span',{role:'cell'},set[key]==null?'—':rounded(set[key]/factor(key))));continue;}
     const input=e('input',{type:'text',inputmode:key==='reps'?'numeric':'decimal',value:rounded(set[key]==null?null:set[key]/factor(key)),placeholder:'—','data-value':key,'aria-label':exerciseName(exercise,exerciseLanguage)+' · '+t('set')+' '+(index+1)+' · '+label(key)});
     input.toggleAttribute('data-compact-value',input.value.length>5);
     input.oninput=()=>{input.toggleAttribute('data-compact-value',input.value.length>5);try{const number=numeric(input.value);if(key==='reps'&&number!=null&&!Number.isInteger(number))throw new Error(t('newValue'));set[key]=number==null?null:number*factor(key);input.setCustomValidity('');input.removeAttribute('aria-invalid');notify();}catch(error){input.setCustomValidity(error.message);input.setAttribute('aria-invalid','true');}};
     input.onkeydown=event=>{if(event.key!=='Enter')return;event.preventDefault();const inputs=[...root.querySelectorAll('input[data-value]')],next=inputs[inputs.indexOf(input)+1];if(next)next.focus();else input.blur();};line.append(input);
    }
    if(session){const done=e('input',{type:'checkbox',disabled:readOnly,'aria-label':t('done')+' · '+exerciseName(exercise,exerciseLanguage)+' · '+(index+1)});done.checked=!!set.completed;done.onchange=()=>{set.completed=done.checked;if(set.completed&&!validCompleted(exercise,set)){set.completed=false;done.checked=false;showError(new Error(t('checkedRequired')));return;}const seconds=set.restSeconds??exercise.restSeconds??settings.defaultRestSeconds??90;if(set.completed&&!set.restHidden&&settings.restEnabled!==false&&seconds>0)value.timer={exerciseId:exercise.id,setId:set.id,durationSeconds:seconds,endAt:Date.now()+seconds*1000,remaining:null,paused:false};else if(value.timer?.setId===set.id)value.timer=null;notify();render();};line.append(e('label',{class:'training-check-target'},done));}else line.append(e('span',{class:'strong-set-locked','aria-hidden':'true'},'—'));
    table.append(line);if(!readOnly)swipeAfterAppend(line,()=>removeSet(exercise,set));
    if(!readOnly&&!set.restHidden){const key=exercise.id+':'+set.id;if(!restStates.has(key))restStates.set(key,{});const control=inlineRest({value,exercise,set,state:restStates.get(key),language,changed:notify,always:true,allowRun:session});control.node.classList.add('strong-rest');table.append(control.node);restControls.push(control);swipeAfterAppend(control.node,()=>{set.restHidden=true;if(value.timer?.setId===set.id)value.timer=null;notify();render();undoNotice(language,()=>{delete set.restHidden;notify();render();});});}
   }
   body.append(table);
   if(!readOnly){const add=action('+ '+t('set'),()=>{const last=exercise.setRows.at(-1),next=setRow({...copy(last||{}),id:id(),completed:false});delete next.restHidden;exercise.setRows.push(next);notify();render();});add.classList.add('training-add-set');body.append(add);}
   card.append(body);exercises.append(card);
  }
  for(const {node,remove}of pendingSwipes)if(node.isConnected||node.parentNode)swipeDelete(node,{remove,language});
 }
 root.append(exercises);
 if(!readOnly){const add=action('+ '+t('addExercise'),async()=>{const selected=await exercisePicker({language,exerciseLanguage,custom,onCustom,onDetails:onExercise,multiple:true});if(!selected)return;for(const definition of Array.isArray(selected)?selected:[selected])value.exercises.push(normaliseExercise({...definition,id:id(),exerciseId:definition.id,setRows:[setRow()],restSeconds:value.restSeconds??settings.defaultRestSeconds??90}));notify();render();});add.classList.add('training-add-exercise');root.append(add);}
 render();
 if(session&&!readOnly){const timer=setInterval(()=>{if(!root.isConnected){clearInterval(timer);return;}for(const control of restControls)control.tick();},1000);timer.unref?.();}
 return root;
}
