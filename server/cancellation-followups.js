import {random,hash,tokenOK,fail,json} from './onboarding-core.js';
import {reviewedEmail} from './email-copy.js';
import {formatDate} from './email-copy-data.js';
import {monogramURL} from './email-policy.js';
export function followupStatement(env,{id,clientId=null,requestId=null,email,name='',endDate=null,reasonKnown=false},now){
 return env.ONBOARDING_DB.prepare("INSERT INTO coaching_cancellation_followups(id,client_id,request_id,email,recipient_name,confirmed_end_date,reason_known,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?8) ON CONFLICT(id) DO UPDATE SET client_id=COALESCE(excluded.client_id,client_id),email=excluded.email,recipient_name=CASE WHEN excluded.recipient_name<>'' THEN excluded.recipient_name ELSE recipient_name END,confirmed_end_date=COALESCE(excluded.confirmed_end_date,confirmed_end_date),updated_at=excluded.updated_at WHERE state='draft'").bind(id,clientId,requestId,email,name,endDate,reasonKnown?1:0,now);
}
export async function ensureCancellationFollowup(env,input,now=Date.now()){
 if(!input.id||!input.email)throw new TypeError('Cancellation identity is required');
 await followupStatement(env,input,now).run();
}
export function createCancellationFollowups({mail,now=()=>Date.now()}={}){
 const rowFor=async(env,id)=>{const row=await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellation_followups WHERE id=?1').bind(id).first();if(!row)fail('not_found',404);return row;};
 const draftValues=(row,input)=>{
  if(row.state!=='draft')fail('personal_confirmation_already_queued',409);
  const personalNote=String(input.personalNote??row.personal_note).trim();if(personalNote.length>6000)fail('personal_note_too_long');
  return{personalNote,reasonKnown:input.reasonKnown===undefined?!!row.reason_known:input.reasonKnown===true};
 };
 async function save(env,row,input){const data=draftValues(row,input);await env.ONBOARDING_DB.prepare("UPDATE coaching_cancellation_followups SET personal_note=?1,reason_known=?2,updated_at=?3 WHERE id=?4 AND state='draft'").bind(data.personalNote,data.reasonKnown?1:0,now(),row.id).run();return{...row,personal_note:data.personalNote,reason_known:data.reasonKnown?1:0};}
 function preview(env,row,feedbackUrl='#feedback-preview'){
  const firstName=(row.recipient_name||'').trim().split(/\s+/)[0];if(!firstName)fail('recipient_name_required');
  if(!row.confirmed_end_date)fail('cancellation_end_not_confirmed',409);
  if(!row.personal_note.trim())fail('personal_note_required');
  return reviewedEmail('cancellationProcessed',{firstName,endDate:formatDate(row.confirmed_end_date),personalNote:row.personal_note,feedbackUrl,monogramUrl:monogramURL(env)});
 }
 async function admin(env,action,input,owner,origin){
  if(!owner)fail('unauthorised',401);
  if(action==='list')return json({followups:(await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellation_followups ORDER BY created_at DESC LIMIT 200').all()).results||[]});
  let row=await rowFor(env,input.id);
  if(action==='get')return json({followup:row});
  if(action==='save'){row=await save(env,row,input);return json({followup:row});}
  if(action==='preview'){row=await save(env,row,input);return json(preview(env,row));}
  if(action==='send'){
   if(row.state!=='draft')return json({ok:true,state:row.state});
   row=await save(env,row,input);preview(env,row);
   const token=random(),feedbackUrl=origin+'/coaching-feedback#feedback='+token,jobId='personal-cancellation-'+row.id;
   const payload={kind:'cancellationProcessed',to:row.email,variables:{followupId:row.id,clientId:row.client_id,recipientName:row.recipient_name,feedbackUrl}};
   await env.ONBOARDING_DB.batch([
    env.ONBOARDING_DB.prepare("UPDATE coaching_cancellation_followups SET state='queued',approved_by=?1,feedback_hash=?2,feedback_expires_at=?3,updated_at=?4,personal_note=?6,reason_known=?7 WHERE id=?5 AND state='draft'").bind(owner,await hash(token),now()+30*864e5,now(),row.id,row.personal_note,row.reason_known),
    env.ONBOARDING_DB.prepare("INSERT INTO onboarding_mail(id,payload,created_at,expires_at) SELECT ?1,?2,?3,?4 FROM coaching_cancellation_followups WHERE id=?5 AND state='queued' AND feedback_hash=?6 ON CONFLICT(id) DO NOTHING").bind(jobId,JSON.stringify(payload),now(),now()+864e5,row.id,await hash(token))
   ]);
   return json({ok:true,state:'queued'});
  }
  return null;
 }
 async function feedback(env,action,input){
  if(!tokenOK(input.token))fail('feedback_link_unavailable',410);
  const digest=await hash(input.token),row=await env.ONBOARDING_DB.prepare("SELECT id,reason_known,feedback_received_at FROM coaching_cancellation_followups WHERE feedback_hash=?1 AND feedback_expires_at>?2 AND state IN ('queued','sent')").bind(digest,now()).first();
  if(!row)fail('feedback_link_unavailable',410);
  if(action==='view')return json({askLeavingReason:!row.reason_known,submitted:!!row.feedback_received_at});
  if(action!=='submit')fail('not_found',404);
  if(row.feedback_received_at)return json({ok:true,submitted:true});
  const rating=input.rating===null||input.rating===undefined||input.rating===''?null:Number(input.rating),message=String(input.message||'').trim(),reason=row.reason_known?'':String(input.reason||'').trim();
  if(rating!==null&&(!Number.isInteger(rating)||rating<1||rating>5)||message.length>4000||reason.length>4000||(!rating&&!message&&!reason))fail('invalid_feedback');
  await env.ONBOARDING_DB.prepare('UPDATE coaching_cancellation_followups SET feedback_rating=?1,feedback_message=?2,leaving_reason=?3,feedback_received_at=?4 WHERE id=?5 AND feedback_received_at IS NULL AND feedback_expires_at>?4').bind(rating,message,reason,now(),row.id).run();
  return json({ok:true,submitted:true});
 }
 return{admin,feedback};
}
