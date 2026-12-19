import {REVIEWED_EMAILS} from './email-copy.js';
import {normaliseMailJob,buildIntakeReviewedPayload} from './email-policy.js';
import {ensureCancellationFollowup} from './cancellation-followups.js';
import {notificationCopy,referralCopy} from '../assets/coaching/referral-copy.js';
import { random, DAY, hash, allowedTestEmail, fail } from './onboarding-core.js';
import { ONBOARDING_TEMPLATE_IDS } from './onboarding-template-ids.js';

const escape=value=>String(value??'').replace(/[&<>"'{}]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','{':'&#123;','}':'&#125;'}[c]));
export const INTAKE_EMAILS={
 referralNotice:{subject:'MG Coaching credit update',heading:'Your coaching credit',text:'{{statusText}}',action:'Open referrals'},
 contactVerification:{subject:'Confirm your new coaching email address',heading:'Confirm your email address',text:'Your coach requested an update to your account contact details. Give this code to your coach to confirm your new email address: {{code}}. It expires in 10 minutes. If you did not request this change, contact your coach.'},
 deviceRegistered:{subject:'A new MG Coaching installation was registered',heading:'New device registered',text:'A new installation was approved after a passkey sign-in.\nDevice: {{deviceLabel}}\nRegistered: {{registeredAt}}\nIf this was not you, revoke it in Devices and contact Milan. Offline access on a revoked device ends when it reconnects or its existing authorization expires, within seven days.',action:'Review your devices'},
 portalSetup:{subject:'Set up your coaching portal',heading:'Your private coaching portal',text:'Your account has been created for your signed contract. Use this account-bound, one-time link to create your passkey. First confirm your WhatsApp number using the separate link Milan sends there, then request your setup code on the passkey page. Milan will send that code separately on WhatsApp. This email link expires after seven days.',action:'Set up my passkey'},
 cancellationIdentity:{subject:'Confirm your identity for your coaching notice',heading:'Confirm your identity',text:'Your cancellation or withdrawal notice has already been received. To protect your account, use the button below to verify this notice through your registered email. Ordinary cancellations are processed automatically after verification. Withdrawals and extraordinary cancellations are reviewed by Milan. The link expires after 24 hours. If you did not submit the notice, ignore this link and contact Milan. Your original receipt time is preserved.',action:'Confirm my notice'},
 withdrawalReceived:{subject:'Confirmation of your contract withdrawal',heading:'Your withdrawal notice has been received',text:'{{statement}}'},
 portalDeparture:{subject:'Your portal access ends in seven days',heading:'Download your coaching records',text:'Your coaching account has been marked as left. Your existing portal access remains available for downloads until {{endDate}}. Please save any plans and submitted documents you want to keep before access closes. If you have not set up portal access, reply to arrange copies.',action:'Open your portal'},
 planReady:{subject:'Your coaching plan is ready',heading:'Your updated plan',text:'Your updated coaching plan is available in your private dashboard. Sign in with your passkey to view it.',action:'Open your dashboard'},
 manualMessageReady:{subject:'A WhatsApp message is ready to send',heading:'Manual WhatsApp action',text:'A client invitation or document verification code needs to be sent through your WhatsApp Business app. Open your private dashboard to prepare the message. This email contains no verification code or health information.',action:'Open private dashboard'},
 pauseConfirmed:{subject:'Your coaching pause is confirmed',heading:'Coaching pause confirmed',text:'Your agreed coaching pause runs from {{startDate}} to {{endDate}}. Support resumes afterwards if the contract continues. The contractual fee reduction is assigned to those paid periods; your usual monthly billing dates stay unchanged. Stripe reduces unpaid or future invoices and refunds any resulting paid overpayment.'},
 cancellationReceived:{subject:'Confirmation of your coaching cancellation notice',heading:'Your cancellation has been received',text:'{{statement}}'},
 invoiceIssued:{subject:'Your coaching invoice',heading:'Your coaching invoice',text:'Invoice {{invoiceNumber}} for {{amountText}} is available. {{statusText}} Open Stripe to view or download the invoice.',action:'View invoice'},
 cancellationProcessed:{subject:'Your coaching cancellation',heading:'Your cancellation has been processed',text:'Your coaching contract ends on {{endDate}}. No coaching fees accrue after that date. Any unused prepayments are refunded after existing credits have been taken into account. Contact Milan if you have any questions.'},
 contractInvitation:{subject:'Your coaching contract',heading:'Your coaching contract',text:'Your introductory conversation is complete. Read your contract, enter your details and accept it online. Your invitation expires after seven days and closes after successful submission.',action:'Read and complete your contract'},
 questionnaireInvitation:{subject:'Your coaching questionnaire',heading:'Your onboarding questionnaire',text:'Milan has approved your questionnaire invitation. Your submitted contract details are already filled in. This invitation expires after seven days and closes after successful submission.',action:'Complete your questionnaire'},
 guardianInvitation:{subject:'Guardian approval for fitness coaching',heading:'Review and approve participation',text:'A client aged 16 or 17 has requested your approval. Review the exact coaching contract and confirm your legal authority. Coaching cannot begin before all required approvals and authority checks are complete.',action:'Review guardian approval'},
 contractComplete:{subject:'Your coaching contract approvals are complete',heading:'Contract approvals complete',text:'All required online approvals have been received. Your completed contract is available below. Milan must still verify guardian authority and complete any payment and onboarding requirements before coaching begins.',action:'Download completed contract'},
 paymentAction:{subject:'Action needed for your coaching payment',heading:'Complete your payment',text:'Your bank needs you to complete or retry a coaching payment. Use Stripe’s secure invoice page below. Contact Milan if you need help.',action:'Open secure Stripe invoice'}
};
for(const [kind,spec]of Object.entries(REVIEWED_EMAILS))INTAKE_EMAILS[kind]={subject:spec.subject,heading:spec.subject,text:'',reviewed:true};
const substitute=(text,variables)=>text.replace(/{{(\w+)}}/g,(_,name)=>String(variables[name]??''));
export function emailHTML(kind,variables={},template=false){
 if(template&&REVIEWED_EMAILS[kind])return REVIEWED_EMAILS[kind].body;
 let spec=INTAKE_EMAILS[kind];if(kind==='referralNotice'){const [heading,text]=notificationCopy(variables.type,variables.language||'en',variables);spec={...spec,heading,text,action:referralCopy(variables.language||'en').open};}if(!spec)throw new Error('Unknown onboarding email');
 if(kind==='referralNotice'){const language=['en','de','fr','sr'].includes(variables.language)?variables.language:'en';return '<!doctype html><html lang="'+language+'"><body style="margin:0;background:#000;color:#eee;font:15px/1.6 -apple-system,BlinkMacSystemFont,Arial,sans-serif"><div style="max-width:520px;margin:32px auto;padding:28px"><p style="color:#999;font-size:12px">MG Coaching</p><h1 style="font-size:23px;font-weight:500">'+escape(spec.heading)+'</h1><p style="color:#bbb">'+escape(spec.text)+'</p><p><a style="display:inline-block;background:#eee;color:#000;padding:10px 20px;text-decoration:none;border-radius:6px" href="'+escape(variables.actionUrl||'')+'">'+escape(spec.action)+'</a></p><p style="color:#999;font-size:13px">'+escape(referralCopy(language).help)+'</p></div></body></html>';}
 const value=text=>template?text:escape(substitute(text,variables));
 const url=template?'{{actionUrl}}':escape(variables.actionUrl||'');
 return '<!doctype html><html lang="en"><body style="margin:0;background:#f7f8fa;color:#20242c;font:16px/1.6 Arial,sans-serif"><div style="max-width:560px;margin:32px auto;padding:32px;background:#fff"><p style="font:22px Georgia,serif">Milan Grubor Coaching</p><h1 style="font-size:25px">'+value(spec.heading)+'</h1><p style="white-space:pre-line">'+value(spec.text)+'</p>'+(!template&&variables.personalMessage?'<p style="white-space:pre-line">'+escape(variables.personalMessage)+'</p>':'')+(spec.action?'<p style="margin-top:28px"><a style="display:inline-block;background:#1d4ed8;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px" href="'+url+'">'+value(spec.action)+'</a></p>':'')+'<p style="font-size:13px;color:#626e7f;margin-top:30px">Questions? Reply to this email. Please keep private invitation and download links to yourself.</p></div></body></html>';
}
export function createIntakeMail({now=()=>Date.now(),fetch:send=globalThis.fetch}={}){
 const statements=(env,jobs)=>jobs.map(normaliseMailJob).filter(Boolean).map(({id,kind,to,variables})=>env.ONBOARDING_DB.prepare("INSERT INTO onboarding_mail (id,payload,created_at,expires_at) VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,expires_at=excluded.expires_at WHERE onboarding_mail.sent_at IS NULL AND onboarding_mail.lease_until<=excluded.created_at AND json_extract(onboarding_mail.payload,'$.kind')='invoiceIssued' AND json_extract(onboarding_mail.payload,'$.variables.invoiceStatus') IS NULL AND json_extract(excluded.payload,'$.variables.invoiceStatus')='paid'").bind(id,JSON.stringify({kind,to,variables}),now(),now()+DAY));
 async function enqueueGroup(env,jobs){await env.ONBOARDING_DB.batch(statements(env,jobs));}
 async function enqueue(env,id,kind,to,variables={}){
  if(kind==='cancellationProcessed'&&!variables.followupId){
   const clientId=variables.clientId||null,client=clientId?await env.ONBOARDING_DB.prepare('SELECT name FROM coaching_clients WHERE id=?1').bind(clientId).first():await env.ONBOARDING_DB.prepare('SELECT id,name FROM coaching_clients WHERE lower(email)=?1 LIMIT 1').bind(String(to).toLowerCase()).first();
   await ensureCancellationFollowup(env,{id:variables.cancellationRequestId||variables.operationId||id,clientId:clientId||client?.id,email:to,name:client?.name||variables.recipientName||'',endDate:variables.endDate||null},now());return;
  }
  const job=normaliseMailJob({id,kind,to,variables});if(!job)return;
  if(!INTAKE_EMAILS[job.kind])throw new Error('Unknown email kind');
  await enqueueGroup(env,[job]);
 }
 async function drain(env){
  if(!env.ONBOARDING_DB||!env.PLUNK_API_KEY)return;
  const timestamp=now(),lease=random();
  const jobs=await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET lease_id=?1,lease_until=?2,attempts=attempts+1 WHERE id IN (SELECT id FROM onboarding_mail WHERE sent_at IS NULL AND expires_at>?3 AND next_attempt_at<=?3 AND lease_until<=?3 ORDER BY created_at LIMIT 8) RETURNING *').bind(lease,timestamp+90000,timestamp).all();
  await Promise.all((jobs.results||[]).map(async job=>{
   try{
    const original=JSON.parse(job.payload),normal=normaliseMailJob({id:job.id,...original});const finish=()=>env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now(),job.id,lease).run();if(!normal){await finish();return;}const {kind,to:originalTo,variables}=normal;let to=originalTo,spec=INTAKE_EMAILS[kind];if(kind==='cancellationProcessed'&&!variables.followupId){await enqueue(env,job.id,kind,to,variables);await finish();return;}if(kind!=='referralNotice'&&['invoiceIssued','paymentAction','billingPortal','cancellationProcessed','pauseConfirmed'].includes(kind)&&variables.clientId){const c=await env.ONBOARDING_DB.prepare('SELECT email FROM coaching_clients WHERE id=?1').bind(variables.clientId).first();if(c)to=c.email;}if(kind==='referralNotice'){const c=await env.ONBOARDING_DB.prepare('SELECT email,language,status FROM coaching_clients WHERE id=?1').bind(variables.clientId).first();if(!c)throw new Error('Recipient unavailable');to=c.email;const preferences=await env.ONBOARDING_DB.prepare('SELECT preferences FROM planner_profiles WHERE client_id=?1').bind(variables.clientId).first();variables.language=JSON.parse(preferences?.preferences||'{}').language||c.language||'en';if(c.status==='left')variables.actionUrl='https://wa.me/'+String(env.COACH_WHATSAPP||'4915204380224').replace(/\D/g,'');const [heading,text]=notificationCopy(variables.type,variables.language,variables);spec={subject:heading,heading,text,action:referralCopy(variables.language).open};}if(!allowedTestEmail(env,to))fail('test_recipient_not_allowed',400);
    if(job.id.startsWith('invite-')){
     const invitation=await env.ONBOARDING_DB.prepare('SELECT status,expires_at FROM onboarding_invites WHERE id=?1').bind(job.id.slice(7)).first();
     if(!invitation||invitation.status!=='active'||invitation.expires_at<=now()){await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now(),job.id,lease).run();return;}
    }

    const reviewed=await buildIntakeReviewedPayload(env,{id:job.id,kind,to,variables},{fetch:send});
    if(reviewed===null){await finish();return;}
    const payload=reviewed||{to,from:{email:env.MAIL_FROM,name:env.MAIL_FROM_NAME||'Milan Grubor'},reply:env.MAIL_FROM,subject:spec.subject,body:emailHTML(kind,variables)};
    const response=await send('https://next-api.useplunk.com/v1/send',{method:'POST',headers:{Authorization:'Bearer '+env.PLUNK_API_KEY,'Content-Type':'application/json','Idempotency-Key':'intake-'+job.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
    const result=await response.json();
    const prior=result?.error?.details?.originalStatusCode;const duplicate=response.status===409&&result?.error?.code==='IDEMPOTENCY_KEY_REUSED'&&Number.isInteger(prior)&&prior>=200&&prior<300;if(!duplicate&&(!response.ok||result.success!==true))throw new Error('Email deferred');
    if(kind==='cancellationProcessed'&&variables.followupId)await env.ONBOARDING_DB.prepare("UPDATE coaching_cancellation_followups SET state='sent',sent_at=?1 WHERE id=?2 AND state='queued'").bind(now(),variables.followupId).run();
    await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now(),job.id,lease).run();
   }catch{await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET next_attempt_at=?1,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now()+Math.min(3600000,60000*2**Math.min(job.attempts,6)),job.id,lease).run();}
  }));
  await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_mail WHERE (sent_at IS NOT NULL AND sent_at<?1) OR expires_at<?1').bind(now()-7*DAY).run();
 }
 return {enqueue,enqueueGroup,drain,statements};
}
