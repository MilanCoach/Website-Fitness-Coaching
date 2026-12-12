import {e,p,field,selectField,downloadBlob,showError,validateFields} from '../planner/ui.js';
import {action,sheet,choose,promptText,confirmAction,workoutEditor,noteBlock} from './editor.js';
import {historyView,statisticsView,workoutDetails,totals,metricLabel,metricValue} from './review.js';
import {copy,id,template,startWorkout,structure,reusable,normaliseSession,completeSets,summary,sessionRecords,legacySessions,csv,day,exerciseName} from './model.js';
import {tr} from './locale.js';

const collections={session:'sessions',template:'templates',draft:'drafts',exercise:'exercises',pin:'pins',request:'requests'};
export function createTrainingClient({api,getPWA=()=>null}={}){
 let state=null,bootstrap=null,container=null,screen='main',editing=null,selectedExercise=null,clock=null,disposed=false;
 const records=new Map();let status;
 const language=()=>bootstrap?.profile.preferences.language||'en',exerciseLanguage=()=>bootstrap?.profile.preferences.exerciseLanguage||'en',weightUnit=()=>bootstrap?.profile.preferences.weightUnit||'kg',t=key=>tr(language(),key),pwa=()=>getPWA();
 const sessions=()=>[...state.sessions.filter(row=>!row.deleted),...legacySessions(state.legacy)],settings=()=>state.settings||{},readOnly=()=>!!bootstrap?.departure;
 function merge(kind,value){if(kind==='session'&&value.legacyIdentities?.length){const hidden=new Set(value.legacyIdentities);state.legacy=state.legacy.filter(row=>!hidden.has(row.identity));}if(kind==='settings'){state.settings=copy(value);return;}const key=collections[kind];state[key]=state[key].filter(row=>row.id!==value.id);if(!value.deleted)state[key].push(copy(value));}
 function record(kind,value){const key=kind+':'+value.id;if(!records.has(key))records.set(key,{kind,id:value.id,value:copy(value),revision:value.revision||0,generation:0,dirty:false,saving:null,retry:0,timer:null});return records.get(key);}
 const active=()=>state.sessions.find(row=>row.status==='active'&&!row.deleted);
 function pending(){return [...records.values()].some(row=>row.dirty||row.saving);}
 function announce(){if(status)status.textContent=!navigator.onLine?t('offline'):pending()?t('saving'):'';pwa()?.saving(pending());}
 function inputFor(row){return {kind:row.kind,id:row.id,value:copy(row.value),revision:row.revision,deleted:!!row.deleted,operationId:id()};}
 function stage(row){pwa()?.stageTraining(inputFor(row),row.generation);}
 function touch(row,{immediate=false}={}){
  row.generation++;row.dirty=true;merge(row.kind,{...row.value,revision:row.revision,deleted:!!row.deleted});stage(row);clearTimeout(row.timer);announce();
  if(immediate)return save(row);
  row.timer=setTimeout(()=>void save(row).catch(()=>{}),250);
 }
 async function save(row){
  if(row.saving){await row.saving;if(row.dirty)return save(row);return;}
  if(!row.dirty)return;clearTimeout(row.timer);
  if(!row.input){row.input=inputFor(row);row.inputGeneration=row.generation;}const generation=row.inputGeneration,input=row.input;announce();
  row.saving=(async()=>{try{
   const result=await api('training-save',input);if(disposed)return;
   row.revision=result.revision;row.value.revision=result.revision;if(result.edited)row.value.edited=result.edited;row.input=null;row.retry=0;row.dirty=generation!==row.generation;
   merge(row.kind,{...row.value,revision:row.revision,deleted:!!row.deleted});
   if(!row.dirty)await pwa()?.unstageTraining(input,generation);else stage(row);
  }catch(error){
   if(disposed)return;row.dirty=true;row.retry++;
   if(error.code==='local_persistence_failed'||error.code==='planner_conflict'||error.code==='training_active_exists'||error.status>=400&&error.status<500){showError(error);if(['planner_conflict','training_active_exists'].includes(error.code)&&(!pwa()?.vault.enabled||!pwa()?.vault.unlocked))offerConflict(row);throw error;}
   if(!pwa()?.vault.enabled)showError(new Error(t('storage')));
   row.timer=setTimeout(()=>void save(row).catch(()=>{}),Math.min(60000,1000*2**Math.min(6,row.retry)));
   if(row.retry>=4&&navigator.onLine)void api('sync-diagnostic',{operation:'training-save',code:error.code||'sync_failed',correlationId:input.operationId}).catch(()=>{});
   throw error;
  }finally{row.saving=null;announce();}})();
  await row.saving;if(row.dirty)return save(row);
 }
 function offerConflict(row){
  const target=document.querySelector('dialog[open]')||container;if(!target||target.querySelector('.training-conflict'))return;
  const box=e('div',{class:'training-conflict notice'},p('This item changed on another device. Choose which version to keep.'));
  box.append(action('Keep my changes',async()=>{
   const current=await api('training-item',{kind:row.kind,id:row.id});
   if(!await confirmAction('Keep my changes','Replace the current server copy with your local changes?',language()))return;
   if(row.kind==='session'&&row.value.status==='active'&&!row.deleted){const remote=await api('training-state'),other=remote.sessions.find(value=>value.status==='active'&&value.id!==row.id);if(other){if(!await confirmAction(t('discard'),'Discard the other active workout and keep this one?',language()))return;await api('training-save',{kind:'session',id:other.id,value:other,revision:other.revision,deleted:true,operationId:id()});}}
   row.revision=current?.revision||0;row.input=null;await touch(row,{immediate:true});box.remove();
  }),action('Use server version',async()=>{
   if(!await confirmAction('Use server version','Discard your pending edits to this item?',language()))return;
   row.dirty=false;row.input=null;clearTimeout(row.timer);records.delete(row.kind+':'+row.id);state=await api('training-state');for(const pending of records.values())if(pending.dirty)merge(pending.kind,{...pending.value,revision:pending.revision,deleted:!!pending.deleted});for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();navigate('main');
  }));target.append(box);
 }
 async function flush(){for(const row of records.values())if(row.dirty||row.saving)await save(row);}
 async function mutate(kind,value,{deleted=false}={}){const row=record(kind,value);if(row.dirty||row.saving)await save(row);row.value=copy(value);row.revision=value.revision??row.revision;row.deleted=deleted;await touch(row,{immediate:true});return {...copy(row.value),revision:row.revision};}
 async function mount(target,data,{preserve=false}={}){
  disposed=false;bootstrap=data;container=target;if(!preserve){screen='main';editing=null;}container.classList.add('training-surface');
  if(!pending()){const next=await api('training-state');if(disposed||target!==container||!target.isConnected)return;state=next;for(const [key,row]of records)if(!row.dirty&&!row.saving&&row!==editing)records.delete(key);}
  if(screen==='main'&&!readOnly()){for(const draft of [...state.drafts]){const next=state.coachTemplates.find(row=>row.id===draft.id);if(!next||draft.source.templateVersion===next.templateVersion)continue;const decision=await choose(t('newVersion'),[['keep',t('keepDraft')],['discard',t('openNew')]],language());if(!decision)continue;if(decision==='keep'&&!await personalCopy(draft,draft.source))continue;await mutate('draft',draft,{deleted:true});}}
  render();
 }
 function navigate(next){screen=next;editing=null;render();const portal=document.querySelector('#portal');if(portal)portal.scrollTop=0;window.scrollTo({top:0,behavior:'instant'});}
 function render(){
  clearInterval(clock);if(!container?.isConnected||!state)return;container.replaceChildren();container.oninput=null;container.onclick=null;
  container.dataset.screen=screen;
  const links=e('div',{class:'training-top-actions'}),top=e('div',{class:'training-top'},screen==='session'?null:e('h1',{},screen==='main'?t('training'):t(screen==='template'?'new':screen)),links);
  if(screen!=='main')links.append(action(t('back'),()=>navigate('main')));else for(const [key,label]of [['history','history'],['statistics','statistics'],['past','past']])links.append(action(t(label),()=>navigate(key)));container.append(top);status=e('p',{class:'training-save-status',role:'status'});container.append(status);announce();
  if(screen==='main')main();else if(screen==='history')container.append(historyView({sessions:sessions(),language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),onOpen:openHistory,onPast:readOnly()?null:logPast,onExport:exportHistory}));else if(screen==='statistics')container.append(statisticsView({sessions:sessions(),language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),exerciseId:selectedExercise}));else if(screen==='past')past();else if(screen==='session')session();else if(screen==='template')editTemplate();
 }
 function templateCard(entry){
  const value=entry.template||entry,card=e('article',{class:'training-template-card'}),open=action(value.name,()=>preview(entry));open.classList.add('training-template-name');const menu=action('⋯',()=>templateMenu(entry),{icon:true});menu.setAttribute('aria-label',value.name+' · '+t('edit'));
  const previewList=e('ul',{class:'training-template-preview'});for(const exercise of value.exercises.slice(0,4))previewList.append(e('li',{},e('span',{class:'training-template-set-count'},String(exercise.setRows.length)+' ×'),exerciseName(exercise,exerciseLanguage())));
  if(value.exercises.length>4)previewList.append(e('li',{class:'training-template-more'},'+'+(value.exercises.length-4)));
  card.append(e('div',{class:'training-row'},open,menu),previewList);
  const draft=entry.kind==='coach'&&state.drafts.find(row=>row.id===entry.id),requested=state.requests.find(row=>row.source.id===entry.id&&row.status==='pending');if(draft&&JSON.stringify(template(draft))!==JSON.stringify(template(entry.template)))card.append(e('small',{class:'training-draft'},t('draft')));if(requested)card.append(e('small',{class:'training-draft'},t('requested')));return card;
 }
 function main(){
  if(!readOnly()){const quick=action(active()?t('resume'):t('empty'),()=>active()?openSession(active()):start(null),{primary:true});quick.classList.add('training-quick-start');container.append(quick);}
  for(const kind of ['coach','personal']){const area=e('section',{class:'training-template-area'}),menu=action('⋯',()=>areaMenu(kind),{icon:true});menu.setAttribute('aria-label',t(kind)+' · '+t('settings'));const controls=e('div',{class:'training-library-actions'},kind==='personal'&&!readOnly()?action('+ '+t('new'),newTemplate):null,menu);area.append(e('div',{class:'training-area-heading'},e('h2',{},t(kind)),controls));
   if(kind==='coach'){if(state.programme)area.append(p(state.programme.title+' · v'+state.programme.sequence,'training-version'));if(state.programme?.instructions)area.append(action(t('instructions'),()=>sheet(t('instructions'),body=>body.append(p(state.programme.instructions,'planner-prose')),language())));const grid=e('div',{class:'training-template-grid'});for(const entry of state.coachTemplates)grid.append(templateCard(entry));area.append(grid);if(!state.coachTemplates.length)area.append(p(t('noCoach'),'muted'));}
   else{const folders=new Map();for(const value of [...state.templates].sort((a,b)=>(a.order||0)-(b.order||0))){if(!folders.has(value.folder||''))folders.set(value.folder||'',[]);folders.get(value.folder||'').push(value);}for(const [name,values]of folders){const grid=e('div',{class:'training-template-grid'}),group=name?e('details',{class:'training-folder',open:true},e('summary',{},name),grid):grid;for(const value of values)grid.append(templateCard({id:value.id,kind:'personal',template:value,revision:value.revision}));area.append(group);}if(!state.templates.length)area.append(p(t('noTemplates'),'muted'));}container.append(area);
  }
 }
 async function areaMenu(kind){return sheet(t(kind),(body)=>{const entries=kind==='coach'?state.coachTemplates:state.templates.map(value=>({id:value.id,kind:'personal',template:value,revision:value.revision}));for(const entry of entries)body.append(action(entry.template.name+' · '+t('pdf'),()=>downloadTemplate(entry)));if(!readOnly())body.append(action(t('settings'),trainingSettings));},language());}
 async function newTemplate(){const name=await promptText(t('new'),t('name'),t('new'),language());if(!name?.trim())return;const value=template({id:id(),name,order:Math.max(0,...state.templates.map(row=>row.order||0))+10});editing=record('template',value);await touch(editing,{immediate:true});screen='template';render();}
 async function personalCopy(value,origin=null){
  if(!origin&&value.source?.kind==='coach')origin=value.source;
  const name=await promptText(t('copy'),t('name'),(value.template||value).name,language());if(!name?.trim())return null;
  const saved=template({...copy(value.template||value),id:id(),name,order:Math.max(0,...state.templates.map(row=>row.order||0))+10});if(origin)saved.origin={id:origin.id,versionId:origin.versionId};return mutate('template',saved);
 }
 async function templateMenu(entry){return sheet(entry.template.name,(body,close)=>{
  body.append(action(t('pdf'),()=>downloadTemplate(entry)));if(readOnly())return;
  body.append(action(t('edit'),async()=>{close();await openTemplate(entry);}),action(t('copy'),async()=>{await personalCopy(entry.template,entry.kind==='coach'?entry:null);close();render();}));
  if(entry.kind==='personal'){const value=state.templates.find(row=>row.id===entry.id);body.append(action(t('rename'),async()=>{const name=await promptText(t('rename'),t('name'),value.name,language());if(name?.trim()){await mutate('template',{...value,name:name.trim()});close();render();}}),action(t('duplicate'),async()=>{await personalCopy(value);close();render();}),action(t('folder'),async()=>{const folder=await promptText(t('folder'),t('folder'),value.folder||'',language());if(folder!==null){await mutate('template',{...value,folder});close();render();}}));for(const [direction,key]of [[-1,'up'],[1,'down']])body.append(action(t(key),async()=>{const sorted=[...state.templates].sort((a,b)=>(a.order||0)-(b.order||0)),index=sorted.findIndex(row=>row.id===value.id),other=sorted[index+direction];if(other){sorted.splice(index,1);sorted.splice(index+direction,0,value);for(const [i,row]of sorted.entries())if(row.order!==i*10)await mutate('template',{...row,order:i*10});}close();render();}));body.append(action(t('remove'),async()=>{if(await confirmAction(t('remove'),t('removeConfirm'),language())){await mutate('template',value,{deleted:true});close();render();}}));}
 },language());}
 async function preview(entry){return sheet(entry.template.name,(body,close)=>{body.append(noteBlock(t('coachNotes'),entry.template.notes.coach),noteBlock(t('yourNotes'),entry.template.notes.client),workoutEditor({value:entry.template,mode:'reference',language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),onExercise:exercise=>exerciseDetails(exercise)}));if(!readOnly())body.append(action(t('start'),async()=>{close();await start(entry);},{primary:true}),action(t('edit'),async()=>{close();await openTemplate(entry);}));},language());}
 async function start(entry){if(active()){openSession(active());return;}const value=startWorkout(entry,sessions(),Date.now(),settings());editing=record('session',value);await touch(editing,{immediate:true});screen='session';render();}
 function openSession(value){editing=record('session',value);screen='session';render();}
 async function openTemplate(entry){
  if(entry.kind==='personal')editing=record('template',entry.template);
  else{let existing=state.drafts.find(row=>row.id===entry.id);if(existing&&existing.source.templateVersion!==entry.templateVersion){const selected=await choose(t('newVersion'),[['keep',t('keepDraft')],['discard',t('openNew')]],language());if(!selected)return;if(selected==='keep'&&!await personalCopy(existing,{id:existing.source.id,versionId:existing.source.versionId}))return;await mutate('draft',existing,{deleted:true});existing=null;}
   const value=existing||{...copy(entry.template),source:{id:entry.id,versionId:entry.versionId,templateVersion:entry.templateVersion},revision:state.tombstones.find(row=>row.kind==='draft'&&row.id===entry.id)?.revision||0};editing=record('draft',value);if(!existing){editing.value=copy(value);editing.revision=value.revision||0;editing.deleted=false;}
  }screen='template';render();
 }
 function editorOptions(row,mode){return {value:row.value,mode,language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),history:sessions(),custom:state.exercises,pins:state.pins,changed:()=>touch(row),onTimer:exercise=>startRest(row,exercise),onExercise:exercise=>exerciseDetails(exercise),onCustom:exercise=>mutate('exercise',{...exercise,revision:state.exercises.find(row=>row.id===exercise.id)?.revision||0}),onPin:async(exerciseId,note)=>{const existing=state.pins.find(row=>row.id===exerciseId);await mutate('pin',{id:exerciseId,note,revision:existing?.revision||0});}};}
 function editTemplate(){
  const row=editing;if(!row){navigate('main');return;}const original=row.kind==='draft'?[...state.coachTemplates,...state.pastTemplates].find(entry=>entry.id===row.value.source.id&&entry.templateVersion===row.value.source.templateVersion)?.template:null;
  container.append(field(t('name'),row.value.name,value=>{row.value.name=value;touch(row);}),field(t('restSeconds'),row.value.restSeconds,value=>{row.value.restSeconds=value===''?null:Number(value);touch(row);},{type:'number',min:0,step:1}),noteBlock(t('coachNotes'),row.value.notes.coach),field(t('yourNotes'),row.value.notes.client,value=>{row.value.notes.client=value;touch(row);},{multiline:true}),workoutEditor(editorOptions(row,'template')));
  const controls=e('div',{class:'training-template-controls'});container.append(controls);const draw=()=>{controls.replaceChildren();if(row.kind==='draft'&&original&&JSON.stringify(template(row.value))!==JSON.stringify(template(original))){controls.append(p(state.requests.some(request=>request.source.id===row.id&&request.status==='pending')?t('requested'):t('draft'),'training-draft'),action(t('request'),()=>requestChanges(row.value.source,row.value)),action(t('copy'),()=>personalCopy(row.value,row.value.source)),action(t('restore'),async()=>{if(await confirmAction(t('restore'),t('restoreConfirm'),language())){await mutate('draft',{...row.value,revision:row.revision},{deleted:true});editing=null;navigate('main');}}));}else if(row.kind==='template')controls.append(action(t('save'),async()=>{await flush();navigate('main');}));};
  container.oninput=draw;container.onclick=()=>queueMicrotask(draw);draw();
 }
 function session(){
  const row=editing;if(!row){navigate('main');return;}const value=row.value,header=e('div',{class:'training-session-header'}),elapsed=e('span',{class:'training-elapsed'}),timer=e('div',{class:'training-timer',role:'status'}),controls=e('div',{class:'training-row training-session-controls'});
  const editingPast=value.status==='complete';controls.append(action(editingPast?t('save'):t('finish'),()=>editingPast?saveCorrection(row):finish(row),{primary:true}),action(editingPast?t('back'):t('discard'),async()=>{if(editingPast){await flush();editing=null;navigate('history');return;}if(await confirmAction(t('discard'),t('confirmDiscard'),language())){await mutate('session',{...value,revision:row.revision},{deleted:true});editing=null;navigate('main');}}));
  const name=action(value.name,async()=>{const result=await promptText(t('rename'),t('name'),value.name,language());if(result?.trim()){value.name=result.trim();touch(row);render();}});name.classList.add('training-workout-name');header.append(controls,e('h1',{},name),elapsed);container.append(header);
  if(editingPast)container.append(dateField(value,()=>touch(row)),field(t('duration'),value.durationSeconds/60,minutes=>{value.durationSeconds=Number(minutes)*60;touch(row);},{type:'number',min:0,step:'any'}));
  container.append(timer,workoutEditor({...editorOptions(row,'session'),changed:()=>touch(row)}));
  if(editingPast)container.append(field(t('workoutNote'),value.workoutNote,text=>{value.workoutNote=text;touch(row);}),field(t('report'),value.report,text=>{value.report=text;touch(row);}));
  const tick=()=>{if(!container?.isConnected){clearInterval(clock);return;}elapsed.textContent=Math.floor((editingPast?value.durationSeconds:Math.max(0,Date.now()-value.startedAt)/1000)/60)+':'+String(Math.floor(editingPast?value.durationSeconds%60:Math.max(0,Date.now()-value.startedAt)/1000%60)).padStart(2,'0');
   if(!value.timer){timer.replaceChildren();return;}const remaining=value.timer.paused?value.timer.remaining:Math.max(0,Math.ceil((value.timer.endAt-Date.now())/1000));timer.replaceChildren(e('strong',{},t('rest')+' · '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')),action(value.timer.paused?t('restart'):t('pause'),()=>{if(value.timer.paused){value.timer.endAt=Date.now()+value.timer.remaining*1000;value.timer.paused=false;}else{value.timer.remaining=remaining;value.timer.paused=true;}touch(row);tick();}),action('+30 s',()=>{if(value.timer.paused)value.timer.remaining+=30;else value.timer.endAt+=30000;touch(row);tick();}),action('−15 s',()=>{if(value.timer.paused)value.timer.remaining=Math.max(0,value.timer.remaining-15);else value.timer.endAt-=15000;touch(row);tick();}),action(t('stop'),()=>{value.timer=null;touch(row);tick();}));if(!remaining&&!value.timer.paused&&!value.timer.notified){value.timer.notified=true;timer.prepend(p(t('restDone')));navigator.vibrate?.(150);}};
  tick();clock=setInterval(tick,1000);
 }
 function startRest(row,exercise){row.value.timer={exerciseId:exercise.id,endAt:Date.now()+(exercise.restSeconds??settings().defaultRestSeconds??90)*1000,remaining:null,paused:false};touch(row);render();}
 function dateField(value,changed){const local=new Date(value.startedAt-new Date(value.startedAt).getTimezoneOffset()*60000).toISOString().slice(0,16);return field(t('date'),local,text=>{const parsed=Date.parse(text);if(!Number.isFinite(parsed))return;value.startedAt=parsed;value.date=day(parsed);changed();},{type:'datetime-local',required:true});}
 async function saveCorrection(row){validateFields(container);normaliseSession(row.value);await touch(row,{immediate:true});editing=null;navigate('history');}
 async function logPast(){const value=startWorkout(null,[],Date.now(),settings());value.name=t('logPast');value.status='complete';value.completedAt=Date.now();value.durationSeconds=0;openSession(value);}
 async function finish(row){
  validateFields(container);await flush();const value=copy(row.value);value.status='complete';value.completedAt=Date.now();value.durationSeconds=Math.max(0,Math.round((value.completedAt-value.startedAt)/1000));value.timer=null;const modified=value.startingTemplate&&structure(value)!==structure(value.startingTemplate);
  await sheet(t('summary'),(body,close)=>{const completedExercises=value.exercises.filter(exercise=>exercise.setRows.some(set=>set.completed)).length;body.append(totals([value],{language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit()}),p(completedExercises+' '+t('completedExercises')),dateField(value,()=>{}),field(t('duration'),value.durationSeconds/60,text=>value.durationSeconds=Number(text)*60,{type:'number',min:0,step:'any'}));
   const records=sessionRecords(value,sessions().filter(session=>session.id!==value.id));if(records.length){body.append(e('h3',{},t('records')));for(const record of records.slice(0,12))body.append(p(record.exercise+' · '+metricLabel(record.metric,t,weightUnit(),settings().distanceUnit)+': '+metricValue(record.metric,record.value,weightUnit(),settings().distanceUnit)));}
   body.append(field(t('workoutNote'),value.workoutNote,text=>value.workoutNote=text,{multiline:true}));const report=field(t('reportText'),value.report,text=>value.report=text,{multiline:true});report.hidden=!value.report;body.append(action(t('report'),()=>{report.hidden=!report.hidden;if(!report.hidden)report.querySelector('textarea').focus();}),report,action(t('review'),()=>close()));
   let alsoTemplate=false;if(!value.source){const check=e('input',{type:'checkbox'});check.addEventListener('change',()=>alsoTemplate=check.checked);body.append(e('label',{class:'training-checkbox'},check,t('saveTemplate')));}
   const commit=async option=>{validateFields(body);normaliseSession(value);row.value=value;await touch(row,{immediate:true});if(option==='template')await mutate('template',{...reusable(value),id:value.source.id,revision:state.templates.find(row=>row.id===value.source.id)?.revision||0});else if(option==='request')await requestChanges(value.source,reusable(value));if(alsoTemplate)await personalCopy(value);close(true);editing=null;navigate('history');};
   body.append(action(t('record'),()=>commit('record'),{primary:true}));if(modified&&value.source)body.append(action(t(value.source.kind==='personal'?'recordTemplate':'recordRequest'),()=>commit(value.source.kind==='personal'?'template':'request')));
  },language());
 }
 async function requestChanges(source,proposal){
  const draft=state.drafts.find(row=>row.id===source.id);if(draft&&JSON.stringify(template(draft))!==JSON.stringify(template(proposal))){const choice=await choose(t('chooseProposal'),[['session',t('useSession')],['draft',t('useDraft')]],language());if(!choice)return;if(choice==='draft'){proposal=draft;source=draft.source;}}
  const note=await promptText(t('request'),t('noteRequest'),'',language(),true);if(note===null)return;const existing=state.requests.find(row=>row.id==='request:'+source.id);await mutate('request',{id:'request:'+source.id,revision:existing?.revision||0,source,proposal:reusable(proposal),note});render();
 }
 function past(){if(!state.pastTemplates.length)container.append(p(t('noPast'),'muted'));for(const entry of state.pastTemplates){const card=e('section',{class:'training-template-card'},e('h2',{},entry.template.name),p(entry.programme+' · v'+entry.sequence+' · '+new Date(entry.publishedAt).toLocaleDateString(language()),'muted'),action(t('history'),()=>sheet(entry.template.name,body=>body.append(workoutEditor({value:entry.template,mode:'reference',language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),onExercise:exerciseDetails})),language())),action(t('pdf'),()=>downloadTemplate(entry)));if(!readOnly())card.append(action(t('copy'),async()=>{await personalCopy(entry.template,entry);render();}));container.append(card);}
  for(const draft of state.drafts.filter(row=>!state.coachTemplates.some(entry=>entry.id===row.id)))container.append(e('section',{class:'training-template-card'},p(draft.name+' · '+t('draft')),action(t('copy'),()=>personalCopy(draft,draft.source)),action(t('restore'),async()=>{if(await confirmAction(t('restore'),t('restoreConfirm'),language())){await mutate('draft',draft,{deleted:true});render();}})));
 }
 async function openHistory(value){return workoutDetails(value,{language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),history:sessions(),onEdit:readOnly()?null:async value=>{document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());if(value.legacy){const adopted={...copy(value),id:id(),revision:0};delete adopted.legacy;openSession(adopted);}else openSession(value);},onDelete:readOnly()?null:async value=>{if(!await confirmAction(t('remove'),t('removeConfirm'),language()))return;if(value.legacy){const adopted={...copy(value),id:id(),revision:0};delete adopted.legacy;await mutate('session',adopted,{deleted:true});}else await mutate('session',value,{deleted:true});document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());await refresh();},onCopy:readOnly()?null:value=>personalCopy(value),onRequest:!readOnly()&&value.source?.kind==='coach'&&structure(value)!==structure(value.startingTemplate||value)?value=>requestChanges(value.source,reusable(value)):null});}
 function exerciseDetails(exercise){return sheet(exerciseName(exercise,exerciseLanguage()),body=>body.append(statisticsView({sessions:sessions(),language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),exerciseId:exercise.exerciseId})),language());}
 async function downloadTemplate(entry){const input={id:entry.id,source:entry.kind==='personal'?'personal':'coach',...(entry.kind==='personal'?{revision:entry.revision}:{templateVersion:entry.templateVersion})};let result;if(pwa())result=await pwa().file('training-pdf',input);else{const response=await fetch('/api/onboarding/client/training-pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),cache:'no-store'});if(!response.ok)throw new Error('The template could not be downloaded. Try again when online.');result={blob:await response.blob(),name:entry.template.name+'.pdf'};}downloadBlob(result.blob,result.name);}
 async function exportHistory(){await flush();downloadBlob(new Blob([csv(state.sessions,state.legacy)],{type:'text/csv;charset=utf-8'}),'training-history.csv');}
 function trainingSettings(){return sheet(t('settings'),(body,close)=>{const value=copy(settings()),check=e('input',{type:'checkbox'});check.checked=value.restEnabled!==false;check.addEventListener('change',()=>value.restEnabled=check.checked);body.append(field(t('defaultRest'),value.defaultRestSeconds,text=>value.defaultRestSeconds=Number(text),{type:'number',min:0,step:1}),e('label',{class:'training-checkbox'},check,t('autoRest')),selectField(t('time'),value.timeUnit||'s',[['s','s'],['min','min']],text=>value.timeUnit=text),selectField(t('distanceUnit'),value.distanceUnit||'km',[['km','km'],['mi','mi'],['m','m'],['yd','yd']],text=>value.distanceUnit=text),action(t('save'),async()=>{validateFields(body);await mutate('settings',{...value,id:'settings'});close();}));},language());}
 async function refresh(){await flush();state=await api('training-state');render();}
 return {mount,flush,pending,refresh,async previewTemplate(id){const entry=state?.coachTemplates.find(row=>row.id===id);if(entry)return preview(entry);},dispose(){disposed=true;clearInterval(clock);for(const row of records.values())clearTimeout(row.timer);records.clear();state=null;container=null;editing=null;screen='main';}};
}
