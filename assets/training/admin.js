import {adminText as _mgText, adminFormat as _mgFormat} from '../admin/text.js';
import {e,p,downloadBlob,field} from '../planner/ui.js';
import {action,sheet,confirmAction,workoutEditor,programmeEditor} from './editor.js';
import {historyView,statisticsView,workoutDetails,totals} from './review.js';
import {id,copy,legacySessions,template,csv} from './model.js';
export async function trainingReview({api,root,language='en',initialTab='history'}={}){
 const state=await api('training-state'),sessions=[...state.sessions,...legacySessions(state.legacy)],tabs=e('div',{class:'training-row'}),body=e('div');root.classList.add('training-surface');root.append(tabs,body);
 const render=tab=>{body.replaceChildren();if(tab==='statistics'){body.append(statisticsView({sessions,language,settings:state.settings}));return;}
  if(tab==='requests'){const requests=state.requests.filter(row=>row.status==='pending');if(!requests.length)body.append(p(_mgText("No training change requests are waiting for review."),'muted'));for(const request of requests)body.append(e('section',{class:'training-template-card'},e('h3',{},request.proposal.name),p(new Date(request.submittedAt).toLocaleString()),p(request.note),action(_mgText("Review original and proposed template"),()=>review(request))));return;}
  body.append(p(_mgText("Workout logs are read-only for the coach."),'muted'),historyView({sessions,language,onOpen:session=>workoutDetails(session,{language,settings:state.settings,history:sessions}),onExport:()=>downloadBlob(new Blob([csv(state.sessions,state.legacy)],{type:'text/csv;charset=utf-8'}),'training-history.csv')}));
 };
 async function review(request){return sheet(_mgText("Training change request"),(area,close)=>{
  const active=state.coachTemplates.find(row=>row.id===request.source.id),stale=!active||active.templateVersion!==request.source.templateVersion,plan={kind:'training',title:'',instructions:'',routines:[copy(request.proposal)]};
  area.append(p(request.note));if(stale)area.append(p(_mgText("This request uses an older template version. Compare the latest coach template before publishing."),'notice'));
  area.append(e('details',{},e('summary',{},_mgText("Original issued template")),workoutEditor({value:request.original,mode:'reference',language,actor:'coach'})));
  if(stale&&active)area.append(e('details',{},e('summary',{},_mgText("Latest issued template")),workoutEditor({value:active.template,mode:'reference',language,actor:'coach'})));
  let reply='';area.append(field(_mgText("Explanation if declined (visible to client)"),reply,value=>reply=value,{multiline:true,maxlength:8000}));
  area.append(e('h3',{},_mgText("Proposed template")),programmeEditor({plan,language,api,changed:()=>{}}),action(_mgText("Publish revised template"),async()=>{if(!await confirmAction(_mgText("Publish revised template"),_mgText("Publish this individual template and archive its previous version? The other templates remain unchanged."),language))return;if(plan.routines.length!==1)throw new Error(_mgText("Review one individual template in this request."));await api('training-resolve',{id:request.id,decision:'publish',proposal:plan.routines[0],confirmRebase:stale,requestId:id()});close(true);root.replaceChildren();await trainingReview({api,root,language});},{primary:true}),action('Decline',async()=>{await api('training-resolve',{id:request.id,decision:'decline',reply});close(true);root.replaceChildren();await trainingReview({api,root,language});}));
 },language);}
 for(const [key,label]of [['history',_mgText("Workout history")],['statistics','Statistics'],['requests',_mgText("Template requests (")+state.requests.filter(row=>row.status==='pending').length+')']])tabs.append(action(label,()=>render(key)));render(initialTab);
}
export function checkinTraining(period){
 const root=e('section',{class:'training-surface planner-home-card'},e('h3',{},_mgText("Logged training")));if(!period?.sessions?.length){root.append(p(_mgText("No workouts were logged in this check-in period. Missing logs do not mean zero performance."),'muted'));return root;}
 root.append(totals(period.sessions));for(const session of period.sessions)root.append(action(session.date+' · '+session.name,()=>workoutDetails(session)));return root;
}
