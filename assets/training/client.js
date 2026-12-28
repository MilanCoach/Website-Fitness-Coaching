import {designText} from './design-copy.js';
import {nextWorkout,nextCardio,workoutDecision,programmeMode} from './programme.js';
import {swipeDelete,undoNotice,pointerReorder} from './gestures.js';
import {actionMenu,formatTrainingDate,trainingIcon,bpmText,shortDuration,singleWorkoutNote} from './design-ui.js';
import {exerciseMetadata} from './catalogue.js';
import {workoutCelebration} from './strong-review.js';
import {nutritionText as _mgText, nutritionMessage as _mgFormat} from '../planner/nutrition/locale.js';
import {e,p,field,selectField,downloadBlob,showError,validateFields} from '../planner/ui.js';
import {action,sheet,choose,promptText,confirmAction,workoutEditor,noteBlock,exercisePicker,editCustomExercise} from './editor.js';
import {historyView,statisticsView,workoutDetails,cardioHistoryView,totals,metricLabel,metricValue} from './strong-review.js';
import {copy,id,template,rounded,validCompleted,startWorkout,structure,reusable,normaliseSession,completeSets,summary,sessionRecords,legacySessions,csv,day,exerciseName,sessionDate} from './model.js';
import {tr} from './locale.js';
import {durationText} from './rest.js';
import {homeSchedule,cardioMinutes,localDay,cardioPrescription,cardioEntries,normaliseHomeEntry} from '../planner/home-model.js';

