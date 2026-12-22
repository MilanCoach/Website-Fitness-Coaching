import {paymentExemption} from './payment-exemptions.js';
import {normalizeLanguage} from '../assets/i18n/core.js';
import {followupStatement} from './cancellation-followups.js';
import {createReferrals} from './referrals.js';
import {cancellationPlan,isoDate} from '../assets/coaching/billing-rules.js';
import {stripeMode} from './billing-stripe.js';
import {validPersonName} from '../assets/onboarding/validation.js';
import {clean,validEmail,fail,hash,tokenOK,json,random} from './onboarding-core.js';
import {recordEvent} from './onboarding-events.js';
export function createCancellations({now=()=>Date.now(),mail,payments}){
 const today=()=>new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
 async function receive(env,input,origin){
  if(!tokenOK(input.attempt))fail('invalid_request');
  const requestHash=await hash(input.attempt),prior=await env.ONBOARDING_DB.prepare('SELECT id,statement,received_at,calculated_end FROM coaching_cancellations WHERE request_hash=?1').bind(requestHash).first();
  if(prior)return {ok:true,id:prior.id,statement:prior.statement,receivedAt:prior.received_at,endDate:null};
  const name=clean(input.name||'',200),email=clean(input.email||'',254).toLowerCase(),reference=clean(input.reference||'',300),type=input.type||'ordinary',reason=clean(input.reason||'',4000),requestedDate=type==='withdrawal'?null:input.endDate||null;
  if(!validPersonName(name)||!validEmail(email)||!reference||!['ordinary','extraordinary','withdrawal'].includes(type)||requestedDate&&!isoDate(requestedDate)||type==='extraordinary'&&!reason)fail('invalid_cancellation');
  let matched=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND lower(email)=?2 AND kind='contract' AND current=1").bind(reference,email).first();
  if(!matched){const candidates=(await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE lower(email)=?1 AND kind='contract' AND current=1 LIMIT 2").bind(email).all()).results||[];if(candidates.length===1)matched=candidates[0];}
  if(matched&&matched.name.normalize('NFKC').toLowerCase()!==name.normalize('NFKC').toLowerCase())matched=null;
  const id=crypto.randomUUID(),receivedAt=now(),withdrawal=type==='withdrawal',statement=[
   (withdrawal?'Withdrawal':'Cancellation')+' submitted using the “'+(withdrawal?'Withdraw now':'Cancel now')+'” button.',
   'Confirmation reference: '+id,'Received: '+new Date(receivedAt).toISOString(),'Name: '+name,'Email: '+email,
   'Contract reference or description: '+reference,'Notice: '+(withdrawal?'Withdrawal':type==='extraordinary'?'Extraordinary cancellation':'Ordinary cancellation'),
   reason?'Reason: '+reason:null,input.noResumption?'The client confirms no coaching will resume after an agreed pause.':null,'Requested end: '+(withdrawal?'Withdrawal from the contract':requestedDate||'Earliest possible date'),
   'Your notice has been received at the time shown above. Any identity confirmation or review does not change that receipt time.',
   withdrawal?'Milan will review the withdrawal and any refund for services already delivered.':'Identity is checked through the registered email before automatic changes to billing or access.',
   'No fee is charged for receiving or processing this notice.'
  ].filter(Boolean).join('\n');
  let calculatedEnd=null;
  if(matched&&type==='ordinary')try{
   const object=await env.ONBOARDING_FILES.get(`submissions/${matched.id}/record.json`),record=object?await object.json():null;
   if(record){const pauses=input.noResumption?(await env.ONBOARDING_DB.prepare("SELECT start_date,end_date,state FROM billing_pauses WHERE client_id=?1 AND mode=?2 AND contract_id=?3 AND state<>'cancelled'").bind(matched.client_id,stripeMode(env),matched.id).all()).results.map(item=>({start:item.start_date,end:item.end_date,state:item.state})):[];calculatedEnd=cancellationPlan({offer:record.snapshot.offer||{},coachingStart:record.snapshot.startDate,receivedDate:today(),requestedDate:requestedDate||undefined,pauses}).endDate;}
  }catch{}
  // Send an identified contract's end date only to its registered address.
  const emailStatement=statement+(calculatedEnd?'\nContractual end calculated from the original receipt time: '+calculatedEnd+'.':'');
  const verification=matched?random():null,jobs=[{id:'cancel-receipt-'+id,kind:withdrawal?'withdrawalReceived':'cancellationReceived',to:email,variables:{language:normalizeLanguage(input.language),statement:emailStatement,recipientName:name}},{id:'cancel-owner-'+id,kind:'cancellationOwner',to:env.MAIL_TO,variables:{actionUrl:origin+'/admin'}}];
  if(verification)jobs.push({id:'cancel-identity-'+id,kind:'cancellationIdentity',to:matched.email,variables:{language:normalizeLanguage(input.language),actionUrl:origin+'/cancel#verify='+verification}});
  await env.ONBOARDING_DB.batch([
   env.ONBOARDING_DB.prepare('INSERT INTO coaching_cancellations (id,request_hash,client_id,name,email,contract_reference,type,reason,requested_date,received_at,calculated_end,statement,authenticated,no_resumption,contract_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?14,?11,0,?12,?13)').bind(id,requestHash,matched?.client_id||null,name,email,reference,type,reason,requestedDate,receivedAt,statement,input.noResumption===true?1:0,matched?.id||null,calculatedEnd),
   ...(verification?[env.ONBOARDING_DB.prepare('INSERT INTO coaching_cancellation_verifications(request_id,token_hash,expires_at) VALUES (?1,?2,?3)').bind(id,await hash(verification),now()+86400000)]:[]),
   followupStatement(env,{id,requestId:id,clientId:matched?.client_id||null,email,name,reasonKnown:!!reason},now()),
   ...mail.statements(env,jobs)
  ]);
  if(matched)await recordEvent(env,{clientId:matched.client_id,subjectId:id,kind:withdrawal?'withdrawal_received':'cancellation_received',at:receivedAt,actor:name,detail:type,key:'cancellation-received:'+id});
  return {ok:true,id,statement,receivedAt,endDate:null};
 }
 async function verify(env,input,origin){
  if(!tokenOK(input.token))fail('cancellation_verification_unavailable',410);
  const digest=await hash(input.token),row=await env.ONBOARDING_DB.prepare('SELECT c.*,v.expires_at,v.verified_at FROM coaching_cancellations c JOIN coaching_cancellation_verifications v ON v.request_id=c.id WHERE v.token_hash=?1').bind(digest).first();
  if(!row||row.status==='reversed'||row.expires_at<=now())fail('cancellation_verification_unavailable',410);
  if(row.status==='processed')return {ok:true,processed:true,endDate:row.calculated_end,statement:row.statement};
  const lock=await env.ONBOARDING_DB.prepare('UPDATE coaching_cancellation_verifications SET lease_until=?1,verified_at=COALESCE(verified_at,?2) WHERE token_hash=?3 AND lease_until<=?2 RETURNING request_id').bind(now()+120000,now(),digest).first();
  if(!lock)return {ok:true,processing:true};
  try{
   await env.ONBOARDING_DB.prepare('UPDATE coaching_cancellations SET authenticated=1 WHERE id=?1').bind(row.id).run();
   if(row.type!=='ordinary')return {ok:true,verified:true,reviewRequired:true,statement:row.statement};
   const {row:contract,record}=await contractFor(env,row,row.client_id);
   if(contract.id!==row.contract_id||contract.email.toLowerCase()!==row.email)fail('contract_not_found',404);
   const receivedDate=new Date(row.received_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}),account=await env.ONBOARDING_DB.prepare('SELECT customer_id FROM billing_accounts WHERE client_id=?1 AND mode=?2 AND contract_id=?3').bind(row.client_id,stripeMode(env),contract.id).first();
   let endDate,operationId=row.operation_id;
   if(account?.customer_id&&!(await paymentExemption(env,row.client_id)).blocked){
    const actor='Verified client notice '+row.id,existing=operationId?await env.ONBOARDING_DB.prepare('SELECT state,preview FROM billing_operations WHERE id=?1 AND approved_by=?2').bind(operationId,actor).first():null;
    if(existing&&['committing','complete'].includes(existing.state)){const result=await payments.management.confirm(env,{id:operationId},actor);endDate=result.endDate||JSON.parse(existing.preview).cancellation.endDate;}
    else{
     const preview=await payments.management.preview(env,{clientId:row.client_id,kind:'cancel',input:{receivedDate,endDate:row.requested_date||undefined,noResumption:row.no_resumption===1,cancellationRequestId:row.id}},actor);
     operationId=preview.id;await env.ONBOARDING_DB.prepare("UPDATE coaching_cancellations SET operation_id=?1 WHERE id=?2 AND status='received'").bind(operationId,row.id).run();
     await payments.management.confirm(env,{token:preview.token},actor);endDate=preview.preview.cancellation.endDate;
    }
   }else{
    const pauses=row.no_resumption?(await env.ONBOARDING_DB.prepare("SELECT start_date,end_date,state FROM billing_pauses WHERE client_id=?1 AND contract_id=?2 AND mode=?3 AND state<>'cancelled'").bind(row.client_id,contract.id,stripeMode(env)).all()).results.map(item=>({start:item.start_date,end:item.end_date,state:item.state})):[];
    endDate=cancellationPlan({offer:record.snapshot.offer||{},coachingStart:record.snapshot.startDate,receivedDate,requestedDate:row.requested_date||undefined,pauses}).endDate;
   }
   await env.ONBOARDING_DB.batch([
    env.ONBOARDING_DB.prepare("UPDATE coaching_cancellations SET status='processed',calculated_end=?1,processed_at=?2,operation_id=?3 WHERE id=?4 AND status IN ('received','processed')").bind(endDate,now(),operationId||null,row.id),
    ...(endDate<today()?[env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET status='left',updated_at=?1 WHERE id=?2").bind(now(),row.client_id)]:[]),
    followupStatement(env,{id:row.id,requestId:row.id,clientId:row.client_id,email:contract.email,name:row.name,endDate},now())
   ]);
   return {ok:true,processed:true,endDate,statement:row.statement};
  }catch{
   await mail.enqueue(env,'cancel-review-'+row.id,'cancellationOwner',env.MAIL_TO,{actionUrl:origin+'/admin'});
   return {ok:true,verified:true,reviewRequired:true,statement:row.statement};
  }finally{await env.ONBOARDING_DB.prepare('UPDATE coaching_cancellation_verifications SET lease_until=0 WHERE request_id=?1').bind(row.id).run();}
 }
 async function contractFor(env,request,clientId){
  const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE client_id=?1 AND kind='contract' AND current=1").bind(clientId||request.client_id||'').first();
  if(!row)fail('contract_not_found',404);const object=await env.ONBOARDING_FILES.get(`submissions/${row.id}/record.json`);if(!object)fail('contract_not_found',404);return {row,record:await object.json()};
 }
 async function admin(env,action,body,owner){
  if(action==='list')return json({requests:(await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellations ORDER BY received_at DESC LIMIT 200').all()).results||[],followups:(await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellation_followups ORDER BY created_at DESC LIMIT 200').all()).results||[]});
  const request=await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_cancellations WHERE id=?1').bind(body.id||'').first();if(!request)fail('not_found',404);if(request.status==='reversed')fail('request_not_available',410);
  if(action==='preview'){
   if(request.status==='processed')fail('request_not_available',410);const {row,record}=await contractFor(env,request,body.clientId),receivedDate=new Date(request.received_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}),input={receivedDate,endDate:body.endDate||request.requested_date||undefined,noResumption:request.no_resumption===1,extraordinary:request.type==='extraordinary'||request.type==='withdrawal',extraordinaryApproved:body.extraordinaryApproved===true||body.withdrawalApproved===true,assessmentSupplied:body.assessmentSupplied===true,...(request.type==='withdrawal'?{withdrawal:true,assessmentRetentionMinor:Math.round(Number(body.retentionAmount)*100),retentionReason:clean(body.retentionReason||'',2000)}:{}),reason:clean(body.note||request.reason||(request.type==='withdrawal'?'Client withdrawal':''),1000),cancellationRequestId:request.id};
   const account=await env.ONBOARDING_DB.prepare('SELECT customer_id FROM billing_accounts WHERE client_id=?1 AND mode=?2').bind(row.client_id,stripeMode(env)).first(),billing=!!account?.customer_id&&!(await paymentExemption(env,row.client_id)).blocked;let result;
   if(billing)result=await payments.management.preview(env,{clientId:row.client_id,kind:'cancel',input},owner);
   else{
    const plan=cancellationPlan({offer:record.snapshot.offer||{},coachingStart:record.snapshot.startDate,receivedDate,requestedDate:input.endDate,extraordinary:input.extraordinary});if(plan.requiresReview){if(!input.extraordinaryApproved||!input.endDate||!input.reason)fail('extraordinary_review_required');plan.endDate=input.endDate;}
    result={token:random(),preview:{kind:'cancel',cancellation:plan,message:'No Stripe payment authorisation exists. This records the contract ending and blocks new authorisation for this contract.'}};
   }
   await env.ONBOARDING_DB.prepare('UPDATE coaching_cancellations SET client_id=?1,contract_id=?2,approval=?3,approval_hash=?4,approval_expires_at=?5,approval_owner=?6 WHERE id=?7 AND status=?8').bind(row.client_id,row.id,JSON.stringify({billing,preview:result.preview}),await hash(result.token),now()+600000,owner,request.id,'received').run();return json(result);
  }
  if(action==='confirm'){
   if(!tokenOK(body.token)||request.approval_hash!==await hash(body.token)||request.approval_owner!==owner)fail('billing_preview_expired',410);if(request.status==='processed')return json({ok:true,endDate:request.calculated_end});if(request.approval_expires_at<=now())fail('billing_preview_expired',410);
   const approval=JSON.parse(request.approval);let operationId=null;
   if(approval.billing){const operation=await env.ONBOARDING_DB.prepare('SELECT id,input FROM billing_operations WHERE token_hash=?1 AND client_id=?2 AND mode=?3').bind(await hash(body.token),request.client_id,stripeMode(env)).first();if(!operation||JSON.parse(operation.input).cancellationRequestId!==request.id)fail('request_not_available',410);await payments.management.confirm(env,{token:body.token},owner);operationId=operation.id;}
   const endDate=approval.preview.cancellation.endDate;await env.ONBOARDING_DB.batch([env.ONBOARDING_DB.prepare("UPDATE coaching_cancellations SET status='processed',calculated_end=?1,processed_at=?2,operation_id=?3 WHERE id=?4 AND approval_hash=?5 AND status IN ('received','processed')").bind(endDate,now(),operationId,request.id,request.approval_hash),...(!approval.billing?[env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET status=CASE WHEN ?3<?4 THEN 'left' ELSE status END,updated_at=?1 WHERE id=?2").bind(now(),request.client_id,endDate,today())]:[]),followupStatement(env,{id:request.id,requestId:request.id,clientId:request.client_id,email:request.email,name:request.name,endDate},now())]);await recordEvent(env,{clientId:request.client_id,subjectId:request.id,kind:'cancellation_reviewed',at:now(),actor:owner,detail:approval.preview.message,key:'cancellation-reviewed:'+request.id});if(request.type==='withdrawal'){const referrals=createReferrals({now,mail}),person=await referrals.person(env,request.client_id);await referrals.invalidate(env,person.id,'Reviewed withdrawal',owner);}return json({ok:true,endDate});
  }
  return null;
 }
 return {receive,verify,admin};
}
