import {interfaceShell} from './interface-shell.js';
import {clientWebsiteOrigin} from './client-address.js';
import {paymentExemption,exemptionSnapshot,restartBillingSnapshot} from './payment-exemptions.js';
import {normalizeLanguage} from '../assets/i18n/core.js';
import {createCoachingRetention} from './coaching-retention.js';
import {createContractApproval,isOffer} from './contract-approval.js';
import {createCancellationFollowups} from './cancellation-followups.js';
import {createReferrals} from './referrals.js';
import {createClientDeletion} from './client-deletion.js';
import {reviewDocument,reviewEarlierDocuments} from './document-review.js';
import {createApplicants} from './applicants.js';
import {createApplicationInbox} from './application-inbox.js';
import {createEnquiryInbox} from './enquiry-inbox.js';
import {createWhatsAppVerification} from './whatsapp-verification.js';
import {rateHash} from './public-privacy.js';
import {activateReadyClients,notifyDepartures,changeClientStatus} from './client-lifecycle.js';
import {createCoachingPlanner} from './coaching-planner.js';
import {syncStatus,confirmSync} from './coaching-sync.js';
import {createArchiveJobs} from './archive-jobs.js';
import {defaultsEnvironment} from './workspace-defaults.js';
import {syncPage} from './sync-page.js';
import {createBankPayments} from './coaching-bank-payments.js';
import {whatsappMode} from './whatsapp-mode.js';
import {keyedToken} from './onboarding-downloads.js';
import {createBillingRequests} from './coaching-billing-requests.js';
import {createCancellations} from './coaching-cancellations.js';
import {feeAt} from './billing-plan.js';
import {stripeMode} from './billing-stripe.js';
import {accountFor} from './billing-store.js';
import {BillingRuleError} from '../assets/coaching/billing-rules.js';
import {createCheckins} from './coaching-checkins.js';
import {validateCheckIn,WeightError} from '../assets/check-in/schema.js';
import {submissionProofs,verifyTurnstile} from './turnstile.js';
import {createUploadPipeline} from './upload-pipeline.js';
import {sanitizeUpload,validatedAttachment,UPLOAD_MAX_TOTAL} from './uploads/sanitize.js';
import { CLIENT_FIELDS, MAX_FILES, MAX_FILE_BYTES, FILE_TYPES, ageOn } from '../assets/onboarding/schema.js';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { loginAdmin,keepAdmin,logoutAdmin,sessionToken } from './onboarding-session.js';
import { createDownloads } from './onboarding-downloads.js';
import { createReplacements,archiveDigest } from './onboarding-replacements.js';
import { listClients } from './onboarding-clients.js';
import { recordEvent } from './onboarding-events.js';
import { secureAttachment,attachmentDownloadAllowed } from './onboarding-uploads.js';
import { makePDF } from './onboarding-pdf.js';
import {validPersonName} from '../assets/onboarding/validation.js';
import { createIntakeMail } from './onboarding-mail.js';
import { createIntakePayments } from './onboarding-payment.js';
import { DAY, IntakeError, fail, json, allowedTestEmail, random, hash, hashBytes, validEmail, clean, tokenOK, boundedBytes, readJSON, adminIdentity, services, readiness, snapshot, validateContract, validateAnswers, validateIdentity, secretMatches } from './onboarding-core.js';

