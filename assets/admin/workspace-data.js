import {adminText as _mgText,adminFormat as _mgFormat} from './text.js';
import {adminText as t} from './text.js';
export const destinations = [
 ['overview','Work desk','overview'],['inbox','Inbox','document'],['clients','Clients','clients'],['reminders','Reminders','reminders'],['checkins','Check-ins','checkins'],['requests','Requests','document'],
 ['programmes','Programmes','plans'],['onboarding','Onboarding','onboarding'],
 ['plans','Coach library','plans'],['payments','Billing','payments'],['referrals','Referrals','clients']
];
export const clientSections = [
 ['overview','Overview'],['training','Training'],['nutrition','Nutrition'],['schedule','Schedule'],
 ['records','Current records'],['checkins','Check-ins'],['reminders','Reminders'],['documents','Documents'],['payments','Billing'],
 ['access','App access'],['library','Client creations'],['history','Activity']
];
export function clientRoute(id,section='overview') {
 if(section==='training'||section==='nutrition')return {view:'client',id,tab:'plans',kind:section};
 if(section==='access')return {view:'client',id,tab:'plans',planTab:'portal'};
 return {view:'client',id,tab:section};
}
export function sectionOf(page) {
 if(page.tab==='plans')return page.planTab==='portal'?'access':page.planTab==='logs'?'records':page.kind||'nutrition';
 return page.tab||'overview';
}
function timestamp(value) {
 if(value==null||value==='')return 0;
 const numeric=typeof value==='number'?value:Number(value);
 const stamp=Number.isFinite(numeric)?(numeric<1e11?numeric*1000:numeric):Date.parse(value);
 return Number.isFinite(stamp)&&stamp>0?stamp:0;
}
export function taskQueue(ctx) {
 const tasks=[],now=Date.now(),add=(id,kind,title,client,summary,route,extra={})=>tasks.push({id,kind,title,clientId:client?.id,name:client?.name||extra.name||'Unmatched notice',summary,route,owner:'coach',stamp:0,...extra});
 for(const c of ctx.clients){
  if(c.lifecycle!=='left'){
   for(const kind of ['contract','questionnaire'])if(c[kind])add('document:'+c[kind].id,'Onboarding',kind==='contract'&&c.contract.contract_state==='provider_pending'?_mgText("Accept coaching offer"):kind==='contract'?_mgText("Review contract"):_mgText("Review questionnaire"),c,_mgFormat("Submitted {value1}", {value1: _mgText(kind)}),clientRoute(c.id,'documents'),{document:c[kind],stamp:c[kind].created_at,done:!(kind==='contract'&&c.contract.contract_state==='provider_pending')&&(c.reviewedDocumentIds||[]).includes(c[kind].id)});
   if((c.contract?.contract_state||'complete').startsWith('complete')&&c.contract&&!c.questionnaire)add('questionnaire:'+c.id,'Onboarding',_mgText("Questionnaire awaited"),c,c.archivePending?_mgText("Waiting for verified Mac archive"):c.questionnaireInvite?.status==='expired'?_mgText("Invitation expired; questionnaire outstanding"):_mgText("Awaiting questionnaire"),clientRoute(c.id,'documents'),{owner:'client',stamp:c.questionnaireInvite?.created_at||c.contract.created_at});
   for(const kind of ['training','nutrition'])if(c.questionnaire&&!(c.publishedPlanKinds||[]).includes(kind))add(kind+':'+c.id,'Plan preparation',_mgFormat("Prepare {value1} plan", {value1: _mgText(kind)}),c,_mgText("First plan not yet published"),clientRoute(c.id,kind),{stamp:c.questionnaire.created_at});
  }
  if((c.contract?.contract_state||'complete').startsWith('complete')&&c.contract&&(!c.whatsapp_verified_at||c.whatsapp_verified_phone!==c.whatsapp_phone)&&c.whatsapp_phone)add('verify:'+c.id,'Access & support',_mgText("Verify WhatsApp number"),c,c.whatsapp_phone,{...clientRoute(c.id,'access'),focus:'whatsapp'},{action:'verify',stamp:c.contract?.created_at});
  for(const setup of c.portalSetups||[])if(setup.code_requested_at&&setup.code_expires_at>now)add('setup:'+setup.id,'Access & support',_mgText("Send passkey setup code"),c,_mgFormat("Code requested {value1}", {value1: new Date(setup.code_requested_at).toLocaleString()}),clientRoute(c.id),{action:'setup',subjectId:setup.id,stamp:setup.code_requested_at});
  for(const link of c.downloads||[])if(link.manual_requested_at&&!link.used_at&&!link.revoked_at&&link.expires_at>now)add('download:'+link.id,'Access & support',_mgText("Send download verification code"),c,_mgText("Requested by the client"),clientRoute(c.id,'documents'),{action:'download',subjectId:link.id,stamp:link.manual_requested_at});
 }
 for(const row of ctx.applicants||[])if(!['archived','contacted','declined'].includes(row.review_status)&&row.contact_outcome!=='happened'&&row.status!=='invited')add('applicant:'+row.id,'Inbox',_mgText("First conversation"),null,[row.email,row.contact_method?.replaceAll('_',' ')].filter(Boolean).join(' · '),{view:'inbox',tab:'applications',id:row.id},{name:row.name,stamp:row.created_at,appointmentAt:timestamp(row.appointment_at)});
 for(const row of ctx.checkinData.checkins){const c=ctx.clients.find(c=>c.id===row.client_id);add('checkin:'+row.submission_id,'Check-ins',row.reviewed_at?_mgText("Reviewed check-in"):_mgText("Review check-in"),c,row.week_start+' – '+row.week_end,{view:'checkins',id:row.submission_id,tab:row.reviewed_at?'reviewed':'review'},{stamp:row.created_at,completedAt:row.reviewed_at,done:!!row.reviewed_at,responseHours:row.response_hours||48});}
 for(const row of ctx.checkinData.awaiting){const c=ctx.clients.find(c=>c.id===row.client_id);add('awaiting:'+row.id,'Check-ins',row.delivery_channel==='whatsapp_manual'&&!row.manual_sent_at?_mgText("Send check-in on WhatsApp"):_mgText("Check-in awaited"),c,(row.week?.start||'')+' – '+(row.week?.end||'')+(row.expires_at<now?' · Invitation expired':''),{view:'checkins',tab:'awaiting'},{owner:row.delivery_channel==='whatsapp_manual'&&!row.manual_sent_at?'coach':'client',action:row.delivery_channel==='whatsapp_manual'?'checkin-message':null,subjectId:row.id,stamp:row.created_at});}
 for(const row of ctx.planReviews){const c=ctx.clients.find(c=>c.id===row.client_id);add('request:'+row.kind+':'+row.id,'Plan requests',_mgFormat("Review {value1} request", {value1: _mgText(row.kind)}),c,_mgText("Client requested a plan change"),{view:'client',id:row.client_id,tab:'plans',kind:row.kind,requestId:row.id,trainingTab:row.kind==='training'?'requests':undefined,planTab:row.kind==='training'?'logs':'requests'},{stamp:row.submitted_at});}
 for(const row of [...ctx.requests.pauses,...ctx.requests.cancellations])if(row.status==='received'){const c=ctx.clients.find(c=>c.id===row.client_id);add('billing-request:'+row.id,'Billing',row.type==='withdrawal'?_mgText("Review recorded withdrawal"):row.start_date?_mgText("Review pause request"):_mgText("Review cancellation"),c,_mgText("Notice received; review the agreement and dates"),{view:'payments',tab:'requests'},{stamp:row.created_at||row.received_at,name:row.name||c?.name});}
 for(const row of ctx.requests.followups||[])if(row.state==='draft'){const c=ctx.clients.find(c=>c.id===row.client_id);add('personal-cancellation:'+row.id,'Billing',_mgText("Write personal cancellation reply"),c,row.confirmed_end_date?_mgText("End date confirmed; write your personal paragraph"):_mgText("End date awaiting confirmation"),{view:'requests'},{stamp:row.created_at,name:row.recipient_name});}
 for(const invoice of ctx.billing.invoices||[])if(invoice.status==='open'&&invoice.amountRemaining>0){const account=ctx.billing.accounts.find(a=>a.subscription_id===invoice.subscription),c=ctx.clients.find(c=>c.id===account?.client_id);add('invoice:'+invoice.id,'Billing',_mgText("Review outstanding payment"),c,new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(invoice.amountRemaining/100)+(invoice.nextAttempt?' · Retry scheduled':''),c?clientRoute(c.id,'payments'):{view:'payments',tab:'invoices'},{stamp:invoice.created});}
 for(const review of ctx.referralData?.reviews||[]){const c=ctx.clients.find(c=>c.id===review.client_id);add('referral:'+review.id,'Referrals',_mgFormat("Review {value1}", {value1: review.kind.replaceAll('_',' ')}),c,_mgText("Informational review; credit remains usable"),{view:'referrals',id:review.id},{stamp:review.created_at,done:review.status!=='open'});}
 for(const item of ctx.workspaceRecords?.reminders?.items||[]){
  const c=ctx.clients.find(c=>c.id===item.client_id),rule=ctx.workspaceRecords.reminders.rules.find(r=>r.id===item.rule_id),done=item.status!=='pending';
  if(!c||!rule||!done&&(!rule.enabled||c.lifecycle==='left')||!done&&item.due_at>now&&(item.snoozed_until||0)<=now)continue;
  add('reminder:'+item.id,'Reminders',item.title,c,item.note||item.source?.label||_mgText("A personal follow-up"),{view:'reminders',tab:done?(item.status==='done'?'completed':'skipped'):item.snoozed_until>now?'snoozed':'todo',id:item.id},{stamp:item.due_at,completedAt:item.completed_at,done,reminderItem:item,reminderRule:rule,snoozedUntil:item.snoozed_until||0});
 }
 if(ctx.workspaceRecords?.reminders)for(const c of ctx.clients.filter(c=>c.lifecycle==='active'&&!ctx.workspaceRecords.reminders.rules.some(r=>r.client_id===c.id)))add('reminder-setup:'+c.id,'Reminders',_mgText("Set up personal reminders"),c,_mgText("Choose the timing and follow-ups for this client"),{view:'client',id:c.id,tab:'reminders'},{reminderSetup:true});
 for(const row of ctx.workspaceRecords?.followups||[]){if(row.enabled===false&&!row.completed_at)continue;const c=ctx.clients.find(c=>c.id===row.client_id);add('followup:'+row.id,'Follow-ups',row.title,c,_mgFormat("Due {value1}", {value1: new Date(row.due_at).toLocaleDateString('en-GB',{timeZone:'Europe/Berlin'})}),{view:'reminders',tab:row.completed_at?row.skipped_at?'skipped':'completed':row.due_at>now?'upcoming':'todo',id:'followup:'+row.id},{name:c?.name||'General follow-up',stamp:row.due_at,completedAt:row.completed_at,done:!!row.completed_at,manual:row});}
 for(const row of ctx.retentionTasks||[]){const c=ctx.clients.find(c=>c.id===row.client_id);add('retention:'+row.client_id,'Data retention',_mgText("Finish data deletion"),c,row.local_pending?_mgText("Mac cleanup and other-copy checks are outstanding"):_mgText("Verify other local, email and WhatsApp copies"),clientRoute(row.client_id,'documents'),{stamp:row.ended_at,retention:row});}
 for(const task of tasks){task.done=!!task.done;task.stamp=timestamp(task.stamp);const snooze=ctx.workspaceRecords?.snoozes?.find(row=>row.task_id===task.id);task.snoozedUntil=Math.max(task.snoozedUntil||0,snooze?.until_at||0);task.snoozed=!task.done&&task.snoozedUntil>now;}
 return tasks.sort((a,b)=>(a.done===b.done?0:a.done?1:-1)||(a.stamp||Infinity)-(b.stamp||Infinity)||a.name.localeCompare(b.name));
}
export function quickFind(ctx,query) {
 const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean),rows=destinations.map(([view,label])=>({label:t(label),detail:t('Workspace'),route:{view},search:t(label)+' '+label+' '+view}));
 rows.push({label:t('Settings'),detail:t('Workspace'),route:{view:'settings'},search:'settings services diagnostics appearance'});
 for(const c of ctx.clients)for(const [id,label]of clientSections)rows.push({label:c.name,detail:t(label),route:clientRoute(c.id,id),search:[c.name,c.email,t(label),label,id,id==='payments'?'payments billing invoices':'',id==='records'?'logs diary weight cardio':''].join(' ')});
 return rows.filter(row=>words.every(word=>row.search.toLocaleLowerCase().includes(word))).slice(0,40);
}
