import {adminText as t,adminFormat as format} from '../admin/text.js';
import {adminUnits} from '../admin/ux-state.js';
import {getLanguage} from '../i18n/core.js';
import {e,p,downloadBlob,field} from '../planner/ui.js';
import {action,sheet,confirmAction,workoutEditor,programmeEditor} from './editor.js';
import {historyView,statisticsView,workoutDetails,totals,metricValue} from './review.js';
import {id,copy,legacySessions,csv} from './model.js';
import {templateDifferences} from './changes.js';

export async function trainingReview({api,root,language=getLanguage(),initialTab='history',requestId=null,weightUnit=adminUnits().weightUnit}={}){
 const state=await api('training-state'),sessions=[...state.sessions,...legacySessions(state.legacy)],tabs=e('div',{class:'training-row'}),body=e('div');root.classList.add('training-surface');root.append(tabs,body);
 const settings={...state.settings,distanceUnit:adminUnits().distanceUnit};
 const render=tab=>{
  body.replaceChildren();
  if(tab==='statistics'){body.append(statisticsView({sessions,language,weightUnit,settings}));return;}
  if(tab==='requests'){
   const requests=state.requests.filter(row=>row.status==='pending');
   if(!requests.length)body.append(p(t('No training change requests are waiting for review.'),'muted'));
   for(const request of requests)body.append(e('section',{class:'training-template-card'},e('h3',{},request.proposal.name),p(new Date(request.submittedAt).toLocaleString()),p(request.note),action(t('Review original and proposed template'),()=>review(request))));return;
  }
  body.append(p(t('Workout logs are read-only for the coach.'),'muted'),historyView({sessions,language,weightUnit,onOpen:session=>workoutDetails(session,{language,weightUnit,settings,history:sessions,coach:true,sourceVersions:[...(state.coachTemplates||[]),...(state.pastTemplates||[])]}),onExport:()=>downloadBlob(new Blob([csv(state.sessions,state.legacy)],{type:'text/csv;charset=utf-8'}),'training-history.csv')}));
 };
 async function review(request){return sheet(t('Training change request'),(area,close)=>{
  const active=state.coachTemplates.find(row=>row.id===request.source.id),stale=!active||active.templateVersion!==request.source.templateVersion,plan={kind:'training',title:'',instructions:'',routines:[copy(request.proposal)]};let reply='';
  const summary=e('section',{class:'training-change-summary'},e('h3',{},request.proposal.name));
  for(const change of templateDifferences(request.original,request.proposal)){
   const label=({weightKg:'Weight',assistanceKg:'Assistance',reps:'Reps',seconds:'Time',distanceM:'Distance',type:'Set type',name:'Name'})[change.key];
   if(label){const converted=['weightKg','assistanceKg','distanceM'].includes(change.key),unit=['weightKg','assistanceKg'].includes(change.key)?weightUnit:change.key==='distanceM'?settings.distanceUnit:'';
    const value=v=>converted&&typeof v==='number'?metricValue(change.key,v,weightUnit,settings.distanceUnit):v;
    summary.append(p([change.exercise,change.set?format('Set {value1}',{value1:change.set}):'',t(label)].filter(Boolean).join(' · ')+': '+value(change.before)+' → '+value(change.after)+(unit?' '+unit:'')));
   }else summary.append(p((change.exercise?change.exercise+' · ':'')+t(({added:'Added',removed:'Removed','removed-sets':'Sets removed',notes:'Notes changed',settings:'Other template settings changed'})[change.kind]||'Changed')));
  }
  area.append(summary,p(request.note));
  if(stale)area.append(p(t('This request uses an older template version. Compare the latest coach template before publishing.'),'notice'));
  const refresh=async()=>{close(true);root.replaceChildren();await trainingReview({api,root,language,weightUnit,initialTab:'requests'});};
  area.append(e('div',{class:'training-row'},action(t('Publish revised template'),async()=>{
   if(!await confirmAction(t('Publish revised template'),t('Publish this individual template and archive its previous version? The other templates remain unchanged.'),language))return;
   if(plan.routines.length!==1)throw new Error(t('Review one individual template in this request.'));
   await api('training-resolve',{id:request.id,decision:'publish',proposal:plan.routines[0],confirmRebase:stale,requestId:id()});await refresh();
  },{primary:true}),action(t('Decline'),async()=>{await api('training-resolve',{id:request.id,decision:'decline',reply});await refresh();})));
  area.append(e('details',{},e('summary',{},t('Explanation if declined (visible to client)')),field(t('Explanation'),reply,value=>reply=value,{multiline:true,maxlength:8000})));
  area.append(e('details',{},e('summary',{},t('Original issued template')),workoutEditor({value:request.original,mode:'reference',language,weightUnit,actor:'coach'})));
  if(stale&&active)area.append(e('details',{},e('summary',{},t('Latest issued template')),workoutEditor({value:active.template,mode:'reference',language,weightUnit,actor:'coach'})));
  area.append(e('details',{},e('summary',{},t('Inspect or adjust proposed template')),programmeEditor({plan,language,weightUnit,api,changed:()=>{}})));
 },language);}
 for(const [key,label]of [['history',t('Workout history')],['statistics',t('Statistics')],['requests',t('Template requests (')+state.requests.filter(row=>row.status==='pending').length+')']])tabs.append(action(label,()=>render(key)));
 render(initialTab);const selected=state.requests.find(row=>row.id===requestId&&row.status==='pending');if(selected)await review(selected);
}
export function checkinTraining(period){
 const root=e('section',{class:'training-surface planner-home-card'},e('h3',{},t('Logged training'))),weightUnit=adminUnits().weightUnit;
 if(!period?.sessions?.length){root.append(p(t('No workouts were logged in this check-in period. Missing logs do not mean zero performance.'),'muted'));return root;}
 root.append(totals(period.sessions,{weightUnit,language:getLanguage()}));for(const session of period.sessions)root.append(action(session.date+' · '+session.name,()=>workoutDetails(session,{weightUnit,language:getLanguage()})));return root;
}
