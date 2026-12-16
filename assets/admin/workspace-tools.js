import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';

export const guarded=(ctx,fn)=>async()=>{try{return await fn();}catch(error){ctx.error(error);}};
const api=(ctx,action,body={})=>ctx.api('admin/plans/'+action,body);
const refresh=async ctx=>{ctx.invalidateViews?.();await ctx.refresh({fresh:true});};
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});

export async function editContacts(ctx,client){
 const {client:current}=await api(ctx,'contact',{clientId:client.id});let pending;
 await ctx.dialog('Edit client contact details','Email changes require a code sent to the new address. Changed contact details invalidate existing setup, recovery and download links. Signed documents retain their original details.',[
  {name:'name',label:'Full name',value:current.name},{name:'email',label:'Email',type:'email',value:current.email},
  {name:'phone',label:'WhatsApp number',type:'tel',required:false,value:current.whatsapp_phone||''},
  {name:'identityVerified',label:'I have verified this client’s identity.',type:'checkbox'}
 ],'Save contact details',async values=>{
  pending=await api(ctx,'contact-save',{clientId:client.id,revision:current.contact_revision,...values});
  if(!pending.verificationRequired)await refresh(ctx);
 });
 if(pending?.verificationRequired)await ctx.dialog('Confirm new email','Ask the client for the six-digit code sent to '+pending.email+'. Contact details remain unchanged until confirmation.',[{name:'code',label:'Verification code',maxlength:6}], 'Confirm change',async values=>{
  await api(ctx,'contact-save',{clientId:client.id,revision:pending.revision,challengeId:pending.challengeId,code:values.code,identityVerified:true});await refresh(ctx);
 });
}
export function privateNote(ctx,target){
 const root=e('section',{class:'panel panelbody'},e('h3',{},'Private onboarding note'));
 void guarded(ctx,async()=>{
  let saved=await api(ctx,'onboarding-note',target);const input=e('textarea',{rows:3,maxlength:20000,'aria-label':'Private onboarding note'});input.value=saved.note;
  const status=p('Visible only to administrators.','muted'),save=button('Save note',guarded(ctx,async()=>{save.disabled=true;try{saved=await api(ctx,'onboarding-note-save',{...target,note:input.value,revision:saved.revision});status.textContent='Saved '+dateTime(saved.updated_at);}finally{save.disabled=false;}}));root.append(input,status,save);
 })();return root;
}
export async function followup(ctx,row=null){
 await ctx.dialog(row?'Edit follow-up':'Add follow-up','',[
  {name:'title',label:'Follow-up',value:row?.title,type:'textarea',maxlength:1000},
  {name:'clientId',label:'Client',type:'select',required:false,value:row?.client_id||'',options:[{value:'',label:'General follow-up'},...ctx.clients.map(c=>({value:c.id,label:c.name}))]},
  {name:'date',label:'Due date',type:'date',value:row?new Date(row.due_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}):today()}
 ],'Save follow-up',async values=>{await api(ctx,'followup-save',{id:row?.id,revision:row?.revision||0,title:values.title,clientId:values.clientId||null,dueAt:new Date(values.date+'T12:00:00').getTime(),completed:!!row?.completed_at});await refresh(ctx);});
}
export async function completeFollowup(ctx,row){await api(ctx,'followup-save',{id:row.id,revision:row.revision,title:row.title,clientId:row.client_id,dueAt:row.due_at,completed:!row.completed_at});await refresh(ctx);}
export async function snooze(ctx,task,restore=false){
 const old=ctx.workspaceRecords?.snoozes?.find(row=>row.task_id===task.id);
 const save=async untilAt=>{await api(ctx,'task-snooze',{taskId:task.id,revision:old?.revision||0,untilAt});await refresh(ctx);};
 if(restore)return save(0);
 return ctx.dialog('Snooze work',task.title,[{name:'date',label:'Return on',type:'date',min:today()}],'Snooze',async values=>save(new Date(values.date+'T09:00:00').getTime()));
}
export function identityChecks(ctx,clientId){
 const root=e('section',{class:'panel panelbody'},e('h3',{},'Identity verification')),list=e('div');root.append(p('A private record of your check. Setup and recovery still require their own confirmation.','muted'),list);
 const draw=async()=>{const {checks}=await api(ctx,'identity-checks',{clientId});list.replaceChildren();for(const row of checks)list.append(e('div',{class:'listrow'},e('div',{},e('strong',{},row.method),p(dateTime(row.verified_at)+' · '+row.verified_by,'muted'),row.note?p(row.note):null)));if(!checks.length)list.append(p('No independent checks recorded.','muted'));};
 root.append(button('Record identity check',guarded(ctx,()=>ctx.dialog('Record identity check','Record how you independently confirmed this person’s identity. Do not copy identity-document numbers or upload identity documents.',[
  {name:'method',label:'How identity was checked',placeholder:'For example: video call with the client'},
  {name:'note',label:'Private note',type:'textarea',required:false,maxlength:2000},
  {name:'verified',label:'I have completed this identity check.',type:'checkbox'}
 ],'Record check',async values=>{await api(ctx,'identity-check-save',{clientId,...values});await draw();}))));void guarded(ctx,draw)();return root;
}
export async function revokePasskey(ctx,clientId,key,last){
 await ctx.dialog('Revoke passkey',last?'This is the last usable passkey. The client will need a recovery invitation to sign in again. All current online sessions will end.':'This passkey will stop working and current online sessions will end.',[
  {name:'identityVerified',label:'I have verified the client and this revocation request.',type:'checkbox'},
  ...(last?[{name:'confirmRecovery',label:'I will arrange passkey recovery with the client.',type:'checkbox'}]:[])
 ],'Revoke passkey',async values=>{await api(ctx,'revoke-passkey',{clientId,id:key.id,...values});await refresh(ctx);});
}
export function archiveVerification(ctx){
 const root=e('section',{class:'panel panelbody'},e('h3',{},'Mac archive verification')),status=e('div');
 const draw=async()=>{const {job}=await api(ctx,'archive-status');status.replaceChildren();if(!job){status.append(p('No dashboard verification requested yet.','muted'));return;}status.append(p(job.state==='queued'?'Queued — waiting for Mac sync':job.state==='running'?'Verifying archive on the Mac':job.state==='passed'?'Archive verification passed':'Archive verification needs attention',job.state==='failed'?'status-danger':'muted'),p('Requested '+dateTime(job.requestedAt)+(job.completedAt?' · Completed '+dateTime(job.completedAt):''),'muted'));if(job.state==='running'&&job.leaseUntil<Date.now())status.append(p('The Mac stopped reporting. The next sync can resume this request.','muted'));if(job.result)status.append(p((job.result.archiveVerified??job.result.existing)+' archived files verified · '+job.result.copied+' downloaded · '+job.result.failed+' failed · '+job.result.blocked+' withheld'));};
 root.append(status,p('The updated Mac sync process performs this check when it next runs.','muted'),e('div',{class:'row'},button('Recheck Mac archive',guarded(ctx,async()=>{await api(ctx,'archive-request');await draw();})),button('Refresh status',guarded(ctx,draw))));void guarded(ctx,draw)();const timer=setInterval(()=>{if(!root.isConnected){clearInterval(timer);return;}void guarded(ctx,draw)();},15000);ctx.workspaceState?.disposables?.add({dispose(){clearInterval(timer);}});return root;
}
export function businessDefaults(ctx){
 const root=e('section',{class:'panel panelbody'},e('h2',{},'Business & delivery defaults')),summary=e('div');let data;
 const draw=async()=>{data=await api(ctx,'defaults');const v=data.values;summary.replaceChildren(p('Monthly fee: €'+(v.monthlyMinor/100).toFixed(2)+' · Initial assessment: €'+(v.assessmentMinor/100).toFixed(2)),p('Response window: '+v.responseHours+' hours · Default check-in delivery: '+v.checkinChannel.replaceAll('_',' '),'muted'));};
 root.append(summary,p('Changes apply to future invitations and their contract snapshots. Existing agreements keep their original terms.','muted'),button('Edit defaults',guarded(ctx,async()=>{if(!data)return;const v=data.values;await ctx.dialog('Business & delivery defaults','',[
  ...[['street','Street address'],['postcodeCity','Postcode and city'],['phone','Business phone'],['taxNumber','Tax number']].map(([name,label])=>({name,label,value:v[name],required:false})),
  {name:'monthly',label:'Default monthly fee (EUR)',type:'number',min:0,step:.01,value:v.monthlyMinor/100},
  {name:'assessment',label:'Initial assessment amount (EUR)',type:'number',min:0,max:50,step:.01,value:v.assessmentMinor/100},
  {name:'responseHours',label:'Response window (hours)',type:'number',min:1,max:720,step:1,value:v.responseHours},
  {name:'checkinChannel',label:'Default check-in delivery',type:'select',value:v.checkinChannel,options:[{value:'email',label:'Email'},{value:'whatsapp_manual',label:'Manual WhatsApp'},...(ctx.status.whatsappReady?[{value:'whatsapp',label:'Automatic WhatsApp'}]:[])]}
 ],'Save defaults',async values=>{await api(ctx,'defaults-save',{revision:data.revision,values:{...values,monthlyMinor:Math.round(Number(values.monthly)*100),assessmentMinor:Math.round(Number(values.assessment)*100),responseHours:Number(values.responseHours)}});await draw();});})));
 void guarded(ctx,draw)();return root;
}
export function transcripts(ctx,submissionId){
 const root=e('section',{class:'panel panelbody'},e('h3',{},'Voice transcripts'));
 void guarded(ctx,async()=>{const data=await ctx.api('admin/checkins/transcript-list',{submissionId});if(!data.voices.length){root.remove();return;}
  if(!data.configured)root.append(p('Configure the server’s OpenAI API key to generate transcripts.','muted'));
  for(const voice of data.voices){const box=e('details',{},e('summary',{},voice.name)),text=e('p',{class:'transcript-text'});const saved=data.transcripts.find(row=>row.attachment_id===voice.id);text.textContent=saved?.text||'';box.append(text);
   if(!saved){const generate=button('Generate transcript',guarded(ctx,async()=>{generate.disabled=true;generate.textContent='Transcribing…';try{const result=await ctx.api('admin/checkins/transcript-generate',{submissionId,attachmentId:voice.id});text.textContent=result.text;generate.remove();box.open=true;}finally{generate.disabled=false;generate.textContent='Generate transcript';}}));generate.disabled=!data.configured;box.append(generate);}
   root.append(box);
  }
  root.append(p('Generated text may contain errors. Refer to the original recording when reviewing. Audio is sent to OpenAI only when you request transcription.','muted'));
 })();return root;
}
export async function moveScheduledWorkout(ctx,client,calendar){
 const choices=calendar.days.filter(day=>day.date>=today()).flatMap(day=>day.workouts.map(workout=>({value:day.date+'|'+workout.id,label:day.date+' · '+workout.template.name})));
 if(!choices.length){ctx.flash('No future workouts are scheduled in this range.');return;}
 await ctx.dialog('Move scheduled workout','This moves one workout. Recurring rules and nutrition assignments stay as prescribed.',[
  {name:'workout',label:'Workout to move',type:'select',options:choices},
  {name:'toDate',label:'New date',type:'date',min:today()}
 ],'Preview change',async values=>{
  const [fromDate,templateId]=values.workout.split('|'),input={clientId:client.id,fromDate,templateId,toDate:values.toDate,timeZone:'Europe/Berlin',operationId:crypto.randomUUID()},preview=await api(ctx,'schedule-override-preview',input);
  if(!await ctx.confirmPanel('Move '+preview.workout+'?',p(preview.fromDate+' → '+preview.toDate),'Move workout'))return;
  await api(ctx,'schedule-override',{...input,revision:preview.revision,previewToken:preview.token});await refresh(ctx);
 });
}
export async function undoClientScheduleChange(ctx,client,action){
 const input={clientId:client.id,choice:'undo',actionId:action.id,timeZone:'Europe/Berlin',operationId:crypto.randomUUID()},preview=await api(ctx,'schedule-preview',input);
 if(!await ctx.confirmPanel('Undo schedule change?',e('div',{},p('Reverse the '+action.choice+' decision from '+action.effectiveDate+'. Later independent schedule changes remain recorded.'),p(preview.replacements.length+' unchanged saved nutrition days can be restored.')),'Undo change'))return;
 await api(ctx,'schedule-apply',{...input,revision:preview.revision,previewToken:preview.token});await refresh(ctx);
}
