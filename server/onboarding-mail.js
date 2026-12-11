import { random, DAY, hash, allowedTestEmail, fail } from './onboarding-core.js';
import { ONBOARDING_TEMPLATE_IDS } from './onboarding-template-ids.js';

const escape=value=>String(value??'').replace(/[&<>"'{}]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','{':'&#123;','}':'&#125;'}[c]));
export const INTAKE_EMAILS={
 deviceRegistered:{subject:'A new MG Coaching installation was registered',heading:'New device registered',text:'A new installation was approved after a passkey sign-in.\nDevice: {{deviceLabel}}\nRegistered: {{registeredAt}}\nIf this was not you, revoke it in Devices and contact Milan. Offline access on a revoked device ends when it reconnects or its existing authorization expires, within seven days.',action:'Review your devices'},
 portalSetup:{subject:'Set up your coaching portal',heading:'Your private coaching portal',text:'Your account has been created for your signed contract. Use this account-bound, one-time link to create your passkey. First confirm your WhatsApp number using the separate link Milan sends there, then request your setup code on the passkey page. Milan will send that code separately on WhatsApp. This email link expires after seven days.',action:'Set up my passkey'},
 cancellationIdentity:{subject:'Confirm your identity for your coaching notice',heading:'Confirm your identity',text:'Your cancellation or withdrawal notice has already been received. To protect your account, use the button below to verify this notice through your registered email. Ordinary cancellations are processed automatically after verification. Withdrawals and extraordinary cancellations are reviewed by Milan. The link expires after 24 hours. If you did not submit the notice, ignore this link and contact Milan. Your original receipt time is preserved.',action:'Confirm my notice'},
 withdrawalReceived:{subject:'Confirmation of your contract withdrawal',heading:'Your withdrawal notice has been received',text:'{{statement}}'},
 portalDeparture:{subject:'Your portal access ends in seven days',heading:'Download your coaching records',text:'Your coaching account has been marked as left. Your existing portal access remains available for downloads until {{endDate}}. Please save any plans and submitted documents you want to keep before access closes. If you have not set up portal access, reply to arrange copies.',action:'Open your portal'},
 planReady:{subject:'Your coaching plan is ready',heading:'Your updated plan',text:'Your updated coaching plan is available in your private dashboard. Sign in with your passkey to view it.',action:'Open your dashboard'},
 manualMessageReady:{subject:'A WhatsApp message is ready to send',heading:'Manual WhatsApp action',text:'A client invitation or document verification code needs to be sent through your WhatsApp Business app. Open your private dashboard to prepare the message. This email contains no verification code or health information.',action:'Open private dashboard'},
 billingRequestOwner:{subject:'A coaching pause has been requested',heading:'Pause request received',text:'A client has requested a coaching pause. Review the dates and any contractual fee adjustment in your private dashboard.',action:'Review request'},
 pauseConfirmed:{subject:'Your coaching pause is confirmed',heading:'Coaching pause confirmed',text:'Your agreed coaching pause runs from {{startDate}} to {{endDate}}. Support resumes afterwards if the contract continues. The contractual fee reduction is assigned to those paid periods; your usual monthly billing dates stay unchanged. Stripe reduces unpaid or future invoices and refunds any resulting paid overpayment.'},
 pauseResponse:{subject:'Your coaching pause request',heading:'Your pause request',text:'Milan has reviewed your request. {{statusText}}'},
 cancellationReceived:{subject:'Confirmation of your coaching cancellation notice',heading:'Your cancellation has been received',text:'{{statement}}'},
 cancellationOwner:{subject:'A coaching cancellation has been received',heading:'Cancellation notice received',text:'A cancellation notice has been received. Review the original receipt time, requested end and any billing action in your private dashboard.',action:'Review cancellation'},
 invoiceIssued:{subject:'Your coaching invoice',heading:'Your coaching invoice',text:'Invoice {{invoiceNumber}} for {{amountText}} is available. {{statusText}} Open Stripe to view or download the invoice.',action:'View invoice'},
 paymentProblemOwner:{subject:'A coaching payment needs attention',heading:'Payment needs attention',text:'A payment, refund, payout or billing action requires attention. Review the current Stripe status and audit history in your private dashboard.',action:'Open payments'},
 billingPortal:{subject:'Update your coaching payment details',heading:'Your billing details',text:'Use this private link to open Stripe’s secure customer portal. You can update billing and payment details and view or download invoices. This link expires after seven days and can be opened once. Coaching pauses and cancellations are handled through the coaching website.',action:'Open secure billing portal'},
 cancellationProcessed:{subject:'Your coaching cancellation',heading:'Your cancellation has been processed',text:'Your coaching contract ends on {{endDate}}. No coaching fees accrue after that date. Any unused prepayments are refunded after existing credits have been taken into account. Contact Milan if you have any questions.'},
 checkinInvitation:{subject:'Your coaching check-in',heading:'Your check-in',text:'Your check-in for {{weekText}} is ready. Add your weight entries, progress, training log and any questions. Photos are optional. This private link expires after seven days and closes after submission.',action:'Complete your check-in'},
 deliveryProblem:{subject:'A client message needs attention',heading:'Delivery needs attention',text:'An invitation or automated message could not be delivered. Review its status and send it again when the issue is resolved.',action:'Open private admin'},
 contractInvitation:{subject:'Your coaching contract',heading:'Your coaching contract',text:'Your introductory conversation is complete. Read your contract, enter your details and accept it online. Your invitation expires after seven days and closes after successful submission.',action:'Read and complete your contract'},
 questionnaireInvitation:{subject:'Your coaching questionnaire',heading:'Your onboarding questionnaire',text:'Milan has approved your questionnaire invitation. Your submitted contract details are already filled in. This invitation expires after seven days and closes after successful submission.',action:'Complete your questionnaire'},
 guardianInvitation:{subject:'Guardian approval for fitness coaching',heading:'Review and approve participation',text:'A client aged 16 or 17 has requested your approval. Review the exact coaching contract and confirm your legal authority. Coaching cannot begin before all required approvals and authority checks are complete.',action:'Review guardian approval'},
 submissionOwner:{subject:'Coaching document submitted',heading:'A client has submitted a document',text:'{{clientName}} has submitted {{documentName}}. Review the status and download the documents from your private admin page. This email contains no questionnaire answers or health information.',action:'Open private admin'},
 submissionClient:{subject:'Your coaching document is available',heading:'Your document has been received',text:'Your {{documentName}} is available to download. {{statusText}} This link expires after seven days. Verify the one-time code sent to your WhatsApp, then download one ZIP containing your PDF and any attachments. The link closes when the ZIP download starts. If you need another copy, contact Milan.',action:'Download your document'},
 invitationRevoked:{subject:'Your coaching invitation has been revoked',heading:'Invitation revoked',text:'Your invitation is no longer available. Contact Milan if you need a replacement.'},
 mandateReady:{subject:'Your SEPA mandate will be signed separately',heading:'Your separate SEPA mandate',text:'The website has prepared an unsigned SEPA Core Direct Debit mandate. Milan will send the PDF separately for an advanced electronic signature (AES). No valid mandate has been created by accepting the coaching contract.',action:'Download your documents'},
 mandateSigned:{subject:'Your signed SEPA mandate is available',heading:'Signed mandate received',text:'Milan has uploaded the separately signed SEPA mandate. You can download the stored original using the link below.',action:'Download signed mandate'},
 contractComplete:{subject:'Your coaching contract approvals are complete',heading:'Contract approvals complete',text:'All required online approvals have been received. Your completed contract is available below. Milan must still verify guardian authority and complete any payment and onboarding requirements before coaching begins.',action:'Download completed contract'},
 paymentOwner:{subject:'Coaching payment status changed',heading:'Payment status updated',text:'A Stripe payment or subscription event has been recorded. Review the current payment state in your private admin page.',action:'Open private admin'}
 ,paymentAction:{subject:'Action needed for your coaching payment',heading:'Complete your payment',text:'Your bank needs you to complete or retry a coaching payment. Use Stripe’s secure invoice page below. Contact Milan if you need help.',action:'Open secure Stripe invoice'}
};
const substitute=(text,variables)=>text.replace(/{{(\w+)}}/g,(_,name)=>String(variables[name]??''));
export function emailHTML(kind,variables={},template=false){
 const spec=INTAKE_EMAILS[kind];if(!spec)throw new Error('Unknown onboarding email');
 const value=text=>template?text:escape(substitute(text,variables));
 const url=template?'{{actionUrl}}':escape(variables.actionUrl||'');
 return '<!doctype html><html lang="en"><body style="margin:0;background:#f7f8fa;color:#20242c;font:16px/1.6 Arial,sans-serif"><div style="max-width:560px;margin:32px auto;padding:32px;background:#fff"><p style="font:22px Georgia,serif">Milan Grubor Coaching</p><h1 style="font-size:25px">'+value(spec.heading)+'</h1><p style="white-space:pre-line">'+value(spec.text)+'</p>'+(spec.action?'<p style="margin-top:28px"><a style="display:inline-block;background:#1d4ed8;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px" href="'+url+'">'+value(spec.action)+'</a></p>':'')+'<p style="font-size:13px;color:#626e7f;margin-top:30px">Questions? Reply to this email. Please keep private invitation and download links to yourself.</p></div></body></html>';
}
export function createIntakeMail({now=()=>Date.now(),fetch:send=globalThis.fetch}={}){
 const statements=(env,jobs)=>jobs.map(({id,kind,to,variables})=>env.ONBOARDING_DB.prepare('INSERT INTO onboarding_mail (id,payload,created_at,expires_at) VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO NOTHING').bind(id,JSON.stringify({kind,to,variables}),now(),now()+DAY));
 async function enqueueGroup(env,jobs){await env.ONBOARDING_DB.batch(statements(env,jobs));}
 async function enqueue(env,id,kind,to,variables){
  if(!INTAKE_EMAILS[kind])throw new Error('Unknown email kind');
  await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_mail (id,payload,created_at,expires_at) VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO NOTHING').bind(id,JSON.stringify({kind,to,variables}),now(),now()+DAY).run();
 }
 async function drain(env){
  if(!env.ONBOARDING_DB||!env.PLUNK_API_KEY)return;
  const timestamp=now(),lease=random();
  const jobs=await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET lease_id=?1,lease_until=?2,attempts=attempts+1 WHERE id IN (SELECT id FROM onboarding_mail WHERE sent_at IS NULL AND expires_at>?3 AND next_attempt_at<=?3 AND lease_until<=?3 ORDER BY created_at LIMIT 8) RETURNING *').bind(lease,timestamp+90000,timestamp).all();
  let templateIds=ONBOARDING_TEMPLATE_IDS;try{if(env.ONBOARDING_PLUNK_TEMPLATES)templateIds=JSON.parse(env.ONBOARDING_PLUNK_TEMPLATES);}catch{}
  await Promise.all((jobs.results||[]).map(async job=>{
   try{
    const {kind,to,variables}=JSON.parse(job.payload),spec=INTAKE_EMAILS[kind];if(!allowedTestEmail(env,to))fail('test_recipient_not_allowed',400);
    if(job.id.startsWith('invite-')){
     const invitation=await env.ONBOARDING_DB.prepare('SELECT status,expires_at FROM onboarding_invites WHERE id=?1').bind(job.id.slice(7)).first();
     if(!invitation||invitation.status!=='active'||invitation.expires_at<=now()){await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now(),job.id,lease).run();return;}
    }

    const downloadToken=variables.actionUrl?.match(/\/onboarding\/download#receipt=([a-f0-9]{64})/)?.[1];
    if(downloadToken){const digest=await hash(downloadToken),grant=await env.ONBOARDING_DB.prepare('SELECT revoked_at,used_at,expires_at FROM onboarding_downloads WHERE token_hash=?1').bind(digest).first();if(grant&&(grant.revoked_at||grant.used_at||grant.expires_at<=now())){await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now(),job.id,lease).run();return;}}

    const payload={to,from:env.MAIL_FROM,fromName:env.MAIL_FROM_NAME||'Milan Grubor Coaching',reply:env.MAIL_FROM,
     ...(templateIds[kind]?{template:templateIds[kind],subject:spec.subject,body:emailHTML(kind,variables),data:Object.fromEntries(Object.entries(variables).map(([k,v])=>[k,{value:escape(v),persistent:false}]))}:{subject:spec.subject,body:emailHTML(kind,variables)})};
    const response=await send('https://next-api.useplunk.com/v1/send',{method:'POST',headers:{Authorization:'Bearer '+env.PLUNK_API_KEY,'Content-Type':'application/json','Idempotency-Key':'intake-'+job.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
    const result=await response.json();
    if(!response.ok||result.success===false)throw new Error('Email deferred');
    await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now(),job.id,lease).run();
   }catch{await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET next_attempt_at=?1,lease_until=0 WHERE id=?2 AND lease_id=?3').bind(now()+Math.min(3600000,60000*2**Math.min(job.attempts,6)),job.id,lease).run();}
  }));
  await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_mail WHERE (sent_at IS NOT NULL AND sent_at<?1) OR expires_at<?1').bind(now()-7*DAY).run();
 }
 return {enqueue,enqueueGroup,drain,statements};
}
