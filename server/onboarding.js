import { CLIENT_FIELDS, MAX_FILES, MAX_FILE_BYTES, FILE_TYPES, ageOn } from '../assets/onboarding/schema.js';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { loginAdmin,keepAdmin,logoutAdmin } from './onboarding-session.js';
import { createDownloads } from './onboarding-downloads.js';
import { createReplacements,archiveDigest } from './onboarding-replacements.js';
import { listClients } from './onboarding-clients.js';
import { recordEvent } from './onboarding-events.js';
import { inspectUpload,secureAttachment } from './onboarding-uploads.js';
import { makePDF } from './onboarding-pdf.js';
import { createIntakeMail } from './onboarding-mail.js';
import { createIntakePayments } from './onboarding-payment.js';
import { DAY, IntakeError, fail, json, random, hash, hashBytes, validEmail, clean, tokenOK, boundedBytes, readJSON, adminIdentity, services, readiness, snapshot, validateContract, validateAnswers, validateIdentity, secretMatches } from './onboarding-core.js';

const binaryHeaders=name=>({'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${name.replace(/[^\x20-\x7e]|["\\/]/g,'_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
const safeName=value=>clean(value,180).replace(/[\\/<>:"|?*\x00-\x1f]/g,'_').replace(/^\.+/,'').trim()||'attachment';
const shortName=identity=>identity.name.normalize('NFKD').replace(/[^a-zA-Z0-9 -]/g,'').trim().replace(/\s+/g,'-').slice(0,70)||'Client';
const pageHeaders={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://checkout.stripe.com"};
export function createOnboarding({now=()=>Date.now(),fetch=globalThis.fetch,pdf=makePDF}={}){
 const mail=createIntakeMail({now,fetch}),payments=createIntakePayments({now,fetch});
 const getJSON=async(env,key)=>{const object=await env.ONBOARDING_FILES.get(key);if(!object)fail('document_not_available',404);return object.json();};
 const putJSON=(env,key,value)=>env.ONBOARDING_FILES.put(key,JSON.stringify(value),{httpMetadata:{contentType:'application/json'}});
 const downloads=createDownloads({now,fetch,getJSON});
 const replacements=createReplacements({now,getJSON,contractRecord,issue});
 async function active(env,token,kind){
  if(!tokenOK(token))fail('invitation_unavailable',410);
  const invite=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_invites WHERE token_hash=?1').bind(await hash(token)).first();
  if(!invite||invite.status!=='active'||invite.expires_at<=now()||(kind&&invite.kind!==kind))fail('invitation_unavailable',410);
  return invite;
 }
 async function issue(env,{kind='contract',name,email,startDate,parent,approvedBy,origin,clientId,sepaExceptionReason='',snapshot:givenSnapshot,extra={}}){
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='expired',draft_key=NULL WHERE status='active' AND expires_at<=?1").bind(now()).run();
  if(!validEmail(email))fail('invalid_email',400,'email');name=clean(name||'',200);if(!name)fail('name_required');
  const token=random(),id=crypto.randomUUID(),snap=givenSnapshot||await snapshot(env,startDate,approvedBy,now(),sepaExceptionReason);
  const invite={id,clientId:clientId||crypto.randomUUID(),kind,email:email.toLowerCase(),name,createdAt:now(),expiresAt:now()+7*DAY};
  const stored={...snap,...extra};
  await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_invites (id,client_id,kind,token_hash,draft_key,email,name,snapshot,created_at,expires_at,approved_by,parent_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)').bind(id,invite.clientId,kind,await hash(token),random(),invite.email,name,JSON.stringify(stored),invite.createdAt,invite.expiresAt,approvedBy,parent||null).run();
  const actionUrl=origin+'/onboarding/'+(kind==='guardian'?'guardian':kind)+'#token='+token;
  await mail.enqueue(env,'invite-'+id,kind==='contract'?'contractInvitation':kind==='guardian'?'guardianInvitation':'questionnaireInvitation',invite.email,{actionUrl});
  await recordEvent(env,{clientId:invite.clientId,subjectId:id,kind:'invitation_issued',at:now(),actor:approvedBy,detail:kind,key:'issued:'+id});
  return invite;
 }
 async function contractRecord(env,clientId){
  const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE client_id=?1 AND kind='contract' ORDER BY created_at DESC LIMIT 1").bind(clientId).first();
  if(!row)fail('contract_required',409);
  return {row,record:await getJSON(env,`submissions/${row.id}/record.json`)};
 }
 async function view(env,invite){
  const snap=JSON.parse(invite.snapshot),result={kind:invite.kind,inviteId:invite.id,name:invite.name,email:invite.email,expiresAt:invite.expires_at,draftKey:invite.draft_key,snapshot:snap,serverNow:now()};
  if(invite.kind==='questionnaire'){
   const {row,record}=await contractRecord(env,invite.client_id);
   if(!row.contract_state.startsWith('complete'))fail('guardian_approval_pending',409);
   result.identity=record.data.identity;result.permissions=record.data.consents;
  }
  if(invite.kind==='guardian'){
   const {record}=await contractRecord(env,invite.client_id);
   result.client=record.data.identity;result.consents=record.data.consents;
   result.second=!!snap.secondGuardian;
  }
  return result;
 }
 async function receiptRow(env,receipt){return (await downloads.resolve(env,receipt,{verified:true})).row;}
 async function download(env,row,fileId,owner=false){
  const manifest=await getJSON(env,row.manifest_key),file=manifest.files.find(f=>f.id===fileId&&(owner||!f.ownerOnly));
  if(!file)fail('document_not_available',404);
  const source=await env.ONBOARDING_FILES.get(file.key);if(!source)fail('document_not_available',404);
  const secured=await secureAttachment(env,file,source,fetch);if(secured.changed)await putJSON(env,row.manifest_key,manifest);
  return new Response(secured.object.body,{headers:binaryHeaders(file.name)});
 }
 const manifestPublic=manifest=>({...manifest,files:manifest.files.filter(f=>!f.ownerOnly).map(({key,...f})=>f)});
 async function upload(request,env){
  const invite=await active(env,request.headers.get('X-Invitation-Token'),'questionnaire');
  const attempt=request.headers.get('X-Submission-Key');if(!tokenOK(attempt))fail('invalid_submission_key');
  const slot=Number(request.headers.get('X-File-Slot'));if(!Number.isInteger(slot)||slot<0||slot>=MAX_FILES)fail('too_many_files');
  const {record}=await contractRecord(env,invite.client_id);
  if(!record.data.consents.media)fail('media_consent_required',403);
  let name;try{name=safeName(decodeURIComponent(request.headers.get('X-File-Name')||''));}catch{fail('invalid_filename');}
  const bytes=await boundedBytes(request,MAX_FILE_BYTES);const inspected=await inspectUpload(env,name,bytes,fetch),{mime,checksum}=inspected;
  const attemptHash=await hash(attempt),objectKey=`staging/${invite.id}/${attemptHash}/${slot}`;
  await env.ONBOARDING_FILES.put(objectKey,bytes,{httpMetadata:{contentType:mime}});
  await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_uploads (invite_id,attempt_hash,slot,object_key,name,size,mime,checksum,expires_at,scan_state,scanner) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT(invite_id,attempt_hash,slot) DO UPDATE SET name=excluded.name,size=excluded.size,mime=excluded.mime,checksum=excluded.checksum,expires_at=excluded.expires_at,scan_state=excluded.scan_state,scanner=excluded.scanner').bind(invite.id,attemptHash,slot,objectKey,name,bytes.length,mime,checksum,now()+3600000,inspected.scanState,inspected.scanner).run();
  return json({slot,name,size:bytes.length,sha256:checksum});
 }
 async function submit(env,body,origin){
  const attempt=body.attempt;if(!tokenOK(attempt))fail('invalid_submission_key');
  const invite=await active(env,body.token);
  if(invite.kind==='guardian')return approveGuardian(env,invite,body,origin);
  const snap=JSON.parse(invite.snapshot);let data,attachments=[];
  if(invite.kind==='contract')data=validateContract(body,invite.email,now(),snap.startDate,snap.consents,snap.sepaExceptionReason);
  else{
   const {row,record}=await contractRecord(env,invite.client_id);
   if(!row.contract_state.startsWith('complete'))fail('guardian_approval_pending',409);
   if(body.accurate!==true)fail('accuracy_confirmation_required');
   const identity=validateIdentity(body.identity||record.data.identity,invite.email,now());
   if(identity.birthDate!==record.data.identity.birthDate)fail('contact_coach_to_change_birth_date',400,'birthDate');

   const answers=validateAnswers(body.answers,record.data.consents,snap.questionnaireSections);
   data={identity,answers,accurate:true,consents:record.data.consents};
   if(!Array.isArray(body.attachments)||body.attachments.length>MAX_FILES)fail('too_many_files');
   if(body.attachments.length&&!record.data.consents.media)fail('media_consent_required',403);
   const seen=new Set();
   for(const meta of body.attachments){
    if(!Number.isInteger(meta.slot)||seen.has(meta.slot))fail('invalid_attachment');seen.add(meta.slot);
    const stored=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_uploads WHERE invite_id=?1 AND attempt_hash=?2 AND slot=?3 AND expires_at>?4').bind(invite.id,await hash(attempt),meta.slot,now()).first();
    if(!stored)fail('attachment_upload_required',409);
    attachments.push({...stored,description:clean(meta.description||'',1000)});
   }
  }
  const lease=await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET request_id=?1,lease_until=?2 WHERE id=?3 AND status='active' AND expires_at>?4 AND lease_until<=?4 RETURNING id").bind(await hash(attempt),now()+120000,invite.id,now()).first();
  if(!lease)fail('submission_in_progress',409);
  const id=crypto.randomUUID(),receipt=random(),prefix=`submissions/${id}/`,createdAt=now();
  const record={id,clientId:invite.client_id,kind:invite.kind,snapshot:snap,data,createdAt,approvals:[],evidence:{invitationId:invite.id,invitedEmail:invite.email,providerApprovalAt:snap.approvedAt,contractHash:snap.hash,acceptanceMethod:'unchecked boxes selected by client; final payment-obligation button',consentVersion:snap.version}};
  const files=[];
  try{
   for(let i=0;i<attachments.length;i++){
    const a=attachments[i],object=await env.ONBOARDING_FILES.get(a.object_key);if(!object)fail('attachment_upload_required',409);
    const key=prefix+`attachments/${i+1}-${safeName(a.name)}`;await env.ONBOARDING_FILES.put(key,object.body,{httpMetadata:{contentType:a.mime}});
    files.push({id:`attachment-${i}`,name:a.name,key,size:a.size,description:a.description,sha256:a.checksum,scanState:a.scan_state,scanner:a.scanner});
   }
   const documentName=shortName(data.identity)+'-'+(invite.kind==='contract'?'Contract':'Questionnaire')+'.pdf';
   const pdfBytes=await pdf({env,origin,kind:invite.kind,snapshot:snap,data,createdAt,submissionId:id,attachments});
   const pdfKey=prefix+documentName;await env.ONBOARDING_FILES.put(pdfKey,pdfBytes,{httpMetadata:{contentType:'application/pdf'}});
   files.unshift({id:'document',name:documentName,key:pdfKey,size:pdfBytes.length,sha256:await hashBytes(pdfBytes)});
   if(data.paymentRoute==='sepa'){
    data.mandateReference='MG-'+id.replace(/-/g,'').slice(0,24).toUpperCase();
    const bytes=await pdf({env,origin,kind:'mandate',snapshot:snap,data,createdAt,submissionId:id});
    const name=shortName(data.identity)+'-SEPA-Mandate-UNSIGNED.pdf',key=prefix+name;
    await env.ONBOARDING_FILES.put(key,bytes,{httpMetadata:{contentType:'application/pdf'}});files.push({id:'mandate-unsigned',name,key,size:bytes.length,sha256:await hashBytes(bytes)});
   }
   await putJSON(env,prefix+'record.json',record);
   files.push({id:'record',name:'record.json',key:prefix+'record.json',ownerOnly:true,size:new TextEncoder().encode(JSON.stringify(record)).length,sha256:await hashBytes(new TextEncoder().encode(JSON.stringify(record)))});
   const manifest={id,clientId:invite.client_id,clientName:data.identity.name,kind:invite.kind,createdAt,files};
   await putJSON(env,prefix+'manifest.json',manifest);
   const result={ok:true,receipt,receiptExpiresAt:now()+7*DAY,kind:invite.kind,guardianPending:!!data.minor,paymentRoute:data.paymentRoute||null};
   await putJSON(env,prefix+'result.json',result);

   const states=await env.ONBOARDING_DB.batch([
    env.ONBOARDING_DB.prepare("INSERT INTO onboarding_submissions (id,invite_id,client_id,kind,name,email,created_at,manifest_key,receipt_hash,receipt_expires_at,request_hash,result_key,payment_route,contract_state) SELECT ?1,id,client_id,kind,?2,email,?3,?4,?5,?6,?7,?8,?9,?10 FROM onboarding_invites WHERE id=?11 AND status='active' AND request_id=?12 AND expires_at>?13 RETURNING id").bind(id,data.identity.name,createdAt,prefix+'manifest.json',await hash(receipt),now()+7*DAY,await hash(body.token+attempt),prefix+'result.json',data.paymentRoute||null,data.minor?'guardian_pending':'complete',invite.id,await hash(attempt),now()),
    env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='submitted',submission_id=?1,draft_key=NULL,lease_until=0 WHERE id=?2 AND EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?1) RETURNING id").bind(id,invite.id)
   ]);
   if(!states[0].results?.length)fail('invitation_unavailable',410);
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
 async function notifySubmission(env,record,result,origin){
  const guardian=record.kind==='guardian',identity=guardian?record.approval:record.data.identity,phone=identity.whatsappPhone||identity.phone;
  await downloads.issue(env,{submissionId:record.id,email:identity.email,phone,scope:'direct',token:result.receipt,revoke:false});
  await recordEvent(env,{clientId:record.clientId,subjectId:record.id,kind:'document_submitted',at:guardian?record.approval.at:record.createdAt,detail:record.kind,key:'submitted:'+record.id});
  const clientJob=(guardian?'guardian-copy-':'client-')+record.id;
  if(await env.ONBOARDING_DB.prepare('SELECT id FROM onboarding_mail WHERE id=?1').bind(clientJob).first())return;
  const grant=await downloads.issue(env,{submissionId:record.id,email:identity.email,phone,revoke:false}),actionUrl=origin+'/onboarding/download#receipt='+grant.token;
  const documentName=guardian?'guardian approval':record.kind==='contract'?'coaching contract':'onboarding questionnaire';
  const jobs=[{id:'owner-'+record.id,kind:'submissionOwner',to:env.MAIL_TO,variables:{clientName:identity.name,documentName,actionUrl:origin+'/admin'}},{id:clientJob,kind:'submissionClient',to:identity.email,variables:{documentName,statusText:result.guardianPending?'Required guardian approval is still pending.':'',actionUrl}}];
  if(result.paymentRoute==='sepa')jobs.push({id:'mandate-'+record.id,kind:'mandateReady',to:identity.email,variables:{actionUrl}});
  await mail.enqueueGroup(env,jobs);
 }
 async function ensureGuardianInvitation(env,record,origin){
  const existing=await env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_invites WHERE client_id=?1 AND kind='guardian' LIMIT 1").bind(record.clientId).first();if(existing)return;
  await issue(env,{kind:'guardian',name:record.data.identity.guardianName,email:record.data.identity.guardianEmail,parent:record.id,clientId:record.clientId,snapshot:record.snapshot,approvedBy:record.snapshot.approvedBy,origin});
 }
 async function approveGuardian(env,invite,body,origin){
  if(body.approve!==true||body.authorityConfirmed!==true)fail('guardian_approval_required');
  const name=clean(body.name||'',200);if(!name)fail('name_required');
  const phone=parsePhoneNumberFromString(clean(body.phone||'',40),{extract:false});if(!phone?.isValid())fail('invalid_phone',400,'phone');
  const snap=JSON.parse(invite.snapshot),authority=snap.secondGuardian?'joint':body.authority;
  if(!['sole','joint'].includes(authority))fail('guardian_authority_required');
  const secondName=clean(body.secondName||'',200),secondEmail=clean(body.secondEmail||'',254).toLowerCase();
  if(authority==='joint'&&!snap.secondGuardian&&(!secondName||!validEmail(secondEmail)||secondEmail===invite.email))fail('second_guardian_required');
  const {row,record}=await contractRecord(env,invite.client_id);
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
   env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='submitted',submission_id=?1,draft_key=NULL WHERE id=?2 AND EXISTS(SELECT 1 FROM onboarding_submissions WHERE id=?1) RETURNING id").bind(id,invite.id)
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
  record.approvals=records.map(r=>r.approval).filter(Boolean);
  const primary=records.find(r=>!r.secondGuardian);if(!primary)return;
  if(primary.nextGuardian&&!records.some(r=>r.secondGuardian)){
   const existing=await env.ONBOARDING_DB.prepare("SELECT id FROM onboarding_invites WHERE client_id=?1 AND kind='guardian' AND json_extract(snapshot,'$.secondGuardian')=1 LIMIT 1").bind(clientId).first();
   if(!existing)await issue(env,{kind:'guardian',name:primary.nextGuardian.name,email:primary.nextGuardian.email,parent:record.id,clientId,snapshot:record.snapshot,extra:{secondGuardian:true},approvedBy:record.snapshot.approvedBy,origin});
   await putJSON(env,`submissions/${record.id}/record.json`,record);return;
  }
  if(row.contract_state.startsWith('complete'))return;
  record.concludedAt=Math.max(...record.approvals.map(a=>a.at));
  await putJSON(env,`submissions/${record.id}/record.json`,record);
  const bytes=await pdf({env,origin,kind:'contract',snapshot:record.snapshot,data:record.data,createdAt:record.createdAt,concludedAt:record.concludedAt,submissionId:record.id,approvals:record.approvals});
  const manifest=await getJSON(env,row.manifest_key),finalKey=`submissions/${record.id}/Contract-Final.pdf`;
  await env.ONBOARDING_FILES.put(finalKey,bytes,{httpMetadata:{contentType:'application/pdf'}});
  manifest.files=manifest.files.filter(f=>f.id!=='contract-final');manifest.files.push({id:'contract-final',name:shortName(record.data.identity)+'-Contract-Final.pdf',key:finalKey,size:bytes.length,sha256:await hashBytes(bytes)});await putJSON(env,row.manifest_key,manifest);

  const saved=await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET final_receipt=COALESCE(final_receipt,?1) WHERE id=?2 RETURNING final_receipt').bind(random(),record.id).first();
  await downloads.issue(env,{submissionId:record.id,email:record.data.identity.email,phone:record.data.identity.whatsappPhone||record.data.identity.phone,token:saved.final_receipt});
  await mail.enqueue(env,'complete-'+record.id,'contractComplete',record.data.identity.email,{actionUrl:origin+'/onboarding/download#receipt='+saved.final_receipt});
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='complete',receipt_hash=?1,receipt_expires_at=?2 WHERE id=?3 AND contract_state='guardian_pending'").bind(await hash(saved.final_receipt),now()+7*DAY,record.id).run();
 }
 async function route(request,env,context){
  const url=new URL(request.url),path=url.pathname.replace(/\/$/,'');
  if(path!=='/admin'&&!path.startsWith('/api/onboarding')&&!path.startsWith('/onboarding'))return null;
  try{
   if(path==='/admin'||path.startsWith('/onboarding')){
    if(!['GET','HEAD'].includes(request.method))fail('invalid_request',405);
    if(path==='/onboarding/admin'||path==='/onboarding/preview')return Response.redirect(new URL('/admin',url.origin),302);
    const allowed=['/onboarding/contract','/onboarding/questionnaire','/onboarding/guardian','/admin','/onboarding/download','/onboarding/payment'];
    if(!allowed.includes(path))fail('not_found',404);
    const source=await env.ASSETS.fetch(new Request(new URL('/onboarding.html',url.origin)));
    return new Response(request.method==='HEAD'?null:source.body,{status:source.status,headers:pageHeaders});
   }
   services(env);
   if(env.REQUEST_LIMITER?.limit&&!(path.startsWith('/api/onboarding/sync/')&&await secretMatches(request.headers.get('Authorization')?.replace(/^Bearer /,''),env.ONBOARDING_SYNC_TOKEN))){const rate=await env.REQUEST_LIMITER.limit({key:'intake:'+await hash(request.headers.get('CF-Connecting-IP')||'local')});if(!rate.success)fail('rate_limited',429);}
   if(path==='/api/onboarding/stripe-webhook'){
    if(request.method!=='POST')fail('invalid_request',405);
    return await payments.webhook(request,env,mail,url.origin);
   }
   if(path==='/api/onboarding/admin/login'||path==='/api/onboarding/admin/logout'){
    if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)fail('invalid_origin',403);
    if(path.endsWith('/logout'))return await logoutAdmin(request,env);
    const body=await readJSON(request);return await loginAdmin(request,env,body.password,now());
   }
   const isAdmin=path.startsWith('/api/onboarding/admin'),isSync=path.startsWith('/api/onboarding/sync');
   let owner;if(isAdmin||isSync)owner=await adminIdentity(request,env,{sync:isSync,now:now()});
   if(isSync&&request.method==='GET'){
    const id=url.searchParams.get('submission');
    if(path.endsWith('/list'))return json({submissions:(await env.ONBOARDING_DB.prepare('SELECT id,client_id,kind,name,created_at,manifest_key,current,archive_requested_at,archived_at FROM onboarding_submissions WHERE current=1 OR (archive_requested_at IS NOT NULL AND superseded_at IS NULL) ORDER BY created_at,id').all()).results||[]});
    const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1').bind(id).first();if(!row)fail('not_found',404);
    if(path.endsWith('/manifest')){const manifest=row.archive_manifest?JSON.parse(row.archive_manifest):await getJSON(env,row.manifest_key);if(!row.archive_manifest){for(const file of manifest.files.filter(file=>file.id==='record'||!file.sha256)){const bytes=new Uint8Array(await new Response((await env.ONBOARDING_FILES.get(file.key)).body).arrayBuffer());file.sha256=await hashBytes(bytes);file.size=bytes.length;}await putJSON(env,row.manifest_key,manifest);}return json({...manifest,current:!!row.current,archiveRequestedAt:row.archive_requested_at,scanRequired:env.UPLOAD_SCAN_REQUIRED==='true'||!!env.UPLOAD_SCAN_URL,archiveDigest:await archiveDigest(manifest)});}
    if(path.endsWith('/file'))return await download(env,row,url.searchParams.get('file'),true);
    fail('not_found',404);
   }
   if(request.method!=='POST')fail('invalid_request',405);
   const origin=request.headers.get('Origin');if(origin!==url.origin&&!((isAdmin||isSync)&&!origin&&request.headers.has('Authorization')))fail('invalid_origin',403);
   if(path==='/api/onboarding/upload')return await upload(request,env);
   if(path==='/api/onboarding/admin/signed-mandate')return await signedMandate(request,env,url.origin);
   const body=await readJSON(request);
   if(path==='/api/onboarding/admin/activity')return await keepAdmin(request,env,now());
   if(path==='/api/onboarding/sync/archive-confirm')return json(await replacements.acknowledge(env,body.submission,body.digest));
   if(path==='/api/onboarding/started'){
    const invite=await active(env,body.token);const changed=await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET started_at=?1 WHERE id=?2 AND started_at IS NULL AND status='active' AND expires_at>?1 RETURNING client_id,kind").bind(now(),invite.id).first();
    if(changed)await recordEvent(env,{clientId:invite.client_id,subjectId:invite.id,kind:'invitation_started',at:now(),detail:invite.kind,key:'started:'+invite.id});return json({ok:true});
   }
   if(path==='/api/onboarding/view')return json(await view(env,await active(env,body.token)));
   if(path==='/api/onboarding/submit')return await submit(env,body,url.origin);
   if(path==='/api/onboarding/recover'){
    if(!tokenOK(body.token)||!tokenOK(body.attempt))fail('invitation_unavailable',410);
    const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE request_hash=?1 AND created_at>?2').bind(await hash(body.token+body.attempt),now()-10*60000).first();
    if(!row)fail('invitation_unavailable',410);return json(await getJSON(env,row.result_key));
   }
   if(path==='/api/onboarding/receipt')return json(await downloads.info(env,body.receipt));
   if(path==='/api/onboarding/download-code')return json(await downloads.requestCode(env,body.receipt));
   if(path==='/api/onboarding/verify-download-code')return json(await downloads.verifyCode(env,body.receipt,body.code));
   if(path==='/api/onboarding/bundle')return await downloads.bundle(env,body.receipt,context);
   if(path==='/api/onboarding/file'){
    const resolved=await downloads.resolve(env,body.receipt,{verified:true});if(resolved.grant.scope!=='direct')fail('download_bundle_required',403);return await download(env,resolved.row,body.file);
   }
   if(path==='/api/onboarding/checkout'){
    const row=body.paymentToken?await downloads.paymentRow(env,body.paymentToken):await receiptRow(env,body.receipt),record=await getJSON(env,`submissions/${row.id}/record.json`),paymentToken=body.paymentToken||await downloads.paymentAccess(env,row);
    return json(await payments.checkout(env,row,record.snapshot,url.origin,paymentToken));
   }
   if(path==='/api/onboarding/payment-status'){
    const row=await downloads.paymentRow(env,body.paymentToken),record=await getJSON(env,`submissions/${row.id}/record.json`);return json({paymentStatus:row.payment_status,startDate:record.snapshot.startDate});
   }
   if(path==='/api/onboarding/admin/status')return json({owner,missing:readiness(env),version:(await snapshot(env,new Date(now()).toISOString().slice(0,10),owner,now())).version});
   if(path==='/api/onboarding/admin/list')return json(await listClients(env,now()));
   if(path==='/api/onboarding/admin/invite'){
    const missing=readiness(env);if(missing.length)return json({code:'setup_incomplete',missing},409);
    if(body.approve!==true)fail('provider_approval_required');
    return json(await issue(env,{...body,kind:'contract',approvedBy:owner,origin:url.origin}),201);
   }
   if(path==='/api/onboarding/admin/questionnaire')return json(await replacements.request(env,body.clientId,owner,url.origin),201);
   if(path==='/api/onboarding/admin/revoke'){
    const invite=await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE id=?1 AND status='active' RETURNING *").bind(body.id).first();if(!invite)fail('invitation_unavailable',410);
    await recordEvent(env,{clientId:invite.client_id,subjectId:invite.id,kind:'invitation_revoked',at:now(),actor:owner,detail:invite.kind,key:'revoked:'+invite.id});
    await mail.enqueue(env,'revoke-'+invite.id,'invitationRevoked',invite.email,{});return json({ok:true});
   }
   if(path==='/api/onboarding/admin/reissue'){
    if(readiness(env).length)fail('setup_incomplete',409);
    const old=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_invites WHERE id=?1 AND status<>'submitted'").bind(body.id).first();if(!old)fail('invitation_unavailable',410);
    let snap=JSON.parse(old.snapshot);if(old.kind==='contract'&&body.startDate){if(body.approve!==true)fail('provider_approval_required');snap=await snapshot(env,body.startDate,owner,now(),snap.sepaExceptionReason);}if(old.kind==='contract'&&snap.startDate<new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}))fail('start_date_passed',409);
    await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE id=?1").bind(old.id).run();
    return json(await issue(env,{kind:old.kind,name:old.name,email:old.email,parent:old.parent_id,clientId:old.client_id,snapshot:snap,approvedBy:owner,origin:url.origin}),201);
   }
   if(path==='/api/onboarding/admin/renew-download'){
    const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1 AND current=1').bind(body.id).first();if(!row)fail('not_found',404);
    const record=await getJSON(env,`submissions/${row.id}/record.json`),identity=row.kind==='guardian'?record.approval:record.data.identity;
    const grant=await downloads.issue(env,{submissionId:row.id,email:row.email,phone:identity?.whatsappPhone||identity?.phone});
    await mail.enqueue(env,'copy-'+row.id+'-'+crypto.randomUUID(),'submissionClient',row.email,{documentName:row.kind==='questionnaire'?'questionnaire':'contract document',statusText:row.contract_state==='guardian_pending'?'Guardian approval is pending.':'',actionUrl:url.origin+'/onboarding/download#receipt='+grant.token});
    await recordEvent(env,{clientId:row.client_id,subjectId:row.id,kind:'download_link_sent',at:now(),actor:owner,key:'download-sent:'+grant.id});return json({ok:true});
   }
   if(path==='/api/onboarding/admin/revoke-download'){
    const revoked=await downloads.revoke(env,body.id),row=await env.ONBOARDING_DB.prepare('SELECT client_id FROM onboarding_submissions WHERE id=?1').bind(revoked.submission_id).first();if(row)await recordEvent(env,{clientId:row.client_id,subjectId:revoked.submission_id,kind:'download_link_revoked',at:now(),actor:owner,key:'download-revoked:'+body.id});return json({ok:true});
   }
   if(path==='/api/onboarding/admin/sepa-payment'){
    const row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND payment_route='sepa' AND current=1").bind(body.id).first();if(!row)fail('not_found',404);
    const amount=Number(body.amount);if(!Number.isFinite(amount)||amount<=0||amount>10000||!/^\d{4}-\d{2}-\d{2}$/.test(body.date||'')||!Number.isFinite(Date.parse(body.date))||new Date(body.date).toISOString().slice(0,10)!==body.date||body.date>new Date(now()).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}))fail('invalid_field',400);
    await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET payment_status='payment_received',payment_event_at=?1 WHERE id=?2").bind(Math.floor(now()/1000),row.id).run();
    await recordEvent(env,{clientId:row.client_id,subjectId:row.id,kind:'sepa_payment_recorded',at:now(),actor:owner,detail:amount.toFixed(2)+' EUR on '+body.date,key:'sepa-payment:'+crypto.randomUUID()});return json({ok:true});
   }
   if(path==='/api/onboarding/admin/manifest'||path==='/api/onboarding/admin/file'){
    const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1 AND current=1').bind(body.id).first();if(!row)fail('not_found',404);
    return path.endsWith('/file')?await download(env,row,body.file,true):json(await getJSON(env,row.manifest_key));
   }
   if(path==='/api/onboarding/admin/guardian-verified'){
    if(body.verified!==true)fail('verification_required');await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET contract_state='complete_verified' WHERE id=?1 AND contract_state='complete'").bind(body.id).run();return json({ok:true});
   }
   fail('not_found',404);
  }catch(error){
   if(error?.name==='StripeSetupError')return json({code:error.code,stage:error.stage,requestId:error.requestId},error.status||503);
   if(!(error instanceof IntakeError))console.error('Onboarding request failed',error?.name||'Error');
   return json({code:error instanceof IntakeError?error.code:'service_unavailable',...(error.field?{field:error.field}:{})},error instanceof IntakeError?error.status:503);
  }finally{
   if(env.ONBOARDING_DB&&env.PLUNK_API_KEY){const work=mail.drain(env).catch(()=>{});if(context?.waitUntil)context.waitUntil(work);else await work;}
  }
 }
 async function signedMandate(request,env,origin){
  if(request.headers.get('X-AES-Verified')!=='true')fail('aes_verification_required');
  const id=request.headers.get('X-Submission-Id'),row=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE id=?1 AND payment_route='sepa'").bind(id).first();if(!row)fail('not_found',404);
  const bytes=await boundedBytes(request,MAX_FILE_BYTES);if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')fail('file_content_mismatch',415);

  const key=`submissions/${id}/SEPA-Mandate-AES-${crypto.randomUUID()}.pdf`,name='SEPA-Mandate-AES.pdf';await env.ONBOARDING_FILES.put(key,bytes,{httpMetadata:{contentType:'application/pdf'}});
  const manifest=await getJSON(env,row.manifest_key);manifest.files.push({id:'mandate-signed-'+crypto.randomUUID(),name,key,size:bytes.length,sha256:await hashBytes(bytes),aesVerifiedAt:now(),aesVerifiedBy:await adminIdentity(request,env,{now:now()})});await putJSON(env,row.manifest_key,manifest);
  const receipt=random();await env.ONBOARDING_DB.prepare("UPDATE onboarding_submissions SET payment_status=CASE WHEN payment_status='payment_received' THEN payment_status ELSE 'mandate_verified' END,receipt_hash=?1,receipt_expires_at=?2 WHERE id=?3").bind(await hash(receipt),now()+7*DAY,id).run();
  const record=await getJSON(env,`submissions/${id}/record.json`),identity=record.data.identity;
  const grant=await downloads.issue(env,{submissionId:id,email:row.email,phone:identity.whatsappPhone||identity.phone});
  await recordEvent(env,{clientId:row.client_id,subjectId:id,kind:'sepa_mandate_received',at:now(),actor:await adminIdentity(request,env,{now:now()}),key:'signed-mandate:'+key});
  await mail.enqueue(env,'signed-'+key,'mandateSigned',row.email,{actionUrl:origin+'/onboarding/download#receipt='+grant.token});return json({ok:true});
 }
 async function cleanup(env){
  if(!env.ONBOARDING_DB||!env.ONBOARDING_FILES)return;
  await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_admin_sessions WHERE expires_at<=?1').bind(now()).run();
  await replacements.resume(env);
  await env.ONBOARDING_DB.prepare("UPDATE onboarding_invites SET status='expired',draft_key=NULL WHERE status='active' AND expires_at<=?1").bind(now()).run();
  const stale=await env.ONBOARDING_DB.prepare('SELECT object_key FROM onboarding_uploads WHERE expires_at<=?1 LIMIT 100').bind(now()).all();
  for(const row of stale.results||[]){await env.ONBOARDING_FILES.delete(row.object_key);await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_uploads WHERE object_key=?1').bind(row.object_key).run();}

  const recent=await env.ONBOARDING_DB.prepare("SELECT * FROM onboarding_submissions WHERE created_at>?1 AND current=1").bind(now()-DAY).all();
  for(const row of recent.results||[]){
   const record=await getJSON(env,`submissions/${row.id}/record.json`),result=await getJSON(env,row.result_key);
   const origin=env.ONBOARDING_ORIGIN;if(origin){if(row.kind==='guardian')await reconcileGuardians(env,row.client_id,origin);else if(record.data.minor)await ensureGuardianInvitation(env,record,origin);await notifySubmission(env,record,result,origin);}
  }
  await mail.drain(env);
 }
 return {route,cleanup,issue};
}
