import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';

export const guarded=(ctx,fn)=>async()=>{try{return await fn();}catch(error){ctx.error(error);}};
const api=(ctx,action,body={})=>ctx.api('admin/plans/'+action,body);
const refresh=async ctx=>{ctx.invalidateViews?.();await ctx.refresh({fresh:true});};
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});

export async function editContacts(ctx,client){
 const {client:current}=await api(ctx,'contact',{clientId:client.id});let pending;
 await ctx.dialog(_mgText("Edit client contact details"),_mgText("Email changes require a code sent to the new address. Changed contact details invalidate existing setup, recovery and download links. Signed documents retain their original details."),[
  {name:'name',label:_mgText("Full name"),value:current.name},{name:'email',label:_mgText("Email"),type:'email',value:current.email},
  {name:'phone',label:_mgText("WhatsApp number"),type:'tel',required:false,value:current.whatsapp_phone||''},
  {name:'identityVerified',label:_mgText("I have verified this client’s identity."),type:'checkbox'}
 ],_mgText("Save contact details"),async values=>{
  pending=await api(ctx,'contact-save',{clientId:client.id,revision:current.contact_revision,...values});
  if(!pending.verificationRequired)await refresh(ctx);
 });
 if(pending?.verificationRequired)await ctx.dialog(_mgText("Confirm new email"),_mgFormat("Ask the client for the six-digit code sent to {value1}. Contact details remain unchanged until confirmation.", {value1: pending.email}),[{name:'code',label:_mgText("Verification code"),maxlength:6}], _mgText("Confirm change"),async values=>{
  await api(ctx,'contact-save',{clientId:client.id,revision:pending.revision,challengeId:pending.challengeId,code:values.code,identityVerified:true});await refresh(ctx);
 });
}
export function privateNote(ctx,target){
 const root=e('section',{class:'panel panelbody'},e('h3',{},_mgAdminText('Private onboarding note')));
 void guarded(ctx,async()=>{
  let saved=await api(ctx,'onboarding-note',target);const input=e('textarea',{rows:3,maxlength:20000,'aria-label':_mgAdminText('Private onboarding note')});const drafts=ctx.workspaceState.privateNotes??=new Map(),key=JSON.stringify(target);input.value=drafts.get(key)??saved.note;input.addEventListener('input',()=>drafts.set(key,input.value));
  const status=p(_mgAdminText('Visible only to administrators.'),'muted'),save=button(_mgAdminText('Save note'),guarded(ctx,async()=>{save.disabled=true;try{const sent=input.value;saved=await api(ctx,'onboarding-note-save',{...target,note:sent,revision:saved.revision});if(input.value===sent)drafts.delete(key);status.textContent=_mgFormat("Saved {value1}", {value1: dateTime(saved.updated_at)});}finally{save.disabled=false;}}));root.append(input,status,save);
 })();return root;
}
export async function followup(ctx,row=null){
 await ctx.dialog(row?_mgText("Edit follow-up"):_mgText("Add follow-up"),'',[
  {name:'title',label:_mgText("Follow-up"),value:row?.title,type:'textarea',maxlength:1000},
  {name:'clientId',label:_mgText("Client"),type:'select',required:false,value:row?.client_id||'',options:[{value:'',label:_mgText("General follow-up")},...ctx.clients.map(c=>({value:c.id,label:c.name}))]},
  {name:'date',label:_mgText("Due date"),type:'date',value:row?new Date(row.due_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}):today()}
 ],_mgText("Save follow-up"),async values=>{await api(ctx,'followup-save',{id:row?.id,revision:row?.revision||0,title:values.title,clientId:values.clientId||null,dueAt:new Date(values.date+'T12:00:00').getTime(),completed:!!row?.completed_at});await refresh(ctx);});
}
export async function completeFollowup(ctx,row){await api(ctx,'followup-save',{id:row.id,revision:row.revision,title:row.title,clientId:row.client_id,dueAt:row.due_at,completed:!row.completed_at});await refresh(ctx);}
export async function snooze(ctx,task,restore=false){
 const old=ctx.workspaceRecords?.snoozes?.find(row=>row.task_id===task.id);
 const save=async untilAt=>{await api(ctx,'task-snooze',{taskId:task.id,revision:old?.revision||0,untilAt});await refresh(ctx);};
 if(restore)return save(0);
 return ctx.dialog(_mgText("Snooze work"),task.title,[{name:'date',label:_mgText("Return on"),type:'date',min:today()}],_mgText("Snooze"),async values=>save(new Date(values.date+'T09:00:00').getTime()));
}
export function identityChecks(ctx,clientId){
 const root=e('section',{class:'panel panelbody'},e('h3',{},_mgAdminText('Identity verification'))),list=e('div');root.append(p(_mgAdminText('A private record of your check. Setup and recovery still require their own confirmation.'),'muted'),list);
 const draw=async()=>{const {checks}=await api(ctx,'identity-checks',{clientId});list.replaceChildren();for(const row of checks)list.append(e('div',{class:'listrow'},e('div',{},e('strong',{},row.method),p(dateTime(row.verified_at)+' · '+row.verified_by,'muted'),row.note?p(row.note):null)));if(!checks.length)list.append(p(_mgAdminText('No independent checks recorded.'),'muted'));};
 root.append(button(_mgAdminText('Record identity check'),guarded(ctx,()=>ctx.dialog(_mgText("Record identity check"),_mgText("Record how you independently confirmed this person’s identity. Do not copy identity-document numbers or upload identity documents."),[
  {name:'method',label:_mgText("How identity was checked"),placeholder:_mgText("For example: video call with the client")},
  {name:'note',label:_mgText("Private note"),type:'textarea',required:false,maxlength:2000},
  {name:'verified',label:_mgText("I have completed this identity check."),type:'checkbox'}
 ],_mgText("Record check"),async values=>{await api(ctx,'identity-check-save',{clientId,...values});await draw();}))));void guarded(ctx,draw)();return root;
}
export async function revokePasskey(ctx,clientId,key,last){
 await ctx.dialog(_mgText("Revoke passkey"),last?_mgText("This is the last usable passkey. The client will need a recovery invitation to sign in again. All current online sessions will end."):_mgText("This passkey will stop working and current online sessions will end."),[
  {name:'identityVerified',label:_mgText("I have verified the client and this revocation request."),type:'checkbox'},
  ...(last?[{name:'confirmRecovery',label:_mgText("I will arrange passkey recovery with the client."),type:'checkbox'}]:[])
 ],_mgText("Revoke passkey"),async values=>{await api(ctx,'revoke-passkey',{clientId,id:key.id,...values});await refresh(ctx);});
}
export function archiveVerification(ctx){
 const root=e('section',{class:'panel panelbody'},e('h3',{},_mgAdminText('Mac archive verification'))),status=e('div');
 const draw=async()=>{const {job}=await api(ctx,'archive-status');status.replaceChildren();if(!job){status.append(p(_mgAdminText('No dashboard verification requested yet.'),'muted'));return;}status.append(p(job.state==='queued'?_mgText("Queued — waiting for Mac sync"):job.state==='running'?_mgText("Verifying archive on the Mac"):job.state==='passed'?_mgText("Archive verification passed"):_mgText("Archive verification needs attention"),job.state==='failed'?'status-danger':'muted'),p(_mgFormat("Requested {value1}{value2}", {value1: dateTime(job.requestedAt), value2: job.completedAt?' · Completed '+dateTime(job.completedAt):''}),'muted'));if(job.state==='running'&&job.leaseUntil<Date.now())status.append(p(_mgAdminText('The Mac stopped reporting. The next sync can resume this request.'),'muted'));if(job.result)status.append(p(_mgFormat("{value1} archived files verified · {value2} downloaded · {value3} failed · {value4} withheld", {value1: job.result.archiveVerified??job.result.existing, value2: job.result.copied, value3: job.result.failed, value4: job.result.blocked})));};
 root.append(status,p(_mgAdminText('The updated Mac sync process performs this check when it next runs.'),'muted'),e('div',{class:'row'},button(_mgAdminText('Recheck Mac archive'),guarded(ctx,async()=>{await api(ctx,'archive-request');await draw();})),button(_mgAdminText('Refresh status'),guarded(ctx,draw))));void guarded(ctx,draw)();const timer=setInterval(()=>{if(!root.isConnected){clearInterval(timer);return;}void guarded(ctx,draw)();},15000);ctx.workspaceState?.disposables?.add({dispose(){clearInterval(timer);}});return root;
}
export function businessDefaults(ctx){
 const root=e('section',{class:'panel panelbody'},e('h2',{},_mgAdminText('Business & delivery defaults'))),summary=e('div');let data;
 const draw=async()=>{data=await api(ctx,'defaults');const v=data.values;summary.replaceChildren(p(_mgFormat("Monthly fee: €{value1} · Initial assessment: €{value2}", {value1: (v.monthlyMinor/100).toFixed(2), value2: (v.assessmentMinor/100).toFixed(2)})),p(_mgFormat("Response window: {value1} hours · Default check-in delivery: {value2}", {value1: v.responseHours, value2: v.checkinChannel.replaceAll('_',' ')}),'muted'));};
 root.append(summary,p(_mgAdminText('Changes apply to future invitations and their contract snapshots. Existing agreements keep their original terms.'),'muted'),button(_mgAdminText('Edit defaults'),guarded(ctx,async()=>{if(!data)return;const v=data.values;await ctx.dialog(_mgText("Business & delivery defaults"),'',[
  ...[['street',_mgText("Street address")],['postcodeCity',_mgText("Postcode and city")],['phone',_mgText("Business phone")],['taxNumber',_mgText("Tax number")]].map(([name,label])=>({name,label,value:v[name],required:false})),
  {name:'monthly',label:_mgText("Default monthly fee (EUR)"),type:'number',min:0,step:.01,value:v.monthlyMinor/100},
  {name:'assessment',label:_mgText("Initial assessment amount (EUR)"),type:'number',min:0,max:50,step:.01,value:v.assessmentMinor/100},
  {name:'responseHours',label:_mgText("Response window (hours)"),type:'number',min:1,max:720,step:1,value:v.responseHours},
  {name:'checkinChannel',label:_mgText("Default check-in delivery"),type:'select',value:v.checkinChannel,options:[{value:'email',label:_mgText("Email")},{value:'whatsapp_manual',label:_mgText("Manual WhatsApp")},...(ctx.status.whatsappReady?[{value:'whatsapp',label:_mgText("Automatic WhatsApp")}]:[])]}
 ],_mgText("Save defaults"),async values=>{await api(ctx,'defaults-save',{revision:data.revision,values:{...values,monthlyMinor:Math.round(Number(values.monthly)*100),assessmentMinor:Math.round(Number(values.assessment)*100),responseHours:Number(values.responseHours)}});await draw();});})));
 void guarded(ctx,draw)();return root;
}
export async function moveScheduledWorkout(ctx,client,calendar){
 const choices=calendar.days.filter(day=>day.date>=today()).flatMap(day=>day.workouts.map(workout=>({value:day.date+'|'+workout.id,label:day.date+' · '+workout.template.name})));
 if(!choices.length){ctx.flash(_mgText("No future workouts are scheduled in this range."));return;}
 await ctx.dialog(_mgText("Move scheduled workout"),_mgText("This moves one workout. Recurring rules and nutrition assignments stay as prescribed."),[
  {name:'workout',label:_mgText("Workout to move"),type:'select',options:choices},
  {name:'toDate',label:_mgText("New date"),type:'date',min:today()}
 ],_mgText("Preview change"),async values=>{
  const [fromDate,templateId]=values.workout.split('|'),input={clientId:client.id,fromDate,templateId,toDate:values.toDate,timeZone:'Europe/Berlin',operationId:crypto.randomUUID()},preview=await api(ctx,'schedule-override-preview',input);
  if(!await ctx.confirmPanel(_mgFormat("Move {value1}?", {value1: preview.workout}),p(preview.fromDate+' → '+preview.toDate),_mgText("Move workout")))return;
  await api(ctx,'schedule-override',{...input,revision:preview.revision,previewToken:preview.token});await refresh(ctx);
 });
}
export async function undoClientScheduleChange(ctx,client,action){
 const input={clientId:client.id,choice:'undo',actionId:action.id,timeZone:'Europe/Berlin',operationId:crypto.randomUUID()},preview=await api(ctx,'schedule-preview',input);
 if(!await ctx.confirmPanel(_mgText("Undo schedule change?"),e('div',{},p(_mgFormat("Reverse the {value1} decision from {value2}. Later independent schedule changes remain recorded.", {value1: action.choice, value2: action.effectiveDate})),p(_mgFormat("{value1} unchanged saved nutrition days can be restored.", {value1: preview.replacements.length}))),_mgText("Undo change")))return;
 await api(ctx,'schedule-apply',{...input,revision:preview.revision,previewToken:preview.token});await refresh(ctx);
}
