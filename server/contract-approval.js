import {paymentExemption} from './payment-exemptions.js';
import {DAY,fail,hashBytes} from './onboarding-core.js';
import {recordEvent} from './onboarding-events.js';

export const isOffer=snapshot=>snapshot?.formation==='provider_acceptance_v1';
export async function finishProviderAcceptance(env,id,at){
 const row=await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state=CASE WHEN EXISTS(SELECT 1 FROM onboarding_submissions g WHERE g.client_id=onboarding_submissions.client_id AND g.kind='guardian') THEN 'complete_verified' ELSE 'complete' END,acceptance_sent_at=COALESCE(acceptance_sent_at,?1) WHERE id=?2 AND contract_state='provider_acceptance_sending' AND offer_withdrawn_at IS NULL RETURNING client_id,provider_approved_by").bind(at,id).first();
 if(!row)return;
 const object=await env.ONBOARDING_FILES.get('submissions/'+id+'/record.json');
 if(object){const record=await object.json();record.acceptanceEmailSentAt=at;record.evidence={...record.evidence,providerAcceptanceEmailSentAt:at};await env.ONBOARDING_FILES.put('submissions/'+id+'/record.json',JSON.stringify(record),{httpMetadata:{contentType:'application/json'}});}
 await recordEvent(env,{clientId:row.client_id,subjectId:id,kind:'provider_acceptance_sent',actor:row.provider_approved_by,at,detail:'Acceptance email with completed contract attachment sent; no payment was enabled before this step.',key:'provider-accepted:'+id});
}

export function createContractApproval({now,pdf,getJSON,putJSON,mail}){
 async function accept(env,input,owner,origin){
  if(input.confirm!==true)fail('provider_approval_required',400);
  const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND kind='contract' AND current=1").bind(input.id).first();
  if(!row)fail('contract_required',404);
  const record=await getJSON(env,'submissions/'+row.id+'/record.json');
  if(!isOffer(record.snapshot))fail('existing_contract_already_concluded',409);
  if(record.snapshot.paymentExempt&&!(await paymentExemption(env,row.client_id)).enabled)fail('payment_exemption_changed_reload',409);
  if(row.contract_state.startsWith('complete'))return {ok:true,alreadyAccepted:true};
  if(row.contract_state==='guardian_pending')fail('guardian_approval_pending',409);
  if(!['provider_pending','provider_acceptance_sending'].includes(row.contract_state)||row.offer_expires_at<=now())fail('offer_no_longer_available',410);
  const today=new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
  if(record.snapshot.startDate<today)fail('new_start_agreement_required',409);
  if(!record.data.consents.earlyStart&&record.snapshot.startDate<new Date(now()+14*DAY).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}))fail('new_start_or_early_request_required',409);
  if(record.data.minor&&input.guardianAuthorityConfirmed!==true)fail('guardian_authority_verification_required',400);
  if(row.contract_state==='provider_acceptance_sending'){
   const payload={kind:'contractComplete',to:record.data.identity.email,variables:{clientId:record.clientId,submissionId:row.id,recipientName:record.data.identity.name,providerAcceptance:true}};
   await mail.enqueue(env,'provider-accept-'+row.id,payload.kind,payload.to,payload.variables);
   await env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET payload=?1,expires_at=?2,next_attempt_at=0 WHERE id=?3 AND sent_at IS NULL AND lease_until<=?4').bind(JSON.stringify(payload),Math.min(row.offer_expires_at,now()+DAY),'provider-accept-'+row.id,now()).run();
   return {ok:true,pendingEmail:true};
  }
  const at=now();
  const claimed=await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='provider_acceptance_sending',provider_approved_at=?1,provider_approved_by=?2 WHERE id=?3 AND contract_state='provider_pending' AND offer_expires_at>?1 AND offer_withdrawn_at IS NULL RETURNING id").bind(at,owner,row.id).first();
  if(!claimed)fail('offer_no_longer_available',410);
  try{
   record.providerApproval={at,by:owner,guardianAuthorityConfirmed:record.data.minor?true:null};
   record.evidence={...record.evidence,providerApprovalAt:at,providerApprovalBy:owner};
   const bytes=await pdf({env,origin,kind:'contract',snapshot:record.snapshot,data:record.data,createdAt:record.createdAt,submissionId:record.id,approvals:record.approvals||[],providerApproval:record.providerApproval});
   const key='submissions/'+row.id+'/Contract-Final.pdf',manifest=await getJSON(env,row.manifest_key);
   await env.ONBOARDING_FILES.put(key,bytes,{httpMetadata:{contentType:'application/pdf'}});
   const original=manifest.files.find(f=>f.id==='document');
   manifest.files=manifest.files.filter(f=>!['document','contract-final'].includes(f.id));
   if(original)manifest.files.unshift({...original,id:'submitted-offer',name:original.name.replace(/Contract/g,'Offer')});
   manifest.files.unshift({id:'contract-final',name:record.data.identity.name.replace(/[^\p{L}\p{N} -]/gu,'').replace(/\s+/g,'-')+'-Contract.pdf',key,size:bytes.length,sha256:await hashBytes(bytes)});
   await putJSON(env,'submissions/'+row.id+'/record.json',record);await putJSON(env,row.manifest_key,manifest);
   const state=await env.ONBOARDING_DB.prepare('SELECT contract_state FROM onboarding_submissions WHERE id=?1').bind(row.id).first();
   if(state?.contract_state!=='provider_acceptance_sending')fail('offer_no_longer_available',410);
   await mail.enqueue(env,'provider-accept-'+row.id,'contractComplete',record.data.identity.email,{clientId:record.clientId,submissionId:row.id,recipientName:record.data.identity.name,providerAcceptance:true});
   return {ok:true,pendingEmail:true};
  }catch(error){
   await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='provider_pending',provider_approved_at=NULL,provider_approved_by=NULL WHERE id=?1 AND contract_state='provider_acceptance_sending' AND NOT EXISTS(SELECT 1 FROM onboarding_mail WHERE id=?2)").bind(row.id,'provider-accept-'+row.id).run();
   throw error;
  }
 }
 async function withdraw(env,row){
  const saved=await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='offer_withdrawn',offer_withdrawn_at=?1 WHERE id=?2 AND kind='contract' AND current=1 AND contract_state IN ('provider_pending','guardian_pending','provider_acceptance_sending') RETURNING client_id").bind(now(),row.id).first();
  if(!saved)fail('offer_no_longer_available',409);
  await env.ONBOARDING_DB.batch([
   env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE client_id=?1 AND kind='guardian' AND status='active'").bind(saved.client_id),
   env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL WHERE id=?2 AND sent_at IS NULL').bind(now(),'provider-accept-'+row.id)
  ]);
  await recordEvent(env,{clientId:saved.client_id,subjectId:row.id,kind:'offer_withdrawn',actor:'Client',at:now(),detail:'Offer withdrawn free of charge before acceptance.',key:'offer-withdrawn:'+row.id});
  return {ok:true,withdrawn:true};
 }
 async function expire(env){
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='offer_expired' WHERE contract_state IN ('provider_pending','guardian_pending','provider_acceptance_sending') AND offer_expires_at IS NOT NULL AND offer_expires_at<=?1").bind(now()).run();
 }
 return {accept,withdraw,expire};
}