const binaryHeaders=(name,mime='application/octet-stream')=>({'Content-Type':mime,'Content-Disposition':`attachment; filename="${name.replace(/[^\x20-\x7e]|["\\/]/g,'_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
const safeName=value=>clean(value,180).replace(/[\\/<>:"|?*\x00-\x1f]/g,'_').replace(/^\.+/,'').trim()||'attachment';
const shortName=identity=>identity.name.normalize('NFKD').replace(/[^a-zA-Z0-9 -]/g,'').trim().replace(/\s+/g,'-').slice(0,70)||'Client';
const pageHeaders={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src 'self' blob: https://challenges.cloudflare.com; style-src 'self'; font-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://checkout.stripe.com"};
export function createOnboarding({now=()=>Date.now(),fetch=globalThis.fetch,pdf=makePDF,turnstileVerify=verifyTurnstile,sanitize=sanitizeUpload,stripeFactory,cancelCall}={}){
 const mail=createIntakeMail({now,fetch}),followups=createCancellationFollowups({now,mail}),referrals=createReferrals({now,mail}),payments=createIntakePayments({now,fetch,mail,...(stripeFactory?{client:stripeFactory}:{})});
 const clientDeletion=createClientDeletion({now});
 const retention=createCoachingRetention({now,clientDeletion});
 const getJSON=async(env,key)=>{const object=await env.ONBOARDING_FILES.get(key);if(!object)fail('document_not_available',404);return object.json();};
 const putJSON=async(env,key,value,{syncChanged=true}={})=>{await env.ONBOARDING_FILES.put(key,JSON.stringify(value),{httpMetadata:{contentType:'application/json'}});const match=/^submissions\/([^/]+)\/(?:record|manifest)\.json$/.exec(key);if(syncChanged&&match)await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET sync_revision=sync_revision+1 WHERE id=?1').bind(match[1]).run();};
 const contractApproval=createContractApproval({now,pdf,getJSON,putJSON,mail});
 const archiveJobs=createArchiveJobs({now});
 const planner=createCoachingPlanner({now,mail,fetch}),applicants=createApplicants({now}),whatsapp=createWhatsAppVerification({now,fetch});
 const applications=createApplicationInbox({now}),enquiries=createEnquiryInbox({now});
 const proofs=submissionProofs({now,fetch,verify:turnstileVerify}),uploader=createUploadPipeline({now,proofs,sanitize});
 const bankPayments=createBankPayments({now,mail,getJSON}),downloads=createDownloads({now,fetch,getJSON}),cancellations=createCancellations({now,mail,payments}),billingRequests=createBillingRequests({now,mail,payments});
 const replacements=createReplacements({now,getJSON,contractRecord:currentContactRecord,issue});
 const checkins=createCheckins({now,fetch,issue,contractRecord:currentContactRecord,getJSON,mail,checkinService:planner.checkinService});
 async function active(env,token,kind){
  if(!tokenOK(token))fail('invitation_unavailable',410);
  let invite=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_invites WHERE token_hash=?1').bind(await hash(token)).first();
  if(!invite&&token.startsWith('c1e7c1e7c1e7c1e7'))invite=await env.ONBOARDING_DB.prepare('SELECT i.* FROM onboarding_invites i JOIN planner_checkin_access a ON a.invite_id=i.id WHERE a.token_hash=?1 AND a.expires_at>?2').bind(await hash(token),now()).first();
  const appAccess=token.startsWith('c1e7c1e7c1e7c1e7')&&invite?.kind==='checkin'&&['active','expired'].includes(invite?.status);
  if(!invite||!appAccess&&(invite.status!=='active'||invite.expires_at<=now())||(kind&&invite.kind!==kind))fail('invitation_unavailable',410);
  return {...invite,appAccess};
 }
 async function issue(env,{kind='contract',name,email,startDate,parent,approvedBy,origin,clientId,offer,snapshot:givenSnapshot,extra={},deliveryChannel='email',occurrenceKey=null,scheduleContext=null,personalMessage='',paymentExempt=null}){
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='expired',draft_key=NULL WHERE status='active' AND expires_at<=?1").bind(now()).run();
  if(!['email','whatsapp','whatsapp_manual'].includes(deliveryChannel)||kind!=='checkin'&&deliveryChannel!=='email')fail('invalid_delivery_channel');
  if(!validEmail(email))fail('invalid_email',400,'email');if(!allowedTestEmail(env,email))fail('test_recipient_not_allowed',400);name=clean(name||'',200);if(!name)fail('name_required');
  const previous=occurrenceKey?await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_invites WHERE occurrence_key=?1').bind(occurrenceKey).first():null;if(previous&&(previous.status!=='active'||previous.expires_at<=now()))return {id:previous.id,clientId:previous.client_id,alreadySent:true};if(previous){deliveryChannel=previous.delivery_channel;givenSnapshot=JSON.parse(previous.snapshot);name=previous.name;email=previous.email;}
  const id=previous?.id||crypto.randomUUID(),token=deliveryChannel==='whatsapp_manual'?await keyedToken(env,'manual-invitation:'+id):occurrenceKey?await keyedToken(env,'scheduled-invitation:'+id):random(),snap=givenSnapshot||await snapshot(env,startDate,approvedBy,now(),offer);
  if(kind==='contract'&&!clientId){const existing=await env.ONBOARDING_DB.prepare('SELECT id FROM coaching_clients WHERE lower(email)=?1 LIMIT 1').bind(email.toLowerCase()).first();if(existing)fail('existing_client_use_profile',409);}
  const invite={id,clientId:clientId||crypto.randomUUID(),kind,email:email.toLowerCase(),name,createdAt:previous?.created_at||now(),expiresAt:previous?.expires_at||now()+7*DAY};
  const stored={...snap,...extra,personalMessage:clean(personalMessage||'',4000)};
  if(kind==='contract')await env.ONBOARDING_DB.prepare("INSERT INTO coaching_clients (id,name,email,created_at,updated_at) VALUES (?1,?2,?3,?4,?4) ON CONFLICT(id) DO UPDATE SET name=excluded.name,email=excluded.email,updated_at=excluded.updated_at").bind(invite.clientId,name,invite.email,now()).run();
  if(kind==='contract'&&typeof paymentExempt==='boolean'&&(paymentExempt||(await paymentExemption(env,invite.clientId)).blocked))await payments.exemptions.update(env,{clientId:invite.clientId,enabled:paymentExempt},approvedBy);
  if(!previous){const created=await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_invites (id,client_id,kind,token_hash,draft_key,email,name,snapshot,created_at,expires_at,approved_by,parent_id,occurrence_key,delivery_channel,share_key) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15 WHERE (?16 IS NULL OR EXISTS (SELECT 1 FROM coaching_clients WHERE id=?2 AND checkin_schedule_enabled=1 AND checkin_schedule_id=?16 AND checkin_schedule_lease_id=?17 AND checkin_schedule_lease_until>?9)) ON CONFLICT DO NOTHING RETURNING id').bind(id,invite.clientId,kind,await hash(token),random(),invite.email,name,JSON.stringify(stored),invite.createdAt,invite.expiresAt,approvedBy,parent||null,occurrenceKey,deliveryChannel,deliveryChannel==='whatsapp_manual'?'manual-v1':null,scheduleContext?.id||null,scheduleContext?.lease||null).first();if(!created){if(occurrenceKey&&await env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_invites WHERE occurrence_key=?1').bind(occurrenceKey).first())return issue(env,{kind,name,email,startDate,parent,approvedBy,origin,clientId,offer,snapshot:givenSnapshot,extra,deliveryChannel,occurrenceKey,scheduleContext,personalMessage});if(scheduleContext)fail('checkin_schedule_changed',409);fail('invitation_already_active',409);}}else if(await hash(token)!==previous.token_hash)fail('invitation_needs_reissue',409);
  const actionUrl=clientWebsiteOrigin(env,origin)+(kind==='checkin'?'/check-in':'/onboarding/'+kind)+'#token='+token;
  await env.ONBOARDING_DB.prepare('UPDATE onboarding_invites SET delivery_channel=?1,share_key=?2 WHERE id=?3').bind(deliveryChannel,deliveryChannel==='whatsapp_manual'?'manual-v1':null,id).run();
  if(kind==='checkin'&&deliveryChannel==='whatsapp_manual'){await mail.enqueue(env,'manual-checkin-'+id,'manualMessageReady',env.MAIL_TO,{actionUrl:origin+'/admin#view=client&id='+invite.clientId+'&tab=checkins'});}else if(kind==='checkin'&&deliveryChannel==='whatsapp'){const {record}=await currentContactRecord(env,invite.clientId);await checkins.enqueueWhatsApp(env,invite,actionUrl,stored.checkinWeek,record.data.identity.whatsappPhone||record.data.identity.phone);}else if(kind!=='checkin')await mail.enqueue(env,'invite-'+id,kind==='contract'?'contractInvitation':kind==='guardian'?'guardianInvitation':'questionnaireInvitation',invite.email,{actionUrl,personalMessage:stored.personalMessage,weekText:stored.checkinWeek?stored.checkinWeek.start+' – '+stored.checkinWeek.end:''});
  await recordEvent(env,{clientId:invite.clientId,subjectId:id,kind:'invitation_issued',at:now(),actor:approvedBy,detail:kind,key:'issued:'+id});
  if(!occurrenceKey)await reviewEarlierDocuments(env,invite.clientId,kind,approvedBy,now());
  return deliveryChannel==='whatsapp_manual'?{...invite,manualDelivery:await checkins.manualMessage(env,id,origin)}:invite;
 }
 async function contractRecord(env,clientId){
  const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE client_id=?1 AND kind='contract' AND current=1 ORDER BY created_at DESC LIMIT 1").bind(clientId).first();
  if(!row)fail('contract_required',409);
  return {row,record:await getJSON(env,`submissions/${row.id}/record.json`)};
 }
 async function currentContactRecord(env,clientId){const result=await contractRecord(env,clientId),client=await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients WHERE id=?1').bind(clientId).first();if(client?.contact_revision){result.record=structuredClone(result.record);Object.assign(result.record.data.identity,{name:client.name,email:client.email,phone:client.whatsapp_phone||'',whatsappPhone:client.whatsapp_phone||'',whatsappSame:true});}return result;}
 async function view(env,invite){
  const snap=invite.kind==='contract'?await exemptionSnapshot(env,invite.client_id,JSON.parse(invite.snapshot)):JSON.parse(invite.snapshot),result={kind:invite.kind,inviteId:invite.id,name:invite.name,email:invite.email,expiresAt:invite.expires_at,draftKey:invite.draft_key,snapshot:snap,serverNow:now(),paymentExemption:await paymentExemption(env,invite.client_id)};
  if(invite.kind==='contract'&&snap.invitedPhone)result.identity={phone:snap.invitedPhone,whatsappPhone:snap.invitedPhone,whatsappSame:true};
  if(['questionnaire','checkin'].includes(invite.kind)){
   const {row,record}=await currentContactRecord(env,invite.client_id);
   if(!row.contract_state.startsWith('complete'))fail('guardian_approval_pending',409);
   result.identity=record.data.identity;result.permissions=record.data.consents;const client=await env.ONBOARDING_DB.prepare('SELECT preferred_channel FROM coaching_clients WHERE id=?1').bind(invite.client_id).first();result.preferredChannel=client?.preferred_channel?.startsWith('whatsapp')?'whatsapp':'email';
  }
  if(invite.kind==='checkin'){result.loggedTraining=await planner.training.period(env,invite.client_id,snap.checkinWeek.start,snap.checkinWeek.end);Object.assign(result,await planner.checkinService.context(env,invite));}
  if(invite.kind==='guardian'){
   const {record}=await contractRecord(env,invite.client_id);
   result.client=record.data.identity;result.consents=record.data.consents;
   result.second=!!snap.secondGuardian;
  }
  if(['contract','questionnaire'].includes(invite.kind)){
   const attribution=await referrals.attribution(env,invite.client_id);
   result.referral={saved:!!attribution,confirmed:!!attribution?.confirmed};
   if(invite.kind==='questionnaire')result.referral.share=await referrals.code(env,invite.client_id);
  }
  return result;
 }
 async function receiptRow(env,receipt){return (await downloads.resolve(env,receipt,{verified:true})).row;}
 async function download(env,row,fileId,owner=false,inline=false){
  if(!owner&&row.kind==='questionnaire')fail('app_authentication_required',403);
  const manifest=await getJSON(env,row.manifest_key),file=manifest.files.find(f=>f.id===fileId&&(owner||!f.ownerOnly));
  if(!file||!owner&&file.id==='contract-final'&&!row.contract_state.startsWith('complete'))fail('document_not_available',404);
  const source=await env.ONBOARDING_FILES.get(file.key);if(!source)fail('document_not_available',404);
  const secured=await secureAttachment(env,file,source,fetch);if(secured.changed)await putJSON(env,row.manifest_key,manifest);
  const headers=binaryHeaders(file.originalName||file.name,file.mime||(file.name.endsWith('.pdf')?'application/pdf':'application/octet-stream'));
  if(inline&&owner&&file.name.endsWith('.pdf'))headers['Content-Disposition']=headers['Content-Disposition'].replace(/^attachment/,'inline');
  return new Response(secured.object.body,{headers});
 }
 const manifestPublic=manifest=>({...manifest,files:manifest.files.filter(f=>!f.ownerOnly).map(({key,...f})=>f)});
 async function upload(request,env){
  const invite=await active(env,request.headers.get('X-Invitation-Token'));if(!['questionnaire','checkin'].includes(invite.kind))fail('upload_not_allowed',403);const {record}=await contractRecord(env,invite.client_id);
  return uploader.upload(request,env,{invite,permissions:record.data.consents,action:invite.kind==='checkin'?'checkin':'onboarding'});
 }
 async function submit(env,body,origin){
  const attempt=body.attempt;if(!tokenOK(attempt))fail('invalid_submission_key');
  const invite=await active(env,body.token),proof=await proofs.validate(env,{proof:body.proof,inviteId:invite.id,attempt,action:invite.kind==='checkin'?'checkin':'onboarding'});
  if(invite.kind==='guardian')return approveGuardian(env,invite,body,origin,proof);
  const snap=invite.kind==='contract'?await exemptionSnapshot(env,invite.client_id,JSON.parse(invite.snapshot)):JSON.parse(invite.snapshot);
  if(invite.kind==='contract'){const exemption=await paymentExemption(env,invite.client_id);if((body.paymentExemptionVersion??0)!==exemption.version)fail('payment_exemption_changed_reload',409);}
  let data,attachments=[];
  if(invite.kind==='contract'){if(body.paymentMethodPreference==='bank_transfer')fail('bank_transfer_not_available',409);if(isOffer(snap)&&await referrals.attribution(env,invite.client_id)&&body.referralConfirmed!==true)fail('referral_confirmation_required',400);data=validateContract(body,invite.email,now(),snap.startDate,snap.consents,snap.sepaExceptionReason,snap.paymentExempt===true);}
  else{
   const {row,record}=await currentContactRecord(env,invite.client_id);
   if(!row.contract_state.startsWith('complete'))fail('guardian_approval_pending',409);
   if(body.accurate!==true)fail('accuracy_confirmation_required');
   const identity=validateIdentity(body.identity||record.data.identity,invite.email,now());
   if(identity.birthDate!==record.data.identity.birthDate)fail('contact_coach_to_change_birth_date',400,'birthDate');

   if(invite.kind==='checkin'){if(!record.data.consents.health)fail('health_consent_required',403);data={identity,checkin:{...(snap.checkinQuestions?await planner.checkinService.prepareSubmission(env,invite,body.checkin):validateCheckIn(body.checkin,snap.checkinWeek)),loggedTraining:await planner.training.period(env,invite.client_id,snap.checkinWeek.start,snap.checkinWeek.end)},accurate:true,consents:record.data.consents};}else{const answers=validateAnswers(body.answers,record.data.consents,snap.questionnaireSections);if(snap.questionnaireSections?.some(section=>section.id==='starting'))answers.age=ageOn(identity.birthDate,now());data={identity,answers,accurate:true,consents:record.data.consents};}
   if(!Array.isArray(body.attachments)||body.attachments.length>MAX_FILES)fail('too_many_files');
   if(body.attachments.length&&!record.data.consents.media)fail('media_consent_required',403);
   const seen=new Set();
   for(const meta of body.attachments){
    if(!Number.isInteger(meta.slot)||seen.has(meta.slot))fail('invalid_attachment');seen.add(meta.slot);
    const stored=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_uploads WHERE invite_id=?1 AND attempt_hash=?2 AND slot=?3 AND expires_at>?4').bind(invite.id,await hash(attempt),meta.slot,now()).first();
    if(!stored)fail('attachment_upload_required',409);if(!stored.sanitized||!stored.sanitizer_version)fail('file_sanitization_required',423);
    attachments.push({...stored,description:clean(meta.description||'',1000)});
   }
  }
  if(attachments.reduce((sum,file)=>sum+(file.source_size||file.size),0)>UPLOAD_MAX_TOTAL)fail('total_upload_limit',413);
  const lease=await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET request_id=?1,lease_until=?2 WHERE id=?3 AND status IN ('active','expired') AND (expires_at>?4 OR ?5=1) AND lease_until<=?4 RETURNING id").bind(await hash(attempt),now()+120000,invite.id,now(),invite.appAccess?1:0).first();
  if(!lease)fail('submission_in_progress',409);
  const id=crypto.randomUUID(),receipt=random(),prefix=`submissions/${id}/`,createdAt=now();
  const interfaceLanguage=normalizeLanguage(body.language,data.identity.coachingLanguage);
  const record={id,clientId:invite.client_id,interfaceLanguage,kind:invite.kind,snapshot:snap,data,createdAt,approvals:[],evidence:{invitationId:invite.id,invitedEmail:invite.email,providerApprovalAt:isOffer(snap)?null:snap.approvedAt,contractHash:snap.hash,acceptanceMethod:snap.paymentExempt?'unchecked boxes selected by client; payment-exempt coaching offer':'unchecked boxes selected by client; final payment-obligation button',consentVersion:snap.version}};
  const files=[];
  try{
   for(let i=0;i<attachments.length;i++){
    const a=attachments[i],object=await env.ONBOARDING_FILES.get(a.object_key);if(!object)fail('attachment_upload_required',409);
    const key=prefix+`attachments/${i+1}-${safeName(a.name)}`;await env.ONBOARDING_FILES.put(key,object.body,{httpMetadata:{contentType:a.mime}});
    files.push({id:`attachment-${i}`,name:a.name,key,size:a.size,description:a.description,sha256:a.checksum,scanState:a.scan_state,sanitized:!!a.sanitized,sanitizerVersion:a.sanitizer_version,mime:a.mime,originalName:a.original_name,width:a.width,height:a.height});
   }
   if(invite.kind==='checkin'&&data.checkin._attachments){
    for(const a of data.checkin._attachments){const object=await env.ONBOARDING_FILES.get(a.objectKey);if(!object)fail('attachment_upload_required',409);const key=prefix+'attachments/'+a.id+'-'+safeName(a.originalName);await env.ONBOARDING_FILES.put(key,object.body,{httpMetadata:{contentType:a.mime}});const basic=a.metadata?.validationVersion==='app-files-1';files.push({id:'attachment-'+a.id,name:a.name,originalName:a.originalName,key,mime:a.mime,size:a.size,sha256:a.sha256,description:a.description,scanState:basic?'validated':'clean',sanitized:true,sanitizerVersion:basic?'app-files-1':'shared-nutrition-v1',section:a.section,group:a.group,duration:a.duration,metadata:a.metadata});}
    delete data.checkin._attachments;
   }
   const documentName=shortName(data.identity)+'-'+(invite.kind==='contract'?(isOffer(snap)?'Submitted-Offer':'Contract'):invite.kind==='checkin'?'Check-in-'+snap.checkinWeek.start:'Questionnaire')+'.pdf';
   const pdfBytes=await pdf({env,origin,kind:invite.kind,snapshot:snap,data,createdAt,submissionId:id,attachments});
   const pdfKey=prefix+documentName;await env.ONBOARDING_FILES.put(pdfKey,pdfBytes,{httpMetadata:{contentType:'application/pdf'}});
   files.unshift({id:'document',name:documentName,key:pdfKey,size:pdfBytes.length,sha256:await hashBytes(pdfBytes)});
   await putJSON(env,prefix+'record.json',record);
   files.push({id:'record',name:'record.json',key:prefix+'record.json',ownerOnly:true,size:new TextEncoder().encode(JSON.stringify(record)).length,sha256:await hashBytes(new TextEncoder().encode(JSON.stringify(record)))});
   const manifest={id,clientId:invite.client_id,clientName:data.identity.name,kind:invite.kind,createdAt,files};
   await putJSON(env,prefix+'manifest.json',manifest);
   const result={ok:true,receipt,receiptExpiresAt:now()+7*DAY,kind:invite.kind,guardianPending:!!data.minor,providerPending:invite.kind==='contract'&&isOffer(snap),paymentRoute:data.paymentRoute||null};
   await putJSON(env,prefix+'result.json',result);

   const states=await env.ONBOARDING_DB.batch([
    env.ONBOARDING_DB.prepare("INSERT INTO onboarding_submissions (id,invite_id,client_id,kind,name,email,created_at,manifest_key,receipt_hash,receipt_expires_at,request_hash,result_key,payment_route,contract_state) SELECT ?1,id,client_id,kind,?2,email,?3,?4,?5,?6,?7,?8,?9,?10 FROM onboarding_invites WHERE id=?11 AND status IN ('active','expired') AND request_id=?12 AND (expires_at>?13 OR ?14=1) RETURNING id").bind(id,data.identity.name,createdAt,prefix+'manifest.json',await hash(receipt),now()+7*DAY,await hash(body.token+attempt),prefix+'result.json',data.paymentRoute||null,data.minor?'guardian_pending':invite.kind==='contract'&&isOffer(snap)?'provider_pending':'complete',invite.id,await hash(attempt),now(),invite.appAccess?1:0),
    ...(invite.kind==='checkin'?[env.ONBOARDING_DB.prepare('INSERT INTO coaching_checkins (submission_id,client_id,week_start,week_end,average_kg,weights,created_at) SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?1)').bind(id,invite.client_id,snap.checkinWeek.start,snap.checkinWeek.end,data.checkin.averageKg,JSON.stringify(data.checkin.weights),createdAt),env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET preferred_channel=?1,updated_at=?2 WHERE id=?3 AND EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?4)').bind(data.checkin.preferredChannel,now(),invite.client_id,id)]:[]),
    env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='submitted',submission_id=?1,draft_key=NULL,lease_until=0 WHERE id=?2 AND EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?1) RETURNING id").bind(id,invite.id),
    env.ONBOARDING_DB.prepare('UPDATE coaching_submission_proofs SET used_at=?1 WHERE id=?2 AND EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?3)').bind(now(),proof.id,id)
   ]);
   if(!states[0].results?.length)fail('invitation_unavailable',410);
   await env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET name=?1,email=?2,whatsapp_phone=?3,language=?4,updated_at=?5,whatsapp_verified_at=CASE WHEN whatsapp_verified_phone=?3 THEN whatsapp_verified_at ELSE NULL END,whatsapp_verified_phone=CASE WHEN whatsapp_verified_phone=?3 THEN whatsapp_verified_phone ELSE NULL END WHERE id=?6').bind(data.identity.name,data.identity.email,data.identity.whatsappPhone||data.identity.phone,interfaceLanguage,now(),invite.client_id).run();
   if(invite.kind==='contract'&&!isOffer(snap)){
    await referrals.confirmPending(env,invite.client_id);
    await env.ONBOARDING_DB.prepare("INSERT INTO planner_profiles(client_id,enabled,preferences,guides,updated_at,updated_by) VALUES (?1,1,?2,'{}',?3,'Contract signed') ON CONFLICT(client_id) DO NOTHING").bind(invite.client_id,JSON.stringify({language:interfaceLanguage,massUnit:'g',weightUnit:'kg',theme:'system'}),now()).run();
    try{await planner.auth.ensureEnrolment(env,invite.client_id,origin);}catch{console.error('Portal setup invitation deferred');}
   }
   if(invite.kind==='contract')await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET payment_method=?1,offer_expires_at=?3 WHERE id=?2').bind(data.paymentMethodPreference,id,isOffer(snap)?createdAt+7*DAY:null).run();
   if(invite.kind==='contract'&&snap.paymentExempt)await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET payment_status='exempt' WHERE id=?1").bind(id).run();
   if(invite.kind==='contract'&&data.paymentRoute==='bank_transfer')await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET payment_status='bank_transfer_pending',payment_method='bank_transfer' WHERE id=?1").bind(id).run();
   if(body.language!==undefined)await env.ONBOARDING_DB.prepare("UPDATE planner_profiles SET preferences=json_set(preferences,'$.language',?1),updated_at=?2 WHERE client_id=?3").bind(interfaceLanguage,now(),invite.client_id).run();
   await activateReadyClients(env,now(),invite.client_id);
   if(data.minor)await ensureGuardianInvitation(env,record,origin);
   await notifySubmission(env,record,result,origin);
   for(const a of attachments){await env.ONBOARDING_FILES.delete(a.object_key);}
   await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_uploads WHERE invite_id=?1 AND attempt_hash=?2').bind(invite.id,await hash(attempt)).run();
   return json(result,201);
  }catch(error){

   const committed=await env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_submissions WHERE id=?1').bind(id).first();
   if(!committed){for(const f of files)await env.ONBOARDING_FILES.delete(f.key);await env.ONBOARDING_FILES.delete([prefix+'record.json',prefix+'manifest.json',prefix+'result.json']);}
   await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET lease_until=0 WHERE id=?1 AND status='active' AND request_id=?2").bind(invite.id,await hash(attempt)).run();
   if(committed)return json(await getJSON(env,prefix+'result.json'),201);
   throw error;
  }
 }
 async function deliveryIdentity(env,record){const identity=record.kind==='guardian'?record.approval:record.data.identity;if(record.kind==='guardian')return identity;const client=await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients WHERE id=?1').bind(record.clientId).first();return client?.contact_revision?{...identity,name:client.name,email:client.email,phone:client.whatsapp_phone||'',whatsappPhone:client.whatsapp_phone||''}:identity;}
 async function notifySubmission(env,record,result,origin){
  const guardian=record.kind==='guardian',identity=await deliveryIdentity(env,record),phone=identity.whatsappPhone||identity.phone;
  await downloads.issue(env,{submissionId:record.id,email:identity.email,phone,scope:'direct',token:result.receipt,revoke:false});
  await recordEvent(env,{clientId:record.clientId,subjectId:record.id,kind:'document_submitted',at:guardian?record.approval.at:record.createdAt,detail:record.kind,key:'submitted:'+record.id});
  if(record.kind==='checkin')return;
  const jobs=[{id:'owner-'+record.id,kind:'submissionOwner',to:env.MAIL_TO,variables:{}}];
  if(record.kind==='questionnaire')jobs.push({id:'client-'+record.id,kind:'questionnaireComplete',to:identity.email,variables:{clientId:record.clientId,recipientName:identity.name}});
  if(record.kind==='contract'&&!isOffer(record.snapshot)&&!result.guardianPending)jobs.push({id:'client-'+record.id,kind:'contractComplete',to:identity.email,variables:{clientId:record.clientId,submissionId:record.id,recipientName:identity.name}});
  await mail.enqueueGroup(env,jobs);
 }
 async function ensureGuardianInvitation(env,record,origin){
  const existing=await env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_invites WHERE client_id=?1 AND kind='guardian' AND parent_id=?2 LIMIT 1").bind(record.clientId,record.id).first();if(existing)return;
  await issue(env,{kind:'guardian',name:record.data.identity.guardianName,email:record.data.identity.guardianEmail,parent:record.id,clientId:record.clientId,snapshot:record.snapshot,approvedBy:record.snapshot.preparedBy||record.snapshot.approvedBy,origin});
 }
 async function approveGuardian(env,invite,body,origin,proof){
  if(body.approve!==true||body.authorityConfirmed!==true)fail('guardian_approval_required');
  const name=clean(body.name||'',200);if(!name)fail('name_required');
  const phone=parsePhoneNumberFromString(clean(body.phone||'',40),{extract:false});if(!phone?.isValid())fail('invalid_phone',400,'phone');
  const snap=JSON.parse(invite.snapshot),authority=snap.secondGuardian?'joint':body.authority;
  if(!['sole','joint'].includes(authority))fail('guardian_authority_required');
  const secondName=clean(body.secondName||'',200),secondEmail=clean(body.secondEmail||'',254).toLowerCase();
  if(authority==='joint'&&!snap.secondGuardian&&(!secondName||!validEmail(secondEmail)||secondEmail===invite.email))fail('second_guardian_required');
  const {row,record}=await currentContactRecord(env,invite.client_id);
  if(secondEmail===record.data.identity.email)fail('second_guardian_required');
  const lease=await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET request_id=?1,lease_until=?2 WHERE id=?3 AND status='active' AND lease_until<=?4 AND expires_at>?4 RETURNING id").bind(await hash(body.attempt),now()+120000,invite.id,now()).first();
  if(!lease)fail('submission_in_progress',409);
  const approval={name,phone:phone.number,email:invite.email,authority,at:now(),inviteId:invite.id};

  const id=crypto.randomUUID(),receipt=random(),prefix=`submissions/${id}/`;
  try{
  const document=await pdf({env,origin,kind:'contract',snapshot:record.snapshot,data:record.data,createdAt:record.createdAt,submissionId:record.id,approvals:[...(record.approvals||[]),approval]});
  const namePDF=shortName(record.data.identity)+'-Guardian-Approval.pdf';
  await env.ONBOARDING_FILES.put(prefix+namePDF,document,{httpMetadata:{contentType:'application/pdf'}});
  await putJSON(env,prefix+'record.json',{...record,id,kind:'guardian',parentContractId:record.id,approval,secondGuardian:!!snap.secondGuardian,nextGuardian:authority==='joint'&&!snap.secondGuardian?{name:secondName,email:secondEmail}:null});
  await putJSON(env,prefix+'manifest.json',{id,clientId:record.clientId,clientName:record.data.identity.name,kind:'guardian',createdAt:now(),files:[{id:'document',name:namePDF,key:prefix+namePDF,size:document.length,sha256:await hashBytes(document)},{id:'record',name:'record.json',key:prefix+'record.json',ownerOnly:true}]});
  const result={ok:true,receipt,receiptExpiresAt:now()+7*DAY,kind:'guardian'};await putJSON(env,prefix+'result.json',result);
  const committed=await env.ONBOARDING_DB.batch([
   env.ONBOARDING_DB.prepare("INSERT INTO onboarding_submissions (id,invite_id,client_id,kind,name,email,created_at,manifest_key,receipt_hash,receipt_expires_at,request_hash,result_key) SELECT ?1,id,client_id,'guardian',?2,email,?3,?4,?5,?6,?7,?8 FROM onboarding_invites WHERE id=?9 AND status='active' AND expires_at>?3 RETURNING id").bind(id,name,now(),prefix+'manifest.json',await hash(receipt),now()+7*DAY,await hash(body.token+body.attempt),prefix+'result.json',invite.id),
   env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='submitted',submission_id=?1,draft_key=NULL WHERE id=?2 AND EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?1) RETURNING id").bind(id,invite.id),
   env.ONBOARDING_DB.prepare('UPDATE coaching_submission_proofs SET used_at=?1 WHERE id=?2 AND EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?3)').bind(now(),proof.id,id)
  ]);
  if(!committed[0].results?.length)fail('invitation_unavailable',410);
  await reconcileGuardians(env,record.clientId,origin);
  await notifySubmission(env,await getJSON(env,prefix+'record.json'),result,origin);
  return json(result,201);
  }finally{await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET lease_until=0 WHERE id=?1 AND request_id=?2").bind(invite.id,await hash(body.attempt)).run();}
 }
 async function reconcileGuardians(env,clientId,origin){
  const {row,record}=await contractRecord(env,clientId);
  const submissions=await env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_submissions WHERE client_id=?1 AND kind='guardian' ORDER BY created_at,id").bind(clientId).all();
  const records=[];for(const item of submissions.results||[])records.push(await getJSON(env,`submissions/${item.id}/record.json`));
  if(!records.length)return;
  const matching=records.filter(r=>r.parentContractId===record.id);record.approvals=matching.map(r=>r.approval).filter(Boolean);
  const primary=matching.find(r=>!r.secondGuardian);if(!primary)return;
  if(primary.nextGuardian&&!matching.some(r=>r.secondGuardian)){
   const existing=await env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_invites WHERE client_id=?1 AND kind='guardian' AND json_extract(snapshot,'$.secondGuardian')=1 AND parent_id=?2 LIMIT 1").bind(clientId,record.id).first();
   if(!existing)await issue(env,{kind:'guardian',name:primary.nextGuardian.name,email:primary.nextGuardian.email,parent:record.id,clientId,snapshot:record.snapshot,extra:{secondGuardian:true},approvedBy:record.snapshot.preparedBy||record.snapshot.approvedBy,origin});
   await putJSON(env,`submissions/${record.id}/record.json`,record);return;
  }
  if(row.contract_state.startsWith('complete'))return;
  if(isOffer(record.snapshot)){await putJSON(env,`submissions/${record.id}/record.json`,record);await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='provider_pending' WHERE id=?1 AND contract_state='guardian_pending' AND offer_expires_at>?2").bind(record.id,now()).run();return;}
  record.concludedAt=Math.max(...record.approvals.map(a=>a.at));
  await putJSON(env,`submissions/${record.id}/record.json`,record);
  const bytes=await pdf({env,origin,kind:'contract',snapshot:record.snapshot,data:record.data,createdAt:record.createdAt,concludedAt:record.concludedAt,submissionId:record.id,approvals:record.approvals});
  const manifest=await getJSON(env,row.manifest_key),finalKey=`submissions/${record.id}/Contract-Final.pdf`;
  await env.ONBOARDING_FILES.put(finalKey,bytes,{httpMetadata:{contentType:'application/pdf'}});
  await env.ONBOARDING_DB.prepare('DELETE FROM coaching_sync_receipts WHERE submission_id=?1').bind(record.id).run();
  manifest.files=manifest.files.filter(f=>f.id!=='contract-final');manifest.files.push({id:'contract-final',name:shortName(record.data.identity)+'-Contract-Final.pdf',key:finalKey,size:bytes.length,sha256:await hashBytes(bytes)});await putJSON(env,row.manifest_key,manifest);

  const saved=await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET final_receipt=COALESCE(final_receipt,?1) WHERE id=?2 RETURNING final_receipt').bind(random(),record.id).first();
  await mail.enqueue(env,'complete-'+record.id,'contractComplete',record.data.identity.email,{clientId:record.clientId,submissionId:record.id,recipientName:record.data.identity.name});
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='complete',receipt_hash=?1,receipt_expires_at=?2 WHERE id=?3 AND contract_state='guardian_pending'").bind(await hash(saved.final_receipt),now()+7*DAY,record.id).run();
 }
 async function route(request,env,context){
  const url=new URL(request.url),path=url.pathname.replace(/\/$/,'');
  if(path==='/coaching-feedback'){
   if(!['GET','HEAD'].includes(request.method))fail('invalid_request',405);
   const page=await env.ASSETS.fetch(new Request(new URL('/coaching-feedback.html',url.origin)));return new Response(request.method==='HEAD'?null:page.body,{status:page.status,headers:pageHeaders});
  }
  if(path!=='/client'&&path!=='/admin'&&path!=='/check-in'&&path!=='/billing'&&path!=='/cancel'&&path!=='/terms'&&!path.startsWith('/api/onboarding')&&!path.startsWith('/onboarding'))return null;
  try{
   if(path==='/client'||path==='/admin'||path==='/check-in'||path==='/billing'||path==='/cancel'||path==='/terms'||path.startsWith('/onboarding')){
    if(!['GET','HEAD'].includes(request.method))fail('invalid_request',405);
    if(path==='/onboarding/admin'||path==='/onboarding/preview')return Response.redirect(new URL('/admin',url.origin),302);
    const allowed=['/client','/terms','/cancel','/billing','/check-in','/onboarding/contract','/onboarding/questionnaire','/onboarding/guardian','/admin','/onboarding/download','/onboarding/payment','/onboarding/signed-out','/onboarding/verify-whatsapp','/onboarding/example/contract','/onboarding/example/questionnaire','/onboarding/example/payment','/onboarding/example/download'];
    if(!allowed.includes(path))fail('not_found',404);
    const source=await env.ASSETS.fetch(new Request(new URL(path==='/client'?'/client.html':'/onboarding.html',url.origin)));
    const headers=path==='/client'?{...pageHeaders,'Content-Security-Policy':pageHeaders['Content-Security-Policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'")}:pageHeaders;
    const shell=await interfaceShell(source,headers['Content-Security-Policy']);return new Response(request.method==='HEAD'?null:shell.html,{status:source.status,headers:{...headers,'Content-Security-Policy':shell.csp}});
   }
   services(env);
   env=await defaultsEnvironment(env);
   const isAdmin=path.startsWith('/api/onboarding/admin/'),isSync=path.startsWith('/api/onboarding/sync/'),loginPath=path==='/api/onboarding/admin/login'||path==='/api/onboarding/admin/logout';
   let owner;if((isAdmin&&!loginPath)||isSync)owner=await adminIdentity(request,env,{sync:isSync,now:now()});
   if(env.REQUEST_LIMITER?.limit&&!owner){const rate=await env.REQUEST_LIMITER.limit({key:await rateHash(env,'intake',request.headers.get('CF-Connecting-IP')||'local',now())});if(!rate.success)fail('rate_limited',429);}
   if(path==='/api/onboarding/stripe-webhook'){
    if(request.method!=='POST')fail('invalid_request',405);
    return await payments.webhook(request,env,mail,url.origin);
   }
   if(path==='/api/onboarding/admin/login'||path==='/api/onboarding/admin/logout'){
    if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)fail('invalid_origin',403);
    if(path.endsWith('/logout'))return await logoutAdmin(request,env);
    const body=await readJSON(request);return await loginAdmin(request,env,body.password,now());
   }
   if(isSync&&request.method==='GET'){
    if(path.endsWith('/retention-jobs'))return json(await retention.jobs(env));
    if(path.endsWith('/status'))return json({...await syncStatus(env),plans:true,manifestCache:true,archiveJobs:true,retentionJobs:true,archiveId:(await env.ONBOARDING_DB.prepare("SELECT value FROM coaching_settings WHERE key='mac-sync-archive-id'").first())?.value});
    if(['/plan-list','/plan-manifest','/plan-file'].some(ending=>path.endsWith(ending)))return await planner.store.sync(env,path.split('/').at(-1),Object.fromEntries(url.searchParams));
    const id=url.searchParams.get('submission');
    if(path.endsWith('/list'))return json(await syncPage(env,'submissions',Object.fromEntries(url.searchParams)));
    const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1').bind(id).first();if(!row)fail('not_found',404);
    if(path.endsWith('/manifest')){const manifest=row.archive_manifest?JSON.parse(row.archive_manifest):await getJSON(env,row.manifest_key);if(!row.archive_manifest){for(const file of manifest.files.filter(file=>file.id==='record'||!file.sha256)){const bytes=new Uint8Array(await new Response((await env.ONBOARDING_FILES.get(file.key)).body).arrayBuffer());file.sha256=await hashBytes(bytes);file.size=bytes.length;}await putJSON(env,row.manifest_key,manifest,{syncChanged:false});}return json({...manifest,current:!!row.current,archiveRequestedAt:row.archive_requested_at,files:manifest.files.map(file=>({...file,syncEligible:attachmentDownloadAllowed(env,file)})),archiveDigest:await archiveDigest(manifest)});}
    if(path.endsWith('/file'))return await download(env,row,url.searchParams.get('file'),true);
    fail('not_found',404);
   }
   if(request.method!=='POST')fail('invalid_request',405);
   const origin=request.headers.get('Origin');if(origin!==url.origin&&!((isAdmin||isSync)&&!origin&&request.headers.has('Authorization')))fail('invalid_origin',403);
   if(path==='/api/onboarding/upload')return await upload(request,env);
   const body=await readJSON(request,(path==='/api/onboarding/admin/plans/evidence-upload'||path.endsWith('/nutrition-upload')||path.endsWith('/checkin-upload')||path.endsWith('/client/form'))?15*1024*1024:path.endsWith('/workout-import')?9*1024*1024:/\/(?:day-save|device-sync|nutrition-review)$/.test(path)?3*1024*1024:512*1024);
   if(body.language!==undefined){if(typeof body.language!=='string')fail('invalid_request',400,'language');body.language=normalizeLanguage(body.language);}
   if(path.startsWith('/api/onboarding/admin/cancellation-followups/'))return await followups.admin(env,path.split('/').at(-1),body,owner,url.origin);
   if(path.startsWith('/api/onboarding/feedback/'))return await followups.feedback(env,path.split('/').at(-1),body);
   if(path==='/api/onboarding/admin/cancel-call'){if(!cancelCall)fail('booking_management_unavailable',503);try{return json(await cancelCall(env,body,owner));}catch(error){if(error.code&&Number.isInteger(error.status))fail(error.code,error.status);throw error;}}
   if(path==='/api/onboarding/admin/client-delete-preview')return await clientDeletion.preview(env,body,owner);
   if(path==='/api/onboarding/admin/client-delete-confirm')return await clientDeletion.confirm(env,body,owner);
   if(isAdmin&&body.clientId&&await env.ONBOARDING_DB.prepare('SELECT id FROM coaching_clients WHERE id=?1 AND deleted_at IS NOT NULL').bind(body.clientId).first())fail('client_not_found',404);
   if(!isAdmin&&!isSync&&[body.email,body.identity?.email].some(value=>typeof value==='string'&&['info@milangrubor.com','milan@milangrubor.com'].includes(value.trim().toLowerCase())))fail('sneaky',400);
   if(path==='/api/onboarding/whatsapp-verification-context')return json(await whatsapp.info(env,body.token));
   if(path==='/api/onboarding/whatsapp-verification-confirm')return json(await whatsapp.confirm(env,body.token));
   if(path==='/api/onboarding/admin/applicant-review')return json(await applicants.review(env,body,owner));
   if(path==='/api/onboarding/admin/enquiries/list')return json(await enquiries.list(env));
   if(path==='/api/onboarding/admin/enquiries/update')return json(await enquiries.update(env,body,owner));
   if(path==='/api/onboarding/admin/enquiries/delete')return json(await enquiries.remove(env,body));
   if(path==='/api/onboarding/admin/inbox/counts'){const applications=(await env.ONBOARDING_DB.prepare("SELECT COUNT(*) AS count FROM coaching_applicants WHERE status='applicant' AND review_status='new' AND deleted_at IS NULL AND expires_at>?1").bind(now()).first()).count,enquiries=(await env.ONBOARDING_DB.prepare("SELECT COUNT(*) AS count FROM coaching_enquiries WHERE review_status='new' AND deleted_at IS NULL AND expires_at>?1").bind(now()).first()).count;return json({applications,enquiries,total:applications+enquiries});}
   if(path==='/api/onboarding/admin/applications/list')return json(await applications.list(env));
   if(path==='/api/onboarding/admin/applications/update')return json(await applications.update(env,body,owner));
   if(path==='/api/onboarding/admin/applications/delete')return json(await applications.remove(env,body));
   if(path==='/api/onboarding/admin/verify-whatsapp')return json(await whatsapp.issue(env,body.clientId,url.origin));
   if(path==='/api/onboarding/admin/manual-setup-code')return json(await planner.auth.manualSetupCode(env,body.id));
   if(path.startsWith('/api/onboarding/admin/plans/')){const response=await planner.admin(env,path.split('/').at(-1),body,owner,url.origin);if(response)return response;fail('not_found',404);}
   if(path==='/api/onboarding/client/form'){
    const identity=await planner.auth.identity(request,env),action=body.formAction,input=body.formBody;
    if(!['view','started','begin-submission','submit','recover','checkin-draft-save','checkin-records','checkin-upload','checkin-media'].includes(action)||!input||typeof input.token!=='string')fail('invalid_request',400);
    if(body.installationId)await planner.installations.proof(env,identity,body,url.origin);
    const digest=await hash(input.token),invitation=await env.ONBOARDING_DB.prepare('SELECT client_id FROM onboarding_invites WHERE token_hash=?1 UNION ALL SELECT client_id FROM planner_checkin_access WHERE token_hash=?1 LIMIT 1').bind(digest).first();
    if(!invitation||invitation.client_id!==identity.client_id)fail('checkin_not_available',404);
    return route(new Request(url.origin+'/api/onboarding/'+action,{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify(input)}),env,context);
   }
   if(path.startsWith('/api/onboarding/client/')){const response=await planner.client(request,env,path.split('/').at(-1),body,url.origin);if(response)return response;fail('not_found',404);}
   if(path==='/api/onboarding/sync/retention-complete')return json(await retention.acknowledge(env,body));
   if(path==='/api/onboarding/admin/retention-tasks')return json({tasks:await retention.tasks(env)});
   if(path==='/api/onboarding/admin/retention-confirm')return json(await retention.manual(env,body));
   if(path==='/api/onboarding/sync/archive-claim')return json(await archiveJobs.claim(env));
   if(path==='/api/onboarding/sync/archive-result')return json(await archiveJobs.complete(env,body));
   if(path==='/api/onboarding/sync/plan-complete')return await planner.store.sync(env,'plan-complete',body);
   if(path.startsWith('/api/onboarding/admin/bank-payments/')){const response=await bankPayments.admin(env,path.split('/').at(-1),body,owner);if(response)return response;}
   if(path.startsWith('/api/onboarding/admin/billing/')){const response=await payments.admin(env,path.split('/').at(-1),body,owner,url.origin,context);if(response)return response;}
   if(path.startsWith('/api/onboarding/admin/checkins/')){const response=await checkins.admin(env,path.split('/').at(-1),body,owner,url.origin);if(response)return response;}
   if(path==='/api/onboarding/pause-info')return json(await billingRequests.info(env,body.token));
   if(path==='/api/onboarding/pause-request')return json(await billingRequests.receive(env,body,url.origin),201);
   if(path.startsWith('/api/onboarding/admin/requests/')){const response=await billingRequests.admin(env,path.split('/').at(-1),body,owner);if(response)return response;}
   if(path==='/api/onboarding/withdrawal-form'){const invite=await active(env,body.token,'contract'),snap=JSON.parse(invite.snapshot),bytes=await pdf({env,origin:url.origin,kind:'withdrawal',snapshot:snap,data:{identity:{},consents:{}},createdAt:now(),submissionId:invite.id});return new Response(bytes,{headers:binaryHeaders('MG-Withdrawal-Form.pdf','application/pdf')});}
   if(path==='/api/onboarding/public-terms')return json({snapshot:await snapshot(env,new Date(now()).toISOString().slice(0,10),'Milan Grubor Coaching',now())});
   if(path==='/api/onboarding/cancellation-verify')return json(await cancellations.verify(env,body,url.origin));
   if(path==='/api/onboarding/cancellation')return json(await cancellations.receive(env,body,url.origin),201);
   if(path.startsWith('/api/onboarding/admin/cancellations/')){const response=await cancellations.admin(env,path.split('/').at(-1),body,owner);if(response)return response;}
   if(path==='/api/onboarding/admin/activity')return await keepAdmin(request,env,now());
   if(path==='/api/onboarding/sync/complete')return json(await confirmSync(env,body,getJSON,now));
   if(path==='/api/onboarding/sync/archive-confirm')return json(await replacements.acknowledge(env,body.submission,body.digest));
   if(path==='/api/onboarding/started'){
    const invite=await active(env,body.token);const changed=await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET started_at=?1 WHERE id=?2 AND started_at IS NULL AND status='active' AND expires_at>?1 RETURNING client_id,kind").bind(now(),invite.id).first();
    if(changed)await recordEvent(env,{clientId:invite.client_id,subjectId:invite.id,kind:'invitation_started',at:now(),detail:invite.kind,key:'started:'+invite.id});return json({ok:true});
   }
   if(['/api/onboarding/checkin-draft-save','/api/onboarding/checkin-records','/api/onboarding/checkin-upload','/api/onboarding/checkin-media'].includes(path)){const invite=await active(env,body.token,'checkin');return await planner.checkinService.actions(env,invite,path.split('/').at(-1),body);}
   if(path==='/api/onboarding/begin-submission'){const invite=await active(env,body.token),proof=await proofs.issue(request,env,{inviteId:invite.id,attempt:body.attempt,token:body.turnstileToken,action:invite.kind==='checkin'?'checkin':'onboarding'});if(['questionnaire','checkin'].includes(invite.kind))await uploader.reset(env,invite,body.attempt);return json(proof);}
   if(path==='/api/onboarding/view')return json(await view(env,await active(env,body.token)));
   if(path==='/api/onboarding/submit')return await submit(env,body,url.origin);
   if(path==='/api/onboarding/recover'){
    if(!tokenOK(body.token)||!tokenOK(body.attempt))fail('invitation_unavailable',410);
    const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE request_hash=?1 AND created_at>?2').bind(await hash(body.token+body.attempt),now()-10*60000).first();
    if(!row)fail('invitation_unavailable',410);return json(await getJSON(env,row.result_key));
   }
   if(path==='/api/onboarding/receipt'){
    const result=await downloads.info(env,body.receipt);
    if(result.kind==='questionnaire'&&!result.verificationRequired){const row=await receiptRow(env,body.receipt);result.referralShare=await referrals.code(env,row.client_id);}
    return json(result);
   }
   if(path==='/api/onboarding/bundle')return await downloads.bundle(env,body.receipt,context);
   if(path==='/api/onboarding/file'){
    const resolved=await downloads.resolve(env,body.receipt,{verified:true});if(resolved.grant.scope!=='direct')fail('download_bundle_required',403);return await download(env,resolved.row,body.file);
   }
   if(path.startsWith('/api/onboarding/admin/referrals/')){const response=await referrals.admin(env,path.split('/').at(-1),body,owner);if(response)return response;}
   if(path==='/api/onboarding/referral-check'){const {normalizeCode}=await import('./referrals.js');const code=normalizeCode(body.code);return json({valid:/^[A-Z2-9]{12}$/.test(code)&&!!await env.ONBOARDING_DB.prepare('SELECT k.code FROM referral_codes k JOIN referral_people p ON p.id=k.person_id JOIN coaching_clients c ON c.id=p.client_id WHERE k.code=?1 AND c.deleted_at IS NULL').bind(code).first()});}
   if(path==='/api/onboarding/invitation-referral'){
    const invite=await active(env,body.token);if(invite.kind!=='contract')fail('invalid_request',403);
    if(body.code)await referrals.saveAttribution(env,invite.client_id,body);
    else if(body.attribution)await referrals.capture(env,invite.client_id,body.attribution);
    const attribution=await referrals.attribution(env,invite.client_id);
    return json({saved:!!attribution,confirmed:!!attribution?.confirmed});
   }
   if(path==='/api/onboarding/payment-referral'){const row=await downloads.paymentRow(env,body.paymentToken);if(body.attribution)await referrals.capture(env,row.client_id,body.attribution);if(body.code){await referrals.claim(env,row.client_id,body,{source:'payment'});}return json(await referrals.summary(env,row.client_id));}
   if(path==='/api/onboarding/payment-update'){const row=await downloads.paymentRow(env,body.paymentToken);return json(await payments.updatePayment(env,row,url.origin,body.paymentToken,body.method||'sepa_debit'));}
   if(path==='/api/onboarding/checkout'){
    const row=body.paymentToken?await downloads.paymentRow(env,body.paymentToken):await receiptRow(env,body.receipt),record=await getJSON(env,`submissions/${row.id}/record.json`),paymentToken=body.paymentToken||await downloads.paymentAccess(env,row);
    return json(await payments.checkout(env,row,record.snapshot,url.origin,paymentToken,body.method||record.data.paymentMethodPreference||'sepa_debit',body.language));
   }
   if(path==='/api/onboarding/payment-status'){
    const row=await downloads.paymentRow(env,body.paymentToken),record=await getJSON(env,`submissions/${row.id}/record.json`);const account=await accountFor(env,row.client_id),exemption=await paymentExemption(env,row.client_id),billingSnapshot=restartBillingSnapshot(record.snapshot,exemption,now());return json({paymentExemption:exemption,paymentRoute:row.payment_route,paymentStatus:row.payment_status,startDate:billingSnapshot.startDate,offer:billingSnapshot.offer||{monthlyMinor:billingSnapshot.monthlyFee},paymentMethod:row.payment_method==='none'?'sepa_debit':row.payment_method||record.data.paymentMethodPreference||'sepa_debit',nextPaymentAmount:account?.contract_id===row.id?(account.next_payment_amount??null):null,nextPaymentAt:account?.contract_id===row.id&&account.next_payment_at?account.next_payment_at*1000:null});
   }
   if(path==='/api/onboarding/admin/status')return json({owner,missing:readiness(env),whatsappReady:checkins.whatsappReady(env),whatsappMode:whatsappMode(env),version:(await snapshot(env,new Date(now()).toISOString().slice(0,10),owner,now())).version,sessionExpiresAt:sessionToken(request)?(await env.ONBOARDING_DB.prepare('SELECT expires_at FROM onboarding_admin_sessions WHERE token_hash=?1').bind(await hash(sessionToken(request))).first())?.expires_at:null,serverNow:now(),securityDiagnostic:JSON.parse((await env.ONBOARDING_DB.prepare("SELECT value FROM coaching_settings WHERE key='turnstile_last_error'").first())?.value||'null')});
   if(path==='/api/onboarding/admin/client'){const {row,record}=await contractRecord(env,body.clientId).catch(error=>{if(error.code==='contract_required')return {row:null,record:null};throw error;}),account=await accountFor(env,body.clientId),changes=(await env.ONBOARDING_DB.prepare("SELECT * FROM billing_price_changes WHERE client_id=?1 AND mode=?2 AND state<>'cancelled'").bind(body.clientId,stripeMode(env)).all()).results||[];const invite=!record?await env.ONBOARDING_DB.prepare("SELECT snapshot FROM onboarding_invites WHERE client_id=?1 AND kind='contract' AND status<>'revoked' ORDER BY created_at DESC LIMIT 1").bind(body.clientId).first():null;return json({identity:record?.data.identity||null,permissions:record?.data.consents||{},snapshot:record?.snapshot||(invite?JSON.parse(invite.snapshot):null),bank:row?.payment_route==='bank_transfer'?await bankPayments.detail(env,body.clientId):null,currentMonthlyFee:account?feeAt(account,changes,new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})):null});}
   if(path==='/api/onboarding/admin/accept-contract')return json(await contractApproval.accept(env,body,owner,url.origin));
   if(path==='/api/onboarding/withdraw-offer')return json(await contractApproval.withdraw(env,await receiptRow(env,body.receipt)));
   if(path==='/api/onboarding/admin/document-reviewed')return json(await reviewDocument(env,body.id,owner,now()));
   if(path==='/api/onboarding/admin/list'){await activateReadyClients(env,now());return json(await listClients(env,now()));}
   if(path==='/api/onboarding/admin/client-status'){const result=await changeClientStatus(env,body,owner,now());await notifyDepartures(env,mail,now(),url.origin);return json(result);}
   if(path==='/api/onboarding/admin/invite'){
    if(!validPersonName(body.name))fail('invalid_person_name',400,'name');
    const missing=readiness(env);if(missing.length)return json({code:'setup_incomplete',missing},409);
    if(body.approve!==true)fail('provider_approval_required');if(body.paymentExempt!==undefined&&typeof body.paymentExempt!=='boolean')fail('invalid_request');
    const applicant=await applicants.forInvitation(env,body);
    const duplicate=applicant?await env.ONBOARDING_DB.prepare('SELECT id FROM coaching_clients WHERE lower(email)=?1 AND id<>?2 LIMIT 1').bind(applicant.email,applicant.client_id).first():null;if(duplicate)fail('existing_client_use_profile',409);
    if(body.phone&&(!applicant||applicant.automaticLink)){const client=body.clientId?await whatsapp.target(env,body.clientId):null;if(!client?.verifiedAt||client.phone!==body.phone)fail('verified_whatsapp_required',409);}
    const preparedOffer=await snapshot(env,body.startDate,owner,now(),body.offer);
    if(body.clientId){const old=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE client_id=?1 AND kind='contract' AND current=1 ORDER BY created_at DESC LIMIT 1").bind(body.clientId).first();if(old){const previous=await getJSON(env,'submissions/'+old.id+'/record.json');if(!isOffer(previous.snapshot)||old.contract_state.startsWith('complete'))fail('existing_contract_already_concluded',409);if(body.replaceOffer!==true)fail('replace_offer_confirmation_required',400);const busy=await env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_mail WHERE id=?1 AND sent_at IS NULL AND lease_until>?2').bind('provider-accept-'+old.id,now()).first();if(busy)fail('acceptance_email_in_progress',409);await env.ONBOARDING_DB.batch([env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET current=0,contract_state='offer_declined' WHERE id=?1 AND contract_state NOT LIKE 'complete%'").bind(old.id),env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE parent_id=?1 AND status='active'").bind(old.id),env.ONBOARDING_DB.prepare('UPDATE onboarding_mail SET sent_at=?1,payload=NULL WHERE id=?2 AND sent_at IS NULL').bind(now(),'provider-accept-'+old.id)]);}}
    const sent=await issue(env,{...body,snapshot:preparedOffer,...(applicant?{clientId:applicant.client_id}:{}),kind:'contract',approvedBy:owner,origin:url.origin,extra:{...(body.phone?{invitedPhone:body.phone}:{})}});
    await applicants.linkInvitation(env,sent,applicant,owner);
    if(body.phone&&applicant&&!applicant.automaticLink)await env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET whatsapp_phone=?1,whatsapp_verified_at=?2,whatsapp_verified_phone=?1 WHERE id=?3').bind(body.phone,applicant.whatsapp_verified_at,applicant.client_id).run();
    return json(sent,201);
   }
   if(path==='/api/onboarding/admin/questionnaire')return json(await replacements.request(env,body.clientId,owner,url.origin,clean(body.personalMessage||'',4000)),201);
   if(path==='/api/onboarding/admin/revoke'){
    const invite=await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE id=?1 AND status='active' RETURNING *").bind(body.id).first();if(!invite)fail('invitation_unavailable',410);
    await recordEvent(env,{clientId:invite.client_id,subjectId:invite.id,kind:'invitation_revoked',at:now(),actor:owner,detail:invite.kind,key:'revoked:'+invite.id});
    return json({ok:true});
   }
   if(path==='/api/onboarding/admin/reissue'){
    if(readiness(env).length)fail('setup_incomplete',409);
    const old=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_invites WHERE id=?1 AND status<>'submitted'").bind(body.id).first();if(!old)fail('invitation_unavailable',410);
    let snap=JSON.parse(old.snapshot);if(old.kind==='contract')snap=await snapshot(env,body.startDate||snap.startDate,owner,now(),snap.offer);if(old.kind==='contract'&&snap.startDate<new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}))fail('start_date_passed',409);
    await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE id=?1").bind(old.id).run();
    const currentClient=old.kind!=='guardian'?await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients WHERE id=?1').bind(old.client_id).first():null;
    return json(await issue(env,{kind:old.kind,name:currentClient?.contact_revision?currentClient.name:old.name,email:currentClient?.contact_revision?currentClient.email:old.email,parent:old.parent_id,clientId:old.client_id,snapshot:snap,approvedBy:owner,origin:url.origin,deliveryChannel:old.delivery_channel||'email',personalMessage:body.personalMessage??snap.personalMessage??''}),201);
   }
   if(path==='/api/onboarding/admin/prepare-contract-copy'){
    const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND kind='contract' AND current=1").bind(body.id).first();if(!row||!row.contract_state.startsWith('complete'))fail('final_contract_unavailable',409);
    const identity=await deliveryIdentity(env,await getJSON(env,`submissions/${row.id}/record.json`));return json({name:identity.name,email:identity.email,channel:'PDF attachment'});
   }
   if(path==='/api/onboarding/admin/send-contract-copy'){
    const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND kind='contract' AND current=1").bind(body.id).first();if(!row||!row.contract_state.startsWith('complete'))fail('final_contract_unavailable',409);
    const identity=await deliveryIdentity(env,await getJSON(env,`submissions/${row.id}/record.json`));if(body.confirmRecipient!==identity.email)fail('recipient_confirmation_required',409);
    await mail.enqueue(env,'contract-copy-'+row.id+'-'+crypto.randomUUID(),'contractComplete',identity.email,{clientId:row.client_id,submissionId:row.id,recipientName:identity.name});
    await reviewDocument(env,row.id,owner,now(),'Reviewed when forwarding completed contract');return json({ok:true});
   }
   if(path==='/api/onboarding/admin/manifest'||path==='/api/onboarding/admin/file'){
    const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1 AND current=1').bind(body.id).first();if(!row)fail('not_found',404);
    return path.endsWith('/file')?await download(env,row,body.file,true,body.inline===true):json(await getJSON(env,row.manifest_key));
   }
   if(path==='/api/onboarding/admin/guardian-verified'){
    if(body.verified!==true)fail('verification_required');const verified=await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='complete_verified' WHERE id=?1 AND contract_state='complete' AND EXISTS(SELECT 1 FROM onboarding_invites WHERE client_id=onboarding_submissions.client_id AND kind='guardian') RETURNING client_id").bind(body.id).first();if(verified)await recordEvent(env,{clientId:verified.client_id,subjectId:body.id,kind:'guardian_authority_verified',at:now(),actor:owner,key:'guardian-authority:'+body.id});return json({ok:true});
   }
   fail('not_found',404);
  }catch(error){
   if(error?.name==='StripeSetupError')return json({code:error.code,stage:error.stage,requestId:error.requestId},error.status||503);
   if(error instanceof BillingRuleError)return json({code:error.code,field:error.field},400);
   if(error instanceof WeightError)return json({code:error.code,...(error.line?{line:error.line}:{})},400);
   if(!(error instanceof IntakeError)){
    if(path==='/api/onboarding/admin/client-delete-preview'||path==='/api/onboarding/admin/client-delete-confirm'){
     const requestId=crypto.randomUUID();
     console.error('Client removal request failed',{requestId,path,name:error?.name||'Error',message:error?.message||'Unknown error'});
     return json({code:'service_unavailable',requestId},503);
    }
    console.error('Onboarding request failed',error?.name||'Error');
   }
   return json({code:error instanceof IntakeError?error.code:'service_unavailable',...(error.field?{field:error.field}:{}),...(error.requestId?{requestId:error.requestId}:{})},error instanceof IntakeError?error.status:503);
  }finally{
   if(env.ONBOARDING_DB&&env.PLUNK_API_KEY){const work=Promise.allSettled([mail.drain(env),checkins.drain(env)]);if(context?.waitUntil)context.waitUntil(work);else await work;}
  }
 }
 async function cleanup(env){
  if(!env.ONBOARDING_DB||!env.ONBOARDING_FILES)return;
  await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_admin_sessions WHERE expires_at<=?1').bind(now()).run();
  await planner.cleanup(env);await proofs.cleanup(env);await uploader.cleanup(env);
  await whatsapp.cleanup(env);await applicants.cleanup(env);await enquiries.cleanup(env);
  await replacements.resume(env);await contractApproval.expire(env);
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='expired',draft_key=NULL WHERE status='active' AND expires_at<=?1").bind(now()).run();
  const stale=await env.ONBOARDING_DB.prepare('SELECT object_key FROM onboarding_uploads WHERE expires_at<=?1 LIMIT 100').bind(now()).all();
  for(const row of stale.results||[]){await env.ONBOARDING_FILES.delete(row.object_key);await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_uploads WHERE object_key=?1').bind(row.object_key).run();}

  const recent=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE created_at>?1 AND current=1").bind(now()-DAY).all();
  for(const row of recent.results||[]){
   const record=await getJSON(env,`submissions/${row.id}/record.json`),result=await getJSON(env,row.result_key);
   const origin=env.ONBOARDING_ORIGIN;if(origin){if(row.kind==='guardian')await reconcileGuardians(env,row.client_id,origin);else if(record.data.minor)await ensureGuardianInvitation(env,record,origin);await notifySubmission(env,record,result,origin);if(row.kind==='contract'&&row.contract_state.startsWith('complete')){await referrals.confirmPending(env,row.client_id);await env.ONBOARDING_DB.prepare("INSERT INTO planner_profiles(client_id,enabled,preferences,guides,updated_at,updated_by) VALUES (?1,1,?2,'{}',?3,'Contract accepted') ON CONFLICT(client_id) DO NOTHING").bind(row.client_id,JSON.stringify({language:record.interfaceLanguage||record.data.identity.coachingLanguage||'en',massUnit:'g',weightUnit:'kg',theme:'system'}),now()).run();await planner.auth.ensureEnrolment(env,row.client_id,origin);}}
  }
  await env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET status='left',updated_at=?1 WHERE id IN (SELECT c.client_id FROM coaching_cancellations c JOIN onboarding_submissions s ON s.id=c.contract_id AND s.client_id=c.client_id AND s.kind='contract' AND s.current=1 WHERE c.status='processed' AND c.calculated_end<?2)").bind(now(),new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})).run();
  await bankPayments.cleanup(env);await payments.cleanup(env);await referrals.lifecycle(env);await referrals.refreshAwards(env);await clientDeletion.cleanup(env);await retention.cleanup(env);
  await activateReadyClients(env,now());
  await notifyDepartures(env,mail,now(),env.ONBOARDING_ORIGIN);
  await checkins.schedule(env);
  await mail.drain(env);
 }
 return {route,cleanup,issue};
}