const collections={session:'sessions',template:'templates',draft:'drafts',exercise:'exercises',pin:'pins',request:'requests',cardio:'cardioLogs'};
export function createTrainingClient({api,getPWA=()=>null,onChanged=async()=>{},onGuide=null}={}){
 let state=null,bootstrap=null,container=null,screen='main',editing=null,selectedExercise=null,clock=null,disposed=false;
 let scheduleStatus=null,programmeLoadError=false,templateEditBackup=null,templateDirty=false,templateEditSource=null,templateHadDraft=false;
 const records=new Map();let globalRoot=null,drawer=null,minibar=null,expanded=false,pastKind='coach',overlayClock=null;const collapsed={coach:false,personal:false};
 const language=()=>bootstrap?.profile.preferences.language||'en',exerciseLanguage=()=>bootstrap?.profile.preferences.exerciseLanguage||'en',weightUnit=()=>bootstrap?.profile.preferences.weightUnit||'kg',t=key=>tr(language(),key),pwa=()=>getPWA();
 const sessions=()=>[...state.sessions.filter(row=>!row.deleted),...legacySessions(state.legacy)],settings=()=>state.settings||{},readOnly=()=>!!bootstrap?.departure;
 function merge(kind,value){if(kind==='session'&&value.legacyIdentities?.length){const hidden=new Set(value.legacyIdentities);state.legacy=state.legacy.filter(row=>!hidden.has(row.identity));}if(kind==='settings'){state.settings=copy(value);return;}if(kind==='template'){state.archivedTemplates=(state.archivedTemplates||[]).filter(row=>row.id!==value.id);if(value.deleted)state.archivedTemplates.push(copy(value));}const key=collections[kind];state[key]=state[key].filter(row=>row.id!==value.id);if(!value.deleted)state[key].push(copy(value));}
 function record(kind,value){const key=kind+':'+value.id;if(!records.has(key))records.set(key,{kind,id:value.id,value:copy(value),revision:value.revision||0,generation:0,dirty:false,saving:null,retry:0,timer:null});return records.get(key);}
 const active=()=>state.sessions.find(row=>row.status==='active'&&!row.deleted);
 function pending(){return [...records.values()].some(row=>row.dirty||row.saving);}
 function announce(){/* Training changes are saved silently; errors retain the existing recovery path. */}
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
  const box=e('div',{class:'training-conflict notice'},p(_mgText("This item changed on another device. Choose which version to keep.")));
  box.append(action(_mgText("Keep my changes"),async()=>{
   const current=await api('training-item',{kind:row.kind,id:row.id});
   if(!await confirmAction(_mgText("Keep my changes"),_mgText("Replace the current server copy with your local changes?"),language()))return;
   if(row.kind==='session'&&row.value.status==='active'&&!row.deleted){const remote=await api('training-state'),other=remote.sessions.find(value=>value.status==='active'&&value.id!==row.id);if(other){if(!await confirmAction(t('discard'),_mgText("Discard the other active workout and keep this one?"),language()))return;await api('training-save',{kind:'session',id:other.id,value:other,revision:other.revision,deleted:true,operationId:id()});}}
   row.revision=current?.revision||0;row.input=null;await touch(row,{immediate:true});box.remove();
  }),action(_mgText("Use server version"),async()=>{
   if(!await confirmAction(_mgText("Use server version"),_mgText("Discard your pending edits to this item?"),language()))return;
   row.dirty=false;row.input=null;clearTimeout(row.timer);records.delete(row.kind+':'+row.id);state=await api('training-state');for(const pending of records.values())if(pending.dirty)merge(pending.kind,{...pending.value,revision:pending.revision,deleted:!!pending.deleted});for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();navigate('main');
  }));target.append(box);
 }
 async function flush(){for(const row of records.values())if(row.dirty||row.saving)await save(row);}
 async function mutate(kind,value,{deleted=false}={}){const row=record(kind,value);if(row.dirty||row.saving)await save(row);row.value=copy(value);row.revision=value.revision??row.revision;row.deleted=deleted;await touch(row,{immediate:true});return {...copy(row.value),revision:row.revision};}
 async function mount(target,data,{preserve=false}={}){
  disposed=false;bootstrap=data;container=target;if(!preserve){screen='main';editing=null;}container.classList.add('training-surface','training-strong');globalRoot=document.querySelector('#portal')||target.parentElement;
  if(!pending()){const next=await api('training-state');if(disposed||target!==container||!target.isConnected)return;state=next;for(const [key,row]of records)if(!row.dirty&&!row.saving&&row!==editing)records.delete(key);}
  await loadProgramme();
  if(screen==='main'&&!readOnly()){for(const draft of [...state.drafts]){const next=state.coachTemplates.find(row=>row.id===draft.id);if(!next||draft.source.templateVersion===next.templateVersion)continue;const decision=await choose(t('newVersion'),[['keep',t('keepDraft')],['discard',t('openNew')]],language());if(!decision)continue;if(decision==='keep'&&!await personalCopy(draft,draft.source))continue;await mutate('draft',draft,{deleted:true});}}
  render();
 }
 function navigate(next){screen=next;expanded=false;editing=null;render();const portal=document.querySelector('#portal');if(portal)portal.scrollTop=0;window.scrollTo({top:0,behavior:'instant'});}
 function render(){
 if(container?.isConnected&&state){
  container.replaceChildren();container.oninput=null;container.onclick=null;container.dataset.screen=screen;container.classList.add('training-strong');
  const links=e('div',{class:'training-top-actions'}),top=e('div',{class:'training-top'}),heading=e('h1',{},screen==='main'?d('onProgramme'):screen==='template'?_mgText('Edit template',language()):t(screen));
  if(screen==='template'){
   const cancel=action('×',closeTemplateEditor,{icon:true}),save=action(t('save'),saveTemplateEditor,{primary:true});cancel.setAttribute('aria-label',t('close'));top.classList.add('strong-editor-header');top.append(cancel,heading,save);
   let start=null;top.addEventListener('pointerdown',event=>{if(event.target.closest('button'))return;start=event.clientY;top.setPointerCapture?.(event.pointerId);});top.addEventListener('pointerup',event=>{if(start!==null&&event.clientY-start>65)void closeTemplateEditor();start=null;});
  }else{
   if(screen!=='main')links.append(action(t('back'),()=>navigate('main')));
   const more=action('⋯',event=>actionMenu(sheet,event.currentTarget,t('training'),(body,close,item)=>{
 const option=(icon,label,fn)=>item(icon,action(label,fn));
    if(!readOnly())body.append(option('folder',d('newFolder'),()=>{close();return newFolder();}));
    for(const key of ['history','statistics']){const link=option(key==='history'?'clock':'chart',t(key),()=>{close();navigate(key);});link.dataset.guide='training-'+key;body.append(link);}
    body.append(option('plate',t('exercise'),async()=>{close();const value=await exercisePicker({language:language(),exerciseLanguage:exerciseLanguage(),custom:state.exercises,onCustom:readOnly()?null:exercise=>mutate('exercise',exercise),onDetails:exerciseDetails});if(value)await exerciseDetails(value);}),option('archive',t('past'),()=>{close();pastKind='personal';navigate('past');}));
    if(!readOnly())body.append(option('settings',t('settings'),()=>{close();return trainingSettings();}));
    if(onGuide){const link=option('book',({de:'App-Anleitung',fr:'Guide de l’app',sr:'Vodič kroz aplikaciju'})[language()]||'App guide',()=>{close();onGuide('training');});link.dataset.guide='training-guide';body.append(link);}
   },language()),{icon:true});more.setAttribute('aria-label',t('training')+' · '+t('settings'));more.setAttribute('aria-haspopup','dialog');more.dataset.guide='training-menu';links.append(more);top.append(heading,links);
  }
  container.append(top);
  if(screen==='main')main();else if(screen==='history')container.append(historyView({sessions:sessions(),language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),onOpen:openHistory,onPast:readOnly()?null:logPast,onExport:exportHistory}));else if(screen==='statistics')container.append(statisticsView({sessions:sessions(),language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),exerciseId:selectedExercise}));else if(screen==='past')past();else if(screen==='template')editTemplate();
 }
 syncOverlay();
}
 function collapseWorkout(){expanded=false;editing=null;render();}
 function syncOverlay(){
  clearInterval(overlayClock);if(drawer){const old=drawer;drawer=null;old.close();old.remove();}minibar?.remove();minibar=null;if(!globalRoot?.isConnected||!state)return;
  const ongoing=active();globalRoot.classList.toggle('has-training-minimized',!!ongoing&&!expanded);
  if(expanded&&editing){
   const dialog=e('dialog',{class:'planner training-surface training-strong training-workout-sheet','aria-label':t('workout'),'data-no-tab-swipe':''}),grab=e('button',{type:'button',class:'training-sheet-handle','aria-label':t('minimise'),onclick:collapseWorkout},e('span',{})),body=e('div',{class:'training-sheet-scroll'});drawer=dialog;dialog.append(grab,body);globalRoot.append(dialog);session(body);dialog.addEventListener('cancel',event=>{event.preventDefault();collapseWorkout();});dialog.addEventListener('close',()=>{if(drawer===dialog)collapseWorkout();});
   let start=null;grab.addEventListener('pointerdown',event=>{start={y:event.clientY,id:event.pointerId};if(event.isTrusted)grab.setPointerCapture?.(event.pointerId);});grab.addEventListener('pointermove',event=>{if(!start)return;dialog.style.transform='translateY('+Math.max(0,event.clientY-start.y)+'px)';});grab.addEventListener('pointerup',event=>{if(!start)return;const distance=event.clientY-start.y;start=null;if(distance>65)collapseWorkout();else dialog.style.transform='';});grab.addEventListener('pointercancel',()=>{start=null;dialog.style.transform='';});
   let touch=null;body.addEventListener('touchstart',event=>{touch=body.scrollTop<=0&&event.touches.length===1&&!event.target.closest('input,textarea,select,button,a')?event.touches[0].clientY:null;},{passive:true});body.addEventListener('touchmove',event=>{if(touch==null)return;const dy=event.touches[0].clientY-touch;if(dy>8){event.preventDefault();dialog.style.transform='translateY('+dy+'px)';}},{passive:false});body.addEventListener('touchend',event=>{if(touch==null)return;const dy=event.changedTouches[0].clientY-touch;touch=null;if(dy>65)collapseWorkout();else dialog.style.transform='';});body.addEventListener('touchcancel',()=>{touch=null;dialog.style.transform='';});dialog.showModal();grab.focus({preventScroll:true});
  }else if(ongoing){
   minibar=e('button',{type:'button',class:'training-minimized training-strong','aria-label':t('resume'),onclick:()=>openSession(ongoing)},e('span',{class:'training-minimized-handle','aria-hidden':'true'}),e('strong',{},ongoing.name),e('span',{class:'training-minimized-elapsed'}));globalRoot.append(minibar);
   let rise=null;minibar.style.touchAction='none';minibar.addEventListener('pointerdown',event=>{rise=event.clientY;minibar.setPointerCapture?.(event.pointerId);});minibar.addEventListener('pointerup',event=>{const distance=rise==null?0:rise-event.clientY;rise=null;if(distance>40){event.preventDefault();openSession(ongoing);}});minibar.addEventListener('pointercancel',()=>{rise=null;});
  }
  const tick=()=>{if(!globalRoot?.isConnected){clearInterval(overlayClock);return;}const session=expanded?editing?.value:active();if(!session)return;const elapsed=durationText(session.status==='complete'?session.durationSeconds:Math.max(0,Date.now()-session.startedAt)/1000);drawer?.querySelector('.training-elapsed')?.replaceChildren(elapsed);minibar?.querySelector('.training-minimized-elapsed')?.replaceChildren(elapsed);if(minibar){const nav=globalRoot.querySelector('.portal-nav'),bottom=nav?Math.max(0,window.innerHeight-nav.getBoundingClientRect().top):80;minibar.style.bottom=bottom+'px';}};tick();overlayClock=setInterval(tick,1000);overlayClock.unref?.();
 }
 async function attach(root,data){globalRoot=root;bootstrap=data;if(!state||!pending()&&!expanded){state=await api('training-state');for(const [key,row]of records)if(!row.dirty&&!row.saving&&row!==editing)records.delete(key);}await loadProgramme();if(root.isConnected)syncOverlay();}
 function templateCard(entry){
 const value=effectiveTemplate(entry),card=e('article',{class:'training-template-card','data-template-id':entry.id,'data-template-kind':entry.kind,tabindex:0}),open=action(value.name,()=>preview(entry));open.classList.add('training-template-name');
 const more=action('⋯',event=>templateMenu(entry,event.currentTarget),{icon:true});more.dataset.templateMenu='true';more.setAttribute('aria-label',value.name+' · '+t('edit'));card.append(e('div',{class:'training-row'},open,more));
 const draft=entry.kind==='coach'&&state.drafts.find(row=>row.id===entry.id),requested=state.requests.find(row=>row.source.id===entry.id&&row.status==='pending');
 if(draft&&JSON.stringify(template(draft))!==JSON.stringify(template(entry.template))){const strip=action(t('draft'),()=>discardDraft(entry));strip.classList.add('training-draft-strip');card.append(strip);swipeDelete(strip,{language:language(),remove:()=>discardDraft(entry)});}
 const list=e('div',{class:'training-template-preview'});for(const exercise of value.exercises)list.append(e('div',{},exerciseName(exercise,exerciseLanguage())));card.append(list);
 const last=sessions().filter(row=>row.status==='complete'&&row.source?.id===entry.id&&row.source.kind===entry.kind).sort((a,b)=>b.startedAt-a.startedAt)[0];card.append(e('div',{class:'training-template-last'},trainingIcon('clock'),last?formatTrainingDate(last.date,language()):d('never')));
 if(requested)card.append(e('small',{class:'training-draft'},t('requested')));
 card.addEventListener('click',event=>{if(!event.target.closest('button,[data-swipe-bound]'))void preview(entry);});card.addEventListener('keydown',event=>{if(event.target===card&&(event.key==='Enter'||event.key===' ')){event.preventDefault();void preview(entry);}});return card;
}
 function main(){
 const next=plannedWorkout();
 if(next&&!readOnly()){
  if(next.date&&next.date!==localDay())container.append(p(datedCaption(next),'strong-plan-caption'));
  const name=action(next.template.name,()=>preview(next)),begin=action(d('beginWorkout'),()=>start(next),{primary:true});name.classList.add('strong-programme-name');begin.classList.add('strong-programme-start');container.append(e('section',{class:'strong-programme-row'},name,begin));
 }else if(!readOnly())container.append(p(programmeLoadError?d('syncProgramme'):d('noPrescription'),'strong-empty-plan'));
 if(!readOnly()){container.append(cardioSection());const quick=action(active()?t('resume'):t('empty'),()=>active()?openSession(active()):start(null),{primary:true});quick.classList.add('training-quick-start');container.append(quick);}
 const create=action('+',()=>newTemplate());create.setAttribute('aria-label',d('createTemplate'));container.append(e('div',{class:'strong-models-heading'},e('h2',{},d('templates')),!readOnly()?create:null));
 const stack=e('div',{class:'strong-folder-stack'});
 for(const folder of folderSections()){
  const entries=folder.kind==='coach'?state.coachTemplates:state.templates.filter(row=>(row.folder||'')===(folder.folderId||'')).sort((a,b)=>(a.order||0)-(b.order||0)).map(value=>({id:value.id,kind:'personal',template:value,revision:value.revision}));
  const hidden=folder.folderId?folder.collapsed:collapsed[folder.id],area=e('section',{class:'training-template-area','data-folder-id':folder.id,'data-guide-templates':folder.kind}),toggle=action('',async()=>{if(folder.folderId){const folders=folderRegistry();folders.find(row=>row.id===folder.folderId).collapsed=!hidden;await settingsChange({folders});}else collapsed[folder.id]=!hidden;render();});toggle.classList.add('training-section-toggle');if(folder.folderId)toggle.append(trainingIcon('folder'));toggle.append(e('span',{},folder.name+' ('+entries.length+')'));toggle.setAttribute('aria-expanded',String(!hidden));toggle.dataset.folderDrag=folder.id;
  const more=action('⋯',event=>folderMenu(folder,event.currentTarget),{icon:true});more.dataset.folderMenu='true';more.setAttribute('aria-label',folder.name+' · '+t('settings'));area.append(e('div',{class:'training-area-heading'},e('h2',{},toggle),more));
  if(!hidden){const grid=e('div',{class:'training-template-grid'});for(const entry of entries)grid.append(templateCard(entry));if(!entries.length){if(folder.kind==='personal'&&!readOnly()){const empty=action(d('createTemplate'),()=>newTemplate(folder.folderId||''));empty.classList.add('strong-empty-folder');grid.append(empty);}else grid.append(p(t('noCoach'),'muted'));}area.append(grid);}
  stack.append(area);
 }
 container.append(stack);if(!readOnly())pointerReorder(stack,{selector:'[data-template-id],[data-folder-drag]',describe:node=>node.dataset.templateId?effectiveTemplate(node.dataset.templateKind==='coach'?state.coachTemplates.find(row=>row.id===node.dataset.templateId):{kind:'personal',template:state.templates.find(row=>row.id===node.dataset.templateId)}).name:node.textContent,onDrop:dropTemplate,onFolderMove:moveFolder});
 stack.addEventListener('training-gesture-error',event=>showError(event.detail));
}
 async function areaMenu(kind){return sheet(t(kind),(body,close)=>{body.append(action(t('past'),()=>{close();pastKind=kind;navigate('past');}));const entries=kind==='coach'?state.coachTemplates:state.templates.map(value=>({id:value.id,kind:'personal',template:value,revision:value.revision}));for(const entry of entries)body.append(action(entry.template.name+' · '+t('pdf'),()=>downloadTemplate(entry)));if(!readOnly())body.append(action(t('settings'),trainingSettings));},language());}
 async function newTemplate(folder=''){
 if(typeof folder!=='string')folder='';const name=await promptText(t('new'),t('name'),t('new'),language());if(!name?.trim())return;
 const value=template({id:id(),name:name.trim(),folder,order:Math.max(0,...state.templates.map(row=>row.order||0))+10}),saved=await mutate('template',value);await openTemplate({id:saved.id,kind:'personal',template:saved,revision:saved.revision});
}
 async function personalCopy(value,origin=null,options={}){
 if(!origin&&value.source?.kind==='coach')origin=value.source;
 const source=value.template||value,name=options.prompt===false?source.name:await promptText(t('copy'),t('name'),source.name,language());if(!name?.trim())return null;
 const saved=template({...copy(source),id:id(),name:name.trim(),folder:options.folder??'',order:Math.max(0,...state.templates.map(row=>row.order||0))+10});if(origin)saved.origin={id:origin.id,versionId:origin.versionId};return mutate('template',saved);
}
 async function templateMenu(entry,anchor){return actionMenu(sheet,anchor,entry.template.name,(body,close,item)=>{
 const option=(icon,label,fn)=>item(icon,action(label,fn));
 if(!readOnly())body.append(option('edit',t('edit'),()=>{close();return openTemplate(entry);}));
 if(!readOnly()&&entry.kind==='coach')body.append(option('copy',t('copy'),async()=>{await personalCopy(effectiveTemplate(entry),entry);close();render();}));
 const pdf=option('download',t('pdf'),()=>{close();return downloadTemplate(entry);});
 if(readOnly()){body.append(pdf);return;}
 if(entry.kind==='coach'){body.append(option('send',t('request'),()=>{close();return requestChanges(entry,effectiveTemplate(entry));}));body.append(pdf);if(state.drafts.some(row=>row.id===entry.id))body.append(option('trash',d('discardDraft'),()=>{close();return discardDraft(entry);}));return;}
 const value=state.templates.find(row=>row.id===entry.id);
 body.append(option('edit',t('rename'),async()=>{const name=await promptText(t('rename'),t('name'),value.name,language());if(name?.trim()){await mutate('template',{...value,name:name.trim()});close();render();}}),option('copy',t('duplicate'),async()=>{await personalCopy(value,null,{folder:value.folder,prompt:false});close();render();}),option('folder',d('moveTemplate'),async()=>{close();const folder=await choose(d('moveTemplate'),folderSections().filter(row=>row.kind==='personal').map(row=>[row.id,row.name]),language());if(folder)await dropTemplate(value.id,'personal',folder);}));
 body.append(pdf);for(const key of ['archive','remove'])body.append(option(key==='archive'?'archive':'trash',key==='archive'?d('archive'):t('remove'),async()=>{const before=copy(value),removed=await mutate('template',value,{deleted:true});close();render();undoNotice(language,async()=>{await mutate('template',{...before,revision:removed.revision});render();});}));
},language());}
 async function preview(entry){
 const value=effectiveTemplate(entry),last=sessions().filter(row=>row.status==='complete'&&row.source?.kind===entry.kind&&row.source.id===entry.id).sort((a,b)=>b.startedAt-a.startedAt)[0];
 return sheet(value.name,(body,close)=>{
  const dialog=body.closest('dialog');dialog.classList.add('strong-template-preview');const head=dialog.querySelector('.planner-dialog-head');
  if(!readOnly())head.append(action(t('edit'),()=>{close();return openTemplate(entry);}));
  body.append(e('div',{class:'strong-preview-last'},trainingIcon('clock'),last?d('lastWorkout',{date:formatTrainingDate(last.date,language())}):d('never')));
  if(value.notes.coach)body.append(noteBlock(t('coachNotes'),value.notes.coach));if(value.notes.client)body.append(p(value.notes.client,'strong-preview-note'));
  const list=e('div',{class:'strong-preview-list'});for(const exercise of value.exercises){const name=exerciseName(exercise,exerciseLanguage()),title=action(exercise.setRows.length+' × '+name,()=>exerciseDetails(exercise)),info=action('?',()=>exerciseDetails(exercise),{icon:true});info.setAttribute('aria-label',name+' · '+t('statistics'));list.append(e('div',{class:'strong-preview-exercise'},e('span',{class:'training-exercise-initial','aria-hidden':'true'},name[0]?.toLocaleUpperCase(exerciseLanguage())),e('div',{class:'strong-preview-exercise-name'},title,e('small',{},exerciseMetadata(exercise).muscleGroups.map(key=>t(key==='back'?'backMuscles':key)).join(' · ')||t(exercise.type))),info));if(exercise.notes?.coach){const note=noteBlock(t('coachNotes'),exercise.notes.coach);note.open=false;list.append(note);}}
  body.append(list);if(!readOnly()){const begin=action(t('start'),()=>{close();return start(entry);},{primary:true});begin.dataset.guide='workout-start';dialog.append(e('footer',{class:'strong-preview-footer'},begin));}
 },language());
}
 async function start(entry){
 if(active()){openSession(active());return;}
 const expected=plannedWorkout();let advance=true;
 if(expected&&(!entry||entry.kind!=='coach'||entry.id!==expected.id)){
  const choice=await choose(d('differentWorkout',{name:expected.template.name}),[['keep',d('keepNext',{name:expected.template.name})],['advance',entry?.kind==='coach'&&expected.mode==='rotation'?d('continueAfter',{name:entry.template.name}):d('replacePlanned',{name:expected.template.name})]],language(),d('differentWorkoutHint'));if(!choice)return;advance=choice==='advance';
 }
 const source=entry?{...entry,template:effectiveTemplate(entry)}:null,value=startWorkout(source,sessions(),Date.now(),settings());if(entry)value.startingTemplate=template(entry.template);const decision=workoutDecision(expected,entry,advance);if(decision)value.programmeDecision=decision;value.cardioEntries=[];
 editing=record('session',value);await touch(editing,{immediate:true});expanded=true;syncOverlay();
}
 function openSession(value){editing=record('session',value);const timer=editing.value.timer;if(timer&&!timer.setId){const exercise=editing.value.exercises.find(row=>row.id===timer.exerciseId);timer.setId=exercise?.setRows.filter(row=>row.completed).at(-1)?.id||exercise?.setRows[0]?.id;}expanded=true;syncOverlay();}
 async function openTemplate(entry){
  if(entry.kind==='personal')editing=record('template',entry.template);
  else{let existing=state.drafts.find(row=>row.id===entry.id);if(existing&&existing.source.templateVersion!==entry.templateVersion){const selected=await choose(t('newVersion'),[['keep',t('keepDraft')],['discard',t('openNew')]],language());if(!selected)return;if(selected==='keep'&&!await personalCopy(existing,{id:existing.source.id,versionId:existing.source.versionId}))return;await mutate('draft',existing,{deleted:true});existing=null;}
   const value=existing||{...copy(entry.template),source:{id:entry.id,versionId:entry.versionId,templateVersion:entry.templateVersion},revision:(state.tombstones||[]).find(row=>row.kind==='draft'&&row.id===entry.id)?.revision||0};editing=record('draft',value);if(!existing){editing.value=copy(value);editing.revision=value.revision||0;editing.deleted=false;}
  }templateEditBackup=copy(editing.value);templateHadDraft=state.drafts.some(row=>row.id===entry.id);templateEditSource=copy(entry);templateDirty=false;screen='template';render();const portal=document.querySelector('#portal');if(portal)portal.scrollTop=0;
 }
 function editorOptions(row,mode){return {value:row.value,mode,language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),history:sessions(),custom:state.exercises,pins:state.pins,changed:()=>{if(mode==='template')templateDirty=true;touch(row);},onExercise:exerciseDetails,onCustom:exercise=>mutate('exercise',{...exercise,revision:state.exercises.find(row=>row.id===exercise.id)?.revision||0}),onPin:async(exerciseId,note)=>{const existing=state.pins.find(row=>row.id===exerciseId);await mutate('pin',{id:exerciseId,note,revision:existing?.revision||0});}};}
 function removeTopNote(row,isTemplate){
 const value=row.value,old=isTemplate?value.notes.client:value.workoutNote;
 const update=text=>{
  if(isTemplate){value.notes.client=text;templateDirty=true;}else value.workoutNote=text;
  touch(row);
  if(editing===row){if(isTemplate)render();else redrawWorkout();}
 };
 update('');
 undoNotice(language,()=>update(old));
}
 function editTemplate(){
 const row=editing;if(!row){navigate('main');return;}
 const menu=action('⋯',event=>actionMenu(sheet,event.currentTarget,row.value.name,(body,close,item)=>{
 const option=(icon,label,fn)=>item(icon,action(label,fn));
  body.append(option('edit',t('rename'),async()=>{const name=await promptText(t('rename'),t('name'),row.value.name,language());if(name?.trim()){row.value.name=name.trim();templateDirty=true;touch(row);close();render();}}),option(row.value.notes.client?'trash':'note',row.value.notes.client?d('deleteNote'):d('addNote'),async()=>{if(row.value.notes.client){close();return removeTopNote(row,true);}else{const text=await promptText(t('yourNotes'),t('yourNotes'),'',language(),true);if(text===null)return;row.value.notes.client=text;}templateDirty=true;touch(row);close();render();}));
 },language()),{icon:true});menu.setAttribute('aria-label',row.value.name+' · '+t('edit'));
 const content=e('div',{class:'strong-template-editor'},e('div',{class:'strong-template-title'},e('h2',{},row.value.name),menu));
 if(row.value.notes.coach)content.append(noteBlock(t('coachNotes'),row.value.notes.coach));
 if(row.value.notes.client){const note=action(row.value.notes.client,async()=>{const text=await promptText(t('yourNotes'),t('yourNotes'),row.value.notes.client,language(),true);if(text!==null){row.value.notes.client=text;templateDirty=true;touch(row);render();}});note.classList.add('strong-template-note');content.append(note);swipeDelete(note,{language:language(),remove:()=>removeTopNote(row,true)});}
 content.append(workoutEditor(editorOptions(row,'template')));container.append(content);
}
 function session(host){
 const row=editing;if(!row){collapseWorkout();return;}const value=row.value,header=e('div',{class:'training-session-header'}),elapsed=e('span',{class:'training-elapsed'}),controls=e('div',{class:'training-row training-session-controls'}),editingPast=value.status==='complete';
 const menu=action('⋯',event=>actionMenu(sheet,event.currentTarget,value.name,(body,close,item)=>{
 const option=(icon,label,fn)=>item(icon,action(label,fn));
  body.append(option('edit',t('rename'),async()=>{const name=await promptText(t('rename'),t('name'),value.name,language());if(name?.trim()){value.name=name.trim();touch(row);close();redrawWorkout();}}),option(value.workoutNote?'trash':'note',value.workoutNote?d('deleteNote'):d('addNote'),async()=>{if(value.workoutNote){close();return removeTopNote(row,false);}else{const text=await promptText(t('workoutNote'),t('workoutNote'),'',language(),true);if(text===null)return;value.workoutNote=text;}touch(row);close();redrawWorkout();}),option('clock',t('duration'),async()=>{const minutes=await promptText(t('duration'),t('duration'),String(Math.round((Date.now()-value.startedAt)/60000)),language());if(minutes===null)return;const seconds=Number(minutes)*60;if(!Number.isFinite(seconds)||seconds<0||seconds>31536000)return;if(editingPast)value.durationSeconds=seconds;else value.startedAt=Date.now()-seconds*1000;touch(row);close();redrawWorkout();}));
 },language()),{icon:true});menu.setAttribute('aria-label',value.name+' · '+t('edit'));
 controls.append(e('span',{class:'strong-session-balance'}),elapsed,action(editingPast?t('save'):t('finish'),()=>editingPast?saveCorrection(row):finish(row),{primary:true}));
 header.append(controls,e('div',{class:'training-workout-title'},e('h1',{},value.name),menu),e('div',{class:'training-session-date'},trainingIcon('calendar'),formatTrainingDate(value.date,language(),{day:'2-digit',month:'2-digit',year:'numeric'})));host.append(header);
 if(editingPast)host.append(dateField(value,()=>touch(row)),field(t('duration'),Math.round(value.durationSeconds/60),minutes=>{value.durationSeconds=Number(minutes)*60;touch(row);},{type:'number',min:0,max:525600,step:'any'}),singleWorkoutNote(value,{language:language(),onChange:text=>{value.workoutNote=text;touch(row);}}));
 if(!editingPast&&value.workoutNote){const note=action(value.workoutNote,async()=>{const text=await promptText(t('workoutNote'),t('workoutNote'),value.workoutNote,language(),true);if(text!==null){value.workoutNote=text;touch(row);redrawWorkout();}});note.classList.add('strong-template-note');host.append(note);swipeDelete(note,{language:language(),remove:()=>removeTopNote(row,false)});}
 const editor=workoutEditor(editorOptions(row,'session')),add=editor.querySelector('.training-add-exercise');add?.remove();host.append(editor,linkedCardio(row));if(add)host.append(add);
 if(!editingPast){const discard=action(t('discard'),async()=>{if(!await confirmAction(t('discard'),t('confirmDiscard'),language()))return;await mutate('session',{...value,revision:row.revision},{deleted:true});expanded=false;editing=null;render();});discard.classList.add('strong-discard-workout');host.append(discard);}
}
 function guidance(value){const bpm=value.bpmMin&&value.bpmMax?value.bpmMin+'–'+value.bpmMax+' bpm':value.bpmMin?'≥ '+value.bpmMin+' bpm':value.bpmMax?'≤ '+value.bpmMax+' bpm':'';return [bpm,value.intensity,value.activity].filter(Boolean).join(' · ');}
 function cardioSection(){
 const area=e('section',{class:'training-cardio strong-cardio-section'}),title=action(t('cardio'),cardioHistory);title.classList.add('strong-cardio-title');const add=action('+ '+d('addShort'),()=>recordCardio(plannedCardio()));add.setAttribute('aria-label',t('logCardio'));area.append(e('div',{class:'training-row'},e('h2',{},title),add));
 const next=plannedCardio();if(next){const card=action('',()=>previewCardio(next));card.classList.add('strong-cardio-plan-card');card.append(e('span',{class:'strong-cardio-icon'},trainingIcon('run')),e('span',{class:'strong-cardio-plan-main'},e('small',{},datedCaption(next)||d('nextWorkout')),e('strong',{},next.activity||t('cardio')),e('span',{},next.minutes?next.minutes+' min'+(bpmText(next)?' · '+bpmText(next):''):d('weeklyRemaining',{minutes:rounded(next.remaining)}))),trainingIcon('next'));area.append(card);}else{const last=cardioEntries(state).sort((a,b)=>b.recordedAt-a.recordedAt)[0];const line=action(last?d('lastCardio',{activity:last.activity||t('cardio'),minutes:last.minutes,date:formatTrainingDate(last.date,language())}):d('noCardio'),cardioHistory);line.classList.add('strong-last-cardio');area.append(line);}return area;
}
 async function recordCardio(prescription=null,workout=null,recordDate=null,existing=null){
 if(prescription&&!prescription.mode)prescription={...prescription,mode:workout?.programmeDecision?.mode||programmeMode(homeSchedule(scheduleStatus?.schedule||bootstrap.profile.preferences.homeSchedule)),templateId:workout?.source?.kind==='coach'?workout.source.id:'',date:workout?.date||recordDate||localDay()};
 const entryId=existing?.id||id();
 let minutes=existing?.minutes??prescription?.minutes??'',activity=existing?.activity??prescription?.activity??'',averageBpm=existing?.averageBpm??'',date=workout?.date||recordDate||existing?.date||localDay(),distance=existing?.distanceM==null?'':existing.distanceM/1000,note=existing?.note||'',effort=existing?.effort??5;
 return sheet(t('logCardio'),(body,close)=>{
  body.closest('dialog').classList.add('strong-cardio-form');if(prescription)body.append(e('div',{class:'strong-cardio-prescription'},e('strong',{},d('onProgramme')),e('span',{},[prescription.activity,prescription.minutes?prescription.minutes+' min':'',bpmText(prescription)].filter(Boolean).join(' · '))));
  body.append(field(t('activity'),activity,value=>activity=value),workout?p((workout.name||t('workout'))+' · '+formatTrainingDate(date,language()),'strong-date'):field(d('dateOnly'),date,value=>date=value,{type:'date',required:true}),e('div',{class:'strong-form-grid'},field(t('minutesLabel'),minutes,value=>minutes=value,{type:'number',min:.1,max:1440,step:'any',required:true}),field(d('bpmAverage'),averageBpm,value=>averageBpm=value,{type:'number',min:20,max:250,step:1})),field(d('distanceKm'),distance,value=>distance=value,{type:'number',min:0,max:10000,step:'any'}));
  const output=e('output',{},String(effort)),range=e('input',{type:'range',min:1,max:10,value:effort,'aria-label':d('perceivedEffort')});range.oninput=()=>{effort=Number(range.value);output.textContent=String(effort);};body.append(e('label',{class:'strong-effort'},e('span',{},d('perceivedEffort')+' · ',output,'/10'),range),field(d('note'),note,value=>note=value,{multiline:true}));
  body.append(action(workout?d('addToWorkout'):t('saveCardio'),async()=>{
   validateFields(body);const entry={id:entryId,...normaliseHomeEntry('cardio',{date,recordedAt:existing?.recordedAt||(date===localDay()?Date.now():new Date(date+'T12:00').getTime()),minutes:Number(minutes),activity,averageBpm:averageBpm===''?null:Number(averageBpm),distanceM:distance===''?null:Number(distance)*1000,note,effort:Number(effort),...(prescription?{prescription:{...prescription,date:prescription.date||date}}:{})})};
   if(workout){const row=record('session',workout);workout.cardioEntries||=[];const at=workout.cardioEntries.findIndex(value=>value.id===entry.id);if(at>=0)workout.cardioEntries[at]=entry;else workout.cardioEntries.push(entry);row.value=workout;await touch(row,{immediate:true});close();redrawWorkout();}
   else{await mutate('cardio',entry);close();render();}await onChanged();
  },{primary:true}));
 },language());
}
 function cardioHistory(){return cardioHistoryView({rows:cardioEntries(state),language:language(),onRemove:readOnly()?null:async entry=>{
 if(!await confirmAction(t('remove'),entry.minutes+' min · '+entry.date,language()))return false;
 if(entry.embedded){const value=state.sessions.find(row=>row.id===entry.sessionId);if(!value)return false;await mutate('session',{...value,cardioEntries:value.cardioEntries.filter(row=>row.id!==entry.id)});}else await mutate('cardio',entry,{deleted:true});if(container?.isConnected)render();await onChanged();return true;
}});}
 function dateField(value,changed){if(value.historicalDate)return p(t('date')+': '+value.historicalDate,'training-session-date');const local=new Date(value.startedAt-new Date(value.startedAt).getTimezoneOffset()*60000).toISOString().slice(0,16);return field(t('date'),local,text=>{const parsed=Date.parse(text);if(!Number.isFinite(parsed))return;value.startedAt=parsed;value.date=sessionDate(value);changed();},{type:'datetime-local',required:true});}
 async function saveCorrection(row){validateFields(drawer||container);normaliseSession(row.value);await touch(row,{immediate:true});editing=null;navigate('history');}
 async function logPast(){const value=startWorkout(null,[],Date.now(),settings());value.name=t('logPast');value.status='complete';value.completedAt=Date.now();value.durationSeconds=0;openSession(value);}
 async function finish(row){
 if(row.finishing)return;row.finishing=true;try{
 validateFields(drawer||container);await flush();const value=copy(row.value),sets=value.exercises.flatMap(exercise=>exercise.setRows);let all=false;
 if(sets.some(set=>!set.completed)){const choice=await choose(t('finish'),[['all',d('finishAll')],['checked',d('finishChecked')]],language(),d('finishUnconfirmed'));if(!choice)return;all=choice==='all';}
 for(const exercise of value.exercises)if(all)for(const set of exercise.setRows)if(validCompleted(exercise,{...set,completed:true}))set.completed=true;
 value.exercises=value.exercises.map(exercise=>({...exercise,setRows:exercise.setRows.filter(set=>validCompleted(exercise,set))})).filter(exercise=>exercise.setRows.length);
 if(!value.exercises.length&&!value.cardioEntries?.length)throw new Error(d('finishEmpty'));
 value.status='complete';value.completedAt=Date.now();value.durationSeconds=Math.max(0,Math.round((value.completedAt-value.startedAt)/1000));value.timer=null;normaliseSession(value);row.value=value;await touch(row,{immediate:true});expanded=false;editing=null;navigate('main');await onChanged();
 return workoutCelebration(row.value,{language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),count:sessions().filter(value=>value.status==='complete').length,history:sessions(),onOpen:()=>openHistory(row.value),onNote:text=>{row.value.workoutNote=text;touch(row);},onDuration:()=>editRecordedDuration(row.value)});
 }finally{row.finishing=false;}
}
 async function requestChanges(source,proposal){
  const draft=state.drafts.find(row=>row.id===source.id);if(draft&&JSON.stringify(template(draft))!==JSON.stringify(template(proposal))){const choice=await choose(t('chooseProposal'),[['session',t('useSession')],['draft',t('useDraft')]],language());if(!choice)return;if(choice==='draft'){proposal=draft;source=draft.source;}}
  const note=await promptText(_mgText('Send proposal to coach',language()),t('noteRequest'),'',language(),true,_mgText('Send proposal to coach',language()));if(note===null)return;const existing=state.requests.find(row=>row.id==='request:'+source.id);await mutate('request',{id:'request:'+source.id,revision:existing?.revision||0,source,proposal:reusable(proposal),note,status:'pending',submittedAt:Date.now()});render();
 }
 function past(){if(pastKind==='personal'){const archived=state.archivedTemplates||[];if(!archived.length)container.append(p(t('noPast'),'muted'));for(const entry of archived)container.append(e('section',{class:'training-template-card'},e('h2',{},entry.name),action(t('history'),()=>sheet(entry.name,body=>body.append(workoutEditor({value:entry,mode:'reference',language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit()})),language())),!readOnly()?action(t('copy'),async()=>{await personalCopy(entry);render();}):null));return;}if(!state.pastTemplates.length)container.append(p(t('noPast'),'muted'));for(const entry of state.pastTemplates){const card=e('section',{class:'training-template-card'},e('h2',{},entry.template.name),p(entry.programme+' · v'+entry.sequence+' · '+new Date(entry.publishedAt).toLocaleDateString(language()),'muted'),action(t('history'),()=>sheet(entry.template.name,body=>body.append(workoutEditor({value:entry.template,mode:'reference',language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),onExercise:exerciseDetails})),language())),action(t('pdf'),()=>downloadTemplate(entry)));if(!readOnly())card.append(action(t('copy'),async()=>{await personalCopy(entry.template,entry);render();}));container.append(card);}
  for(const draft of state.drafts.filter(row=>!state.coachTemplates.some(entry=>entry.id===row.id)))container.append(e('section',{class:'training-template-card'},p(draft.name+' · '+t('draft')),action(t('copy'),()=>personalCopy(draft,draft.source)),action(t('restore'),async()=>{if(await confirmAction(t('restore'),t('restoreConfirm'),language())){await mutate('draft',draft,{deleted:true});render();}})));
 }
 async function openHistory(value){return workoutDetails(value,{language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:weightUnit(),settings:settings(),history:sessions(),cardioRows:cardioEntries(state).filter(row=>row.sessionId===value.id),onNote:readOnly()||value.legacy?null:text=>{const row=record('session',value);row.value.workoutNote=text;touch(row);},onDuration:readOnly()||value.legacy?null:()=>editRecordedDuration(value),onEdit:readOnly()?null:async value=>{document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());if(value.legacy){const adopted={...copy(value),id:id(),revision:0};delete adopted.legacy;openSession(adopted);}else openSession(value);},onDelete:readOnly()?null:async value=>{if(!await confirmAction(t('remove'),t('removeConfirm'),language()))return;if(value.legacy){const adopted={...copy(value),id:id(),revision:0};delete adopted.legacy;await mutate('session',adopted,{deleted:true});}else await mutate('session',value,{deleted:true});document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());await refresh();},onCopy:readOnly()?null:value=>personalCopy(value),onRequest:!readOnly()&&value.source?.kind==='coach'&&structure(value)!==structure(value.startingTemplate||value)?value=>requestChanges(value.source,reusable(value)):null});}
 async function exerciseDetails(exercise){
  const custom=state.exercises.find(row=>row.id===(exercise.exerciseId||exercise.id));
  const result=await sheet(exerciseName(exercise,exerciseLanguage()),(body,close)=>{
   const dialog=body.closest('dialog');dialog.classList.add('strong-exercise-details');
   if(custom&&!readOnly())dialog.querySelector('.planner-dialog-head').append(action(t('edit'),()=>close('edit')));
   body.append(statisticsView({sessions:sessions(),language:language(),exerciseLanguage:exerciseLanguage(),weightUnit:exercise.displayWeightUnit||weightUnit(),settings:settings(),exerciseId:exercise.exerciseId||exercise.id,exercise}));
  },language());
  if(result==='edit'){
   const updated=await editCustomExercise(custom,{language:language(),exerciseLanguage:exerciseLanguage(),custom:state.exercises,onCustom:value=>mutate('exercise',{...value,revision:state.exercises.find(row=>row.id===value.id)?.revision||0})});
   return exerciseDetails(updated||exercise);
  }
  return result;
 }
 async function downloadTemplate(entry){const input={id:entry.id,source:entry.kind==='personal'?'personal':'coach',...(entry.kind==='personal'?{revision:entry.revision}:{templateVersion:entry.templateVersion})};let result;if(pwa())result=await pwa().file('training-pdf',input);else{const response=await fetch('/api/onboarding/client/training-pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),cache:'no-store'});if(!response.ok)throw new Error(_mgText("The template could not be downloaded. Try again when online."));result={blob:await response.blob(),name:entry.template.name+'.pdf'};}downloadBlob(result.blob,result.name);}
 async function exportHistory(){await flush();downloadBlob(new Blob([csv(state.sessions,state.legacy)],{type:'text/csv;charset=utf-8'}),'training-history.csv');}
 function trainingSettings(){return sheet(t('settings'),(body,close)=>{const value=copy(settings());body.append(field(t('defaultRest'),value.defaultRestSeconds,text=>value.defaultRestSeconds=Number(text),{type:'number',min:0,step:1}),selectField(t('time'),value.timeUnit||'s',[['s','s'],['min','min']],text=>value.timeUnit=text),selectField(t('distanceUnit'),value.distanceUnit||'km',[['km','km'],['mi','mi'],['m','m'],['yd','yd']],text=>value.distanceUnit=text),action(t('save'),async()=>{validateFields(body);await mutate('settings',{...value,id:'settings'});close();},{primary:true}));},language());}
 async function refresh(){await flush();state=await api('training-state');render();}
 async function retrospective(entry,date){
  if(readOnly())return;await flush();
  if(active()){openSession(active());return;}
  const completed=state.sessions.find(row=>!row.deleted&&row.status==='complete'&&row.date===date&&row.source?.kind==='coach'&&row.source.id===entry.id);if(completed){await openHistory(completed);return;}
  const value=startWorkout(entry,sessions(),Date.now(),settings());value.historicalDate=date;value.date=date;
  editing=record('session',value);await touch(editing,{immediate:true});expanded=true;syncOverlay();
 }
 async function loadProgramme(){
 if(readOnly()){scheduleStatus=null;return;}
 try{const result=await api('schedule-state',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'});scheduleStatus=result&&Array.isArray(result.workouts)?result:null;programmeLoadError=false;}catch{programmeLoadError=true;}
}
function d(key,values){return designText(key,language(),values);}
function plannedWorkout(){const preferences=bootstrap.profile.preferences,schedule=homeSchedule(scheduleStatus?.schedule||preferences.homeSchedule);return programmeLoadError&&programmeMode(schedule)==='calendar'&&!scheduleStatus?null:nextWorkout(state,preferences,scheduleStatus);}
function plannedCardio(){return nextCardio(state,bootstrap.profile.preferences,scheduleStatus);}
function datedCaption(prescription){if(!prescription?.date)return '';return prescription.date===localDay()?d('today'):d('nextWorkout')+' · '+formatTrainingDate(prescription.date,language());}
function settingsChange(patch){return mutate('settings',{...settings(),...patch,id:'settings',revision:settings().revision||0});}
function folderRegistry(){
 const rows=(settings().folders||[]).map(copy);for(const value of state.templates){if(value.folder&&!rows.some(row=>row.id===value.folder))rows.push({id:value.folder,name:value.folder,collapsed:false});}return rows;
}
function folderSections(){
 const folders=folderRegistry(),rows=[{id:'coach',kind:'coach',name:t('coach')},{id:'personal',kind:'personal',name:t('personal')},...folders.map(row=>({...row,folderId:row.id,id:'folder:'+row.id,kind:'personal'}))],order=settings().folderOrder||['coach','personal'];
 return rows.sort((a,b)=>{const ia=order.indexOf(a.id),ib=order.indexOf(b.id);return (ia<0?10000:ia)-(ib<0?10000:ib);});
}
async function newFolder(){
 const name=await promptText(d('newFolder'),d('folderName'),'',language());if(!name?.trim())return;
 const folders=folderRegistry();if(folders.length>=100)throw new Error(d('foldersLimit'));if(folders.some(row=>row.name.toLocaleLowerCase()===name.trim().toLocaleLowerCase()))throw new Error(d('duplicateFolder'));
 const folder={id:id(),name:name.trim(),collapsed:false};await settingsChange({folders:[...folders,folder],folderOrder:[...folderSections().map(row=>row.id),'folder:'+folder.id]});render();
}
async function moveFolder(from,to){const order=folderSections().map(row=>row.id),a=order.indexOf(from),b=order.indexOf(to);if(a<0||b<0||a===b)return;order.splice(b,0,order.splice(a,1)[0]);await settingsChange({folderOrder:order});render();}
async function dropTemplate(templateId,kind,zone){
 if(zone==='coach'){if(kind==='personal'){const value=state.templates.find(row=>row.id===templateId);if(value)await requestChangesFromPersonal(value);}return;}
 const folder=zone==='personal'?'':zone.slice(7);
 if(kind==='coach'){const source=state.coachTemplates.find(row=>row.id===templateId);if(source)await personalCopy(effectiveTemplate(source),source,{folder,prompt:false});}
 else{const value=state.templates.find(row=>row.id===templateId);if(value&&value.folder!==folder)await mutate('template',{...value,folder});}
 render();
}
async function requestChangesFromPersonal(value){
 const choices=state.coachTemplates.map(row=>[row.id,row.template.name]),key=await choose(t('request'),choices,language());if(!key)return;const source=state.coachTemplates.find(row=>row.id===key);await requestChanges(source,value);
}
function effectiveTemplate(entry){return entry.kind==='coach'?state.drafts.find(row=>row.id===entry.id&&row.source.templateVersion===entry.templateVersion)||entry.template:entry.template;}
function folderMenu(folder,anchor){return actionMenu(sheet,anchor,folder.name,(body,close,item)=>{
 const option=(icon,label,fn)=>item(icon,action(label,fn));
 const hidden=folder.folderId?folder.collapsed:collapsed[folder.id];body.append(option(hidden?'down':'up',hidden?d('expand'):d('collapse'),async()=>{close();if(folder.folderId){const folders=folderRegistry();folders.find(row=>row.id===folder.folderId).collapsed=!hidden;await settingsChange({folders});}else collapsed[folder.id]=!hidden;render();}));
 if(readOnly())return;
 if(folder.kind==='personal')body.append(option('plus',d('createTemplate'),()=>{close();return newTemplate(folder.folderId||'');}));
 if(folder.folderId){body.append(option('edit',t('rename'),async()=>{const name=await promptText(t('rename'),d('folderName'),folder.name,language());if(name?.trim()){const folders=folderRegistry();folders.find(row=>row.id===folder.folderId).name=name.trim();await settingsChange({folders});close();render();}}),option('trash',d('deleteFolder'),async()=>{if(!await confirmAction(d('deleteFolder'),d('deleteFolderHint'),language()))return;for(const value of state.templates.filter(row=>row.folder===folder.folderId))await mutate('template',{...value,folder:''});await settingsChange({folders:folderRegistry().filter(row=>row.id!==folder.folderId),folderOrder:folderSections().filter(row=>row.id!==folder.id).map(row=>row.id)});close();render();}));}
 for(const [delta,key]of [[-1,'up'],[1,'down']]){const rows=folderSections(),at=rows.findIndex(row=>row.id===folder.id),button=option(key==='up'?'up':'down',t(key),async()=>{close();if(rows[at+delta])await moveFolder(folder.id,rows[at+delta].id);});button.disabled=!rows[at+delta];body.append(button);}
 body.append(option('archive',t('past'),()=>{close();pastKind=folder.kind;navigate('past');}));
},language());}
async function discardDraft(entry){
 const draft=state.drafts.find(row=>row.id===entry.id);if(!draft)return;
 if(!await confirmAction(d('discardDraft'),t('restoreConfirm'),language()))return;
 await mutate('draft',draft,{deleted:true});render();
}
async function closeTemplateEditor(){
 const row=editing;if(!row){navigate('main');return;}
 if(templateDirty&&!await confirmAction(d('discardEdits'),'',language()))return;
 if(templateDirty&&templateEditBackup){await flush();if(row.kind==='draft'&&!templateHadDraft)await mutate('draft',{...row.value,revision:row.revision},{deleted:true});else{row.value=copy(templateEditBackup);await touch(row,{immediate:true});}}
 const source=templateEditSource;editing=null;templateDirty=false;screen='main';render();if(source)await preview(source);
}
async function saveTemplateEditor(){
 const row=editing;if(!row)return;validateFields(container);await flush();
 if(row.kind==='draft'){
  const choice=await choose(t('save'),[['personal',t('copy')],['request',t('request')],['restore',t('restore')]],language());if(!choice)return;
  if(choice==='personal'){const saved=await personalCopy(row.value,row.value.source);if(!saved)return;templateDirty=false;navigate('main');await preview({id:saved.id,kind:'personal',template:saved,revision:saved.revision});return;}
  if(choice==='request')await requestChanges(row.value.source,row.value);
  if(choice==='restore'){if(!await confirmAction(t('restore'),t('restoreConfirm'),language()))return;await mutate('draft',{...row.value,revision:row.revision},{deleted:true});}
 }
 templateDirty=false;const source=templateEditSource;navigate('main');if(source)await preview(source.kind==='personal'?{...source,template:state.templates.find(value=>value.id===source.id)}:source);
}
function redrawWorkout(){const scroll=drawer?.querySelector('.training-sheet-scroll')?.scrollTop||0;syncOverlay();const next=drawer?.querySelector('.training-sheet-scroll');if(next)next.scrollTop=scroll;}
function linkedCardio(row){
 const section=e('section',{class:'strong-linked-cardio'}),value=row.value;value.cardioEntries||=[];
 for(const entry of value.cardioEntries){const card=action('',()=>recordCardio(entry.prescription||value.cardio,value,null,entry));card.classList.add('strong-linked-cardio-card');card.append(e('span',{class:'training-row'},e('strong',{},entry.activity||t('cardio')),trainingIcon('edit')),e('span',{class:'strong-linked-metrics'},e('span',{},e('strong',{},String(entry.minutes)),e('small',{},t('minutes'))),e('span',{},e('strong',{},entry.averageBpm==null?'—':String(entry.averageBpm)),e('small',{},d('bpmAverage')))),...(entry.prescription&&bpmText(entry.prescription)?[e('small',{},d('bpmTarget')+' · '+bpmText(entry.prescription))]:[]));section.append(card);swipeDelete(card,{language:language(),remove:()=>{const at=value.cardioEntries.indexOf(entry);value.cardioEntries.splice(at,1);touch(row);redrawWorkout();undoNotice(language,()=>{value.cardioEntries.splice(at,0,entry);touch(row);redrawWorkout();});}});}
 const add=action('+ '+d('addCardio'),()=>recordCardio(value.cardio||plannedCardio(),value));add.classList.add('strong-add-linked-cardio');section.append(add);return section;
}
function previewCardio(prescription){return sheet(t('cardio'),(body,close)=>{
 const last=cardioEntries(state).sort((a,b)=>b.recordedAt-a.recordedAt)[0];
 body.closest('dialog').classList.add('strong-cardio-preview');body.append(p(datedCaption(prescription)||d('nextWorkout'),'strong-plan-caption'),e('h2',{},prescription.activity||t('cardio')),e('div',{class:'strong-cardio-targets'},e('div',{},e('strong',{},prescription.minutes?String(prescription.minutes):String(rounded(prescription.remaining))),e('small',{},prescription.minutes?t('minutes'):t('thisWeek'))),e('div',{},e('strong',{},bpmText(prescription).replace(/ BPM$/,'')||'—'),e('small',{},d('targetBpm')))));
 if(last)body.append(p(d('lastCardio',{activity:last.activity||t('cardio'),minutes:last.minutes,date:formatTrainingDate(last.date,language())}),'strong-date'));
 body.append(action(t('cardioHistory'),()=>{close();return cardioHistory();}),action(d('beginWorkout'),()=>{close();return recordCardio(prescription);},{primary:true}));
},language());}
async function editRecordedDuration(value){
 const minutes=await promptText(t('duration'),t('duration'),String(rounded(value.durationSeconds/60)),language());if(minutes===null)return;const number=Number(minutes);if(!Number.isFinite(number)||number<0||number>525600)throw new Error(t('newValue'));const row=record('session',value);row.value.durationSeconds=number*60;await touch(row,{immediate:true});for(const node of document.querySelectorAll('.strong-summary-stats button'))node.lastChild?.nodeType===3&&(node.lastChild.textContent=shortDuration(number*60));
}
return {mount,attach,flush,pending,canUpdate:()=>!pending()&&!templateDirty&&screen!=='template'&&!state?.sessions?.some(row=>row.status==='active'),refresh,retrospective,openHistoryId:async id=>{const value=sessions().find(row=>row.id===id);if(value)await openHistory(value);else navigate('history');},openCardio:date=>recordCardio(null,null,date),async previewTemplate(id){const entry=typeof id==='object'?id:state?.coachTemplates.find(row=>row.id===id);if(entry)return preview(entry);},dispose(){disposed=true;clearInterval(clock);clearInterval(overlayClock);if(drawer){const old=drawer;drawer=null;old.close();old.remove();}minibar?.remove();globalRoot?.classList.remove('has-training-minimized');expanded=false;for(const row of records.values())clearTimeout(row.timer);records.clear();state=null;container=null;editing=null;screen='main';}};
}
