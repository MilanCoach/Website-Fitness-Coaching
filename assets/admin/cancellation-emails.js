import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p,dateText,dateTime} from '../coaching/ui.js';
import {DEFAULT_CALL_CANCELLATION,callCancellationMessage} from '../coaching/call-cancellation.js';
export function renderCancellationFollowups(ctx,root){
 const rows=ctx.requests.followups||[],section=e('section',{class:'panel panelbody'},e('h2',{},_mgAdminText('Personal cancellation replies')));
 const waiting=rows.filter(row=>row.state!=='sent');
 if(!waiting.length)section.append(p(_mgAdminText('No personal replies are waiting.'),'muted'));
 for(const row of waiting)section.append(e('article',{class:'workspace-task'},e('div',{},e('strong',{},row.recipient_name||row.email),p(row.confirmed_end_date?'Coaching ends '+dateText(row.confirmed_end_date):'End date awaiting confirmation','muted')),button(row.personal_note?'Continue draft':'Write personal reply',()=>compose(ctx,row.id))));
 for(const row of rows.filter(r=>r.feedback_received_at))section.append(e('article',{class:'workspace-task'},e('div',{},e('strong',{},row.recipient_name||'Coaching feedback'),p((row.feedback_rating?row.feedback_rating+' / 5 · ':'')+dateTime(row.feedback_received_at),'muted'),row.feedback_message?p(row.feedback_message):null,row.leaving_reason?p('Reason for leaving: '+row.leaving_reason):null)));
 root.append(section);
}
async function compose(ctx,id){
 try{
  const {followup:row}=await ctx.api('admin/cancellation-followups/get',{id});
  if(row.state!=='draft'){ctx.flash('This reply is already '+row.state+'.');return;}
  const fields=[{name:'personalNote',label:'Your personal paragraph',type:'textarea',maxlength:6000,value:row.personal_note,placeholder:'Write this part in your own words…'},{name:'reasonKnown',label:'I already know why they’re leaving',type:'checkbox',required:false,value:!!row.reason_known,hint:'The feedback page asks why they’re leaving only when this is unchecked.'}];
  const values=await ctx.dialog('Personal cancellation reply',row.recipient_name+' · '+row.email+(row.confirmed_end_date?' · ends '+dateText(row.confirmed_end_date):' · end date awaiting confirmation'),fields,row.confirmed_end_date?'Preview email':'Save draft');
  if(!values)return;
  await ctx.api('admin/cancellation-followups/save',{id,...values});
  if(!row.confirmed_end_date){ctx.flash('Draft saved. Confirm the end date before sending.');await ctx.refresh();return;}
  const preview=await ctx.api('admin/cancellation-followups/preview',{id,...values}),frame=e('iframe',{class:'cancellation-email-preview',sandbox:'',title:_mgAdminText('Personal cancellation email preview'),srcdoc:preview.body,style:'width:100%;height:420px;border:0;border-radius:8px;'}),content=e('div',{},p(preview.subject),frame);
  if(!await ctx.confirmPanel('Send personal confirmation',content,'Queue email'))return;
  await ctx.api('admin/cancellation-followups/send',{id,...values});ctx.flash('Personal confirmation queued.');await ctx.refresh();
 }catch(error){ctx.error(error);}
}
export async function cancelApplicantCall(ctx,row){
 const attempt=crypto.randomUUID();
 try{
  const values=await ctx.dialog('Cancel our call',row.name+(row.appointment_at?' · '+dateTime(row.appointment_at):''),[{name:'reason',label:'Cancellation message',type:'textarea',required:false,maxlength:2000,placeholder:DEFAULT_CALL_CANCELLATION,hint:'Leave blank to send the default message shown above.'},{name:'inviteToReschedule',label:'Include a link to choose another time',type:'checkbox',required:false,value:true}],'Preview cancellation');
  if(!values)return;
  values.reason=callCancellationMessage(values.reason);
  const content=e('div',{},p("I've cancelled our call scheduled for "+dateTime(row.appointment_at)+'.'),p(values.reason),values.inviteToReschedule?p(_mgAdminText('Please choose another time here.'),'muted'):null);
  if(!await ctx.confirmPanel('Cancel call and send email',content,'Cancel call and send'))return;
  const result=await ctx.api('admin/cancel-call',{managedId:row.managed_id,attempt,...values});ctx.flash(result.pending?'Cancellation is processing.':'Call cancelled; the cancellation email is queued.');await ctx.refresh({fresh:true});
 }catch(error){ctx.error(error);}
}
