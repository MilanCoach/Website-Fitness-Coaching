import {automaticWhatsApp,whatsappMessage} from './whatsapp-mode.js';
import {recordEvent} from './onboarding-events.js';
import {hash,random,tokenOK,fail,json,DAY,secretMatches} from './onboarding-core.js';
import {sendDownloadCode} from './onboarding-whatsapp.js';
import {zipFiles} from './onboarding-zip.js';
import {secureAttachment} from './onboarding-uploads.js';
const bytes=new TextEncoder();
const mask=value=>value?value.slice(0,3)+' ••••• '+value.slice(-3):'';
export async function keyedToken(env,value){
 const secret=env.ONBOARDING_DOWNLOAD_SECRET||env.ONBOARDING_ADMIN_PASSWORD||env.ONBOARDING_SYNC_TOKEN;if(!secret||secret.length<24)fail('download_setup_required',503);
 const key=await crypto.subtle.importKey('raw',bytes.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function createDownloads({now=()=>Date.now(),fetch=globalThis.fetch,getJSON}){
 async function issue(env,{submissionId,email,phone,scope='email',token=random(),revoke=true,expiresAt}){
  const digest=await hash(token),previous=await env.ONBOARDING_DB.prepare('SELECT id,expires_at FROM onboarding_downloads WHERE token_hash=?1').bind(digest).first();if(previous)return {id:previous.id,token,expiresAt:previous.expires_at};
  const id=crypto.randomUUID(),expires=expiresAt||now()+(scope==='direct'?10*60000:7*DAY);
  if(revoke&&scope==='email')await env.ONBOARDING_DB.prepare("UPDATE onboarding_downloads SET revoked_at=?1,otp_hash=NULL WHERE submission_id=?2 AND scope='email' AND used_at IS NULL AND revoked_at IS NULL").bind(now(),submissionId).run();
  await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_downloads (id,token_hash,submission_id,scope,email,phone,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8) ON CONFLICT(token_hash) DO NOTHING').bind(id,digest,submissionId,scope,email,phone||null,now(),expires).run();
  return {id,token,expiresAt:expires};
 }
 async function resolve(env,token,{verified=false}={}){
  if(!tokenOK(token))fail('download_unavailable',410);
  const digest=await hash(token);let grant=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_downloads WHERE token_hash=?1').bind(digest).first();
  if(!grant){
   const old=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE receipt_hash=?1 AND receipt_expires_at>?2 AND current=1').bind(digest,now()).first();
   if(old){const record=await getJSON(env,`submissions/${old.id}/record.json`),identity=old.kind==='guardian'?record.approval:record.data.identity;await issue(env,{submissionId:old.id,email:old.email,phone:identity?.whatsappPhone||identity?.phone,token,revoke:false,expiresAt:old.receipt_expires_at});grant=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_downloads WHERE token_hash=?1').bind(digest).first();}
  }
  if(!grant||grant.used_at||grant.revoked_at||grant.expires_at<=now())fail('download_unavailable',410);
  const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE id=?1 AND current=1').bind(grant.submission_id).first();if(!row)fail('download_unavailable',410);
  const isVerified=grant.scope==='direct'||grant.verified_at>now()-10*60000;
  if(verified&&!isVerified)fail('verification_required',403);
  return {grant,row,verified:isVerified};
 }
 async function paymentAccess(env,row){
  const token=await keyedToken(env,'payment:'+row.id);
  await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET payment_access_hash=?1,payment_access_expires_at=?2 WHERE id=?3').bind(await hash(token),now()+7*DAY,row.id).run();return token;
 }
 async function paymentRow(env,token){
  if(!tokenOK(token))fail('payment_link_unavailable',410);
  const row=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_submissions WHERE payment_access_hash=?1 AND payment_access_expires_at>?2 AND current=1').bind(await hash(token),now()).first();if(!row)fail('payment_link_unavailable',410);return row;
 }
 async function info(env,token){
  const resolved=await resolve(env,token),{grant,row}=resolved;
  if(!resolved.verified)return {verificationRequired:true,phoneHint:mask(grant.phone),phoneAvailable:!!grant.phone,expiresAt:grant.expires_at,deliveryMode:automaticWhatsApp(env)?'api':'manual',codeRequested:!!grant.manual_requested_at||grant.otp_expires_at>now(),canRequestCode:(!grant.manual_requested_at||grant.manual_requested_at<=now()-60000)&&(grant.otp_sent_at===null||grant.otp_sent_at<=now()-60000)};
  const manifest=await getJSON(env,row.manifest_key),record=await getJSON(env,`submissions/${row.id}/record.json`);
  const portalAvailable=!!await env.ONBOARDING_DB.prepare("SELECT p.client_id FROM planner_profiles p JOIN planner_passkeys k ON k.client_id=p.client_id WHERE p.client_id=?1 AND p.enabled=1 AND k.revoked_at IS NULL LIMIT 1").bind(row.client_id).first();
  return {portalAvailable,id:row.id,kind:row.kind,files:manifest.files.filter(file=>!file.ownerOnly).map(({key,...file})=>file),paymentRoute:row.payment_route,paymentStatus:row.payment_status,contractState:row.contract_state,startDate:record.snapshot.startDate,offer:record.snapshot.offer||{monthlyMinor:record.snapshot.monthlyFee},singleUse:grant.scope==='email',paymentMethod:row.payment_method||record.data.paymentMethodPreference,paymentToken:['stripe','bank_transfer'].includes(row.payment_route)?await paymentAccess(env,row):null};
 }
 async function requestCode(env,token){
  const {grant}=await resolve(env,token);if(grant.scope!=='email'||!grant.phone)fail('verification_phone_missing',409);
  if(!automaticWhatsApp(env)){
   const window=grant.manual_request_window>now()-3600000?grant.manual_request_window:now(),count=window===grant.manual_request_window?grant.manual_request_count:0;
   if(grant.manual_requested_at>now()-60000||count>=5)fail('verification_rate_limited',429);
   const requested=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET manual_requested_at=?1,manual_request_window=?2,manual_request_count=?3 WHERE id=?4 AND revoked_at IS NULL AND used_at IS NULL AND expires_at>?1 AND (manual_requested_at IS NULL OR manual_requested_at<=?5) RETURNING id').bind(now(),window,count+1,grant.id,now()-60000).first();if(!requested)fail('verification_rate_limited',429);
   return {ok:true,manual:true,phoneHint:mask(grant.phone),requestId:grant.id};
  }
  const window=grant.otp_window_at&&grant.otp_window_at>now()-3600000?grant.otp_window_at:now(),count=window===grant.otp_window_at?grant.otp_send_count:0;
  if(grant.otp_sent_at&&grant.otp_sent_at>now()-60000||count>=5)fail('verification_rate_limited',429);
  const lock=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET otp_lease_until=?1 WHERE id=?2 AND otp_lease_until<=?3 AND revoked_at IS NULL AND used_at IS NULL RETURNING id').bind(now()+30000,grant.id,now()).first();if(!lock)fail('verification_rate_limited',429);
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0'),digest=await keyedToken(env,grant.id+':'+code);
  try{
   await sendDownloadCode(env,grant.phone,code,fetch);
   const saved=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET otp_hash=?1,otp_expires_at=?2,otp_attempts=0,otp_sent_at=?3,otp_window_at=?4,otp_send_count=?5,verified_at=NULL,otp_lease_until=0 WHERE id=?6 AND revoked_at IS NULL AND used_at IS NULL RETURNING id').bind(digest,now()+5*60000,now(),window,count+1,grant.id).first();if(!saved)fail('download_unavailable',410);
  }finally{await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET otp_lease_until=0 WHERE id=?1').bind(grant.id).run();}
  return {ok:true,phoneHint:mask(grant.phone),codeExpiresAt:now()+5*60000};
 }
 async function manualCode(env,id,owner){
  if(automaticWhatsApp(env))fail('manual_delivery_disabled',409);
  const grant=await env.ONBOARDING_DB.prepare("SELECT d.*,s.client_id FROM onboarding_downloads d JOIN onboarding_submissions s ON s.id=d.submission_id WHERE d.id=?1 AND d.scope='email' AND d.used_at IS NULL AND d.revoked_at IS NULL AND d.expires_at>?2 AND s.current=1").bind(id,now()).first();
  if(!grant||!grant.phone||!grant.manual_requested_at)fail('download_unavailable',410);
  if(grant.otp_sent_at>now()-60000)fail('verification_rate_limited',429);
  const window=grant.otp_window_at>now()-3600000?grant.otp_window_at:now(),count=window===grant.otp_window_at?grant.otp_send_count:0;if(count>=5)fail('verification_rate_limited',429);
  let value;do{value=crypto.getRandomValues(new Uint32Array(1))[0];}while(value>=4294000000);const code=String(value%1000000).padStart(6,'0'),expiresAt=now()+5*60000,digest=await keyedToken(env,grant.id+':'+code);
  const saved=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET otp_hash=?1,otp_expires_at=?2,otp_attempts=0,otp_sent_at=?3,otp_window_at=?4,otp_send_count=?5,verified_at=NULL,manual_requested_at=NULL WHERE id=?6 AND manual_requested_at IS NOT NULL AND revoked_at IS NULL AND used_at IS NULL AND expires_at>?3 AND (otp_sent_at IS NULL OR otp_sent_at<=?7) RETURNING id').bind(digest,expiresAt,now(),window,count+1,id,now()-60000).first();if(!saved)fail('verification_rate_limited',429);
  await recordEvent(env,{clientId:grant.client_id,subjectId:grant.submission_id,kind:'download_code_created_manually',actor:owner,at:now(),key:'manual-code:'+grant.id+':'+now()});
  return {ok:true,code,expiresAt,...whatsappMessage(grant.phone,'Your Milan Grubor Coaching download verification code is '+code+'. It expires in five minutes. Enter it on the document download page. Do not share it with anyone else.')};
 }
 async function verifyCode(env,token,code){
  const {grant}=await resolve(env,token);if(!/^\d{6}$/.test(code||'')||!grant.otp_hash||grant.otp_expires_at<=now()||grant.otp_attempts>=5)fail('verification_code_invalid',400);
  const attempt=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET otp_attempts=otp_attempts+1 WHERE id=?1 AND otp_attempts<5 AND otp_expires_at>?2 AND revoked_at IS NULL AND used_at IS NULL RETURNING otp_hash').bind(grant.id,now()).first();if(!attempt)fail('verification_code_invalid',400);
  const digest=await keyedToken(env,grant.id+':'+code);if(!await secretMatches(digest,attempt.otp_hash))fail('verification_code_invalid',400);
  const verified=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET verified_at=?1,otp_hash=NULL WHERE id=?2 AND otp_hash=?3 AND revoked_at IS NULL AND used_at IS NULL RETURNING id').bind(now(),grant.id,digest).first();if(!verified)fail('verification_code_invalid',400);
  return {ok:true};
 }
 async function bundle(env,token,context){
  const {grant,row}=await resolve(env,token,{verified:true}),manifest=await getJSON(env,row.manifest_key),files=manifest.files.filter(file=>!file.ownerOnly);
  let changed=false;for(const file of files){const source=await env.ONBOARDING_FILES.get(file.key);if(!source)fail('document_not_available',404);const secured=await secureAttachment(env,file,source,fetch);changed=changed||secured.changed;await secured.object.body.cancel();}
  if(changed){await env.ONBOARDING_FILES.put(row.manifest_key,JSON.stringify(manifest),{httpMetadata:{contentType:'application/json'}});await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET sync_revision=sync_revision+1 WHERE id=?1').bind(row.id).run();}
  const consumed=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET used_at=?1,otp_hash=NULL WHERE id=?2 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>?1 RETURNING id').bind(now(),grant.id).first();if(!consumed)fail('download_unavailable',410);
  const zip=zipFiles(files,file=>env.ONBOARDING_FILES.get(file.key));if(context?.waitUntil)context.waitUntil(zip.completion);
  return new Response(zip.body,{headers:{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${row.kind}-documents.zip"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 async function revoke(env,id){const result=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET revoked_at=?1,otp_hash=NULL WHERE id=?2 AND used_at IS NULL AND revoked_at IS NULL RETURNING submission_id').bind(now(),id).first();if(!result)fail('download_unavailable',410);return result;}
 return {issue,resolve,info,requestCode,verifyCode,manualCode,bundle,revoke,paymentAccess,paymentRow};
}
