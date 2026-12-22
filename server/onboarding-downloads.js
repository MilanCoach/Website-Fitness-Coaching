import {paymentExemption} from './payment-exemptions.js';
import {hash,random,tokenOK,fail,DAY} from './onboarding-core.js';
import {zipFiles} from './onboarding-zip.js';
import {secureAttachment} from './onboarding-uploads.js';
const bytes=new TextEncoder();
export async function keyedToken(env,value){
 const secret=env.ONBOARDING_DOWNLOAD_SECRET||env.ONBOARDING_ADMIN_PASSWORD||env.ONBOARDING_SYNC_TOKEN;if(!secret||secret.length<24)fail('download_setup_required',503);
 const key=await crypto.subtle.importKey('raw',bytes.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function createDownloads({now=()=>Date.now(),fetch=globalThis.fetch,getJSON}){
 async function issue(env,{submissionId,email,phone,scope='direct',token=random(),revoke=true,expiresAt}){
  if(scope!=='direct')fail('download_unavailable',410);
  const digest=await hash(token),previous=await env.ONBOARDING_DB.prepare('SELECT id,expires_at FROM onboarding_downloads WHERE token_hash=?1').bind(digest).first();if(previous)return {id:previous.id,token,expiresAt:previous.expires_at};
  const id=crypto.randomUUID(),expires=expiresAt||now()+10*60000;
  await env.ONBOARDING_DB.prepare('INSERT INTO onboarding_downloads (id,token_hash,submission_id,scope,email,phone,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8) ON CONFLICT(token_hash) DO NOTHING').bind(id,digest,submissionId,scope,email,phone||null,now(),expires).run();
  return {id,token,expiresAt:expires};
 }
 async function resolve(env,token,{verified=false}={}){
  if(!tokenOK(token))fail('download_unavailable',410);
  const digest=await hash(token);let grant=await env.ONBOARDING_DB.prepare('SELECT * FROM onboarding_downloads WHERE token_hash=?1').bind(digest).first();
  if(!grant||grant.scope!=='direct'||grant.used_at||grant.revoked_at||grant.expires_at<=now())fail('download_unavailable',410);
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
  const manifest=await getJSON(env,row.manifest_key),record=await getJSON(env,`submissions/${row.id}/record.json`);
  const portalAvailable=!!await env.ONBOARDING_DB.prepare("SELECT p.client_id FROM planner_profiles p JOIN planner_passkeys k ON k.client_id=p.client_id WHERE p.client_id=?1 AND p.enabled=1 AND k.revoked_at IS NULL LIMIT 1").bind(row.client_id).first();
  return {portalAvailable,paymentExemption:await paymentExemption(env,row.client_id),id:row.id,kind:row.kind,portalOnly:row.kind==='questionnaire',files:(row.kind==='questionnaire'?[]:manifest.files.filter(file=>!file.ownerOnly&&(file.id!=='contract-final'||row.contract_state.startsWith('complete')))).map(({key,...file})=>file),paymentRoute:row.kind==='contract'&&!row.contract_state.startsWith('complete')?null:row.payment_route,paymentStatus:row.payment_status,contractState:row.contract_state,startDate:record.snapshot.startDate,offer:record.snapshot.offer||{monthlyMinor:record.snapshot.monthlyFee},singleUse:false,paymentMethod:row.payment_method||record.data.paymentMethodPreference,offerExpiresAt:row.offer_expires_at,paymentToken:row.contract_state.startsWith('complete')&&['stripe','bank_transfer'].includes(row.payment_route)?await paymentAccess(env,row):null};
 }
 async function bundle(env,token,context){
  const {grant,row}=await resolve(env,token,{verified:true});if(row.kind==='questionnaire')fail('app_authentication_required',403);const manifest=await getJSON(env,row.manifest_key),files=manifest.files.filter(file=>!file.ownerOnly&&(file.id!=='contract-final'||row.contract_state.startsWith('complete')));
  let changed=false;for(const file of files){const source=await env.ONBOARDING_FILES.get(file.key);if(!source)fail('document_not_available',404);const secured=await secureAttachment(env,file,source,fetch);changed=changed||secured.changed;await secured.object.body.cancel();}
  if(changed){await env.ONBOARDING_FILES.put(row.manifest_key,JSON.stringify(manifest),{httpMetadata:{contentType:'application/json'}});await env.ONBOARDING_DB.prepare('UPDATE onboarding_submissions SET sync_revision=sync_revision+1 WHERE id=?1').bind(row.id).run();}
  const consumed=await env.ONBOARDING_DB.prepare('UPDATE onboarding_downloads SET used_at=?1,otp_hash=NULL WHERE id=?2 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>?1 RETURNING id').bind(now(),grant.id).first();if(!consumed)fail('download_unavailable',410);
  const zip=zipFiles(files,file=>env.ONBOARDING_FILES.get(file.key));if(context?.waitUntil)context.waitUntil(zip.completion);
  return new Response(zip.body,{headers:{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${row.kind}-documents.zip"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }

 return {issue,resolve,info,bundle,paymentAccess,paymentRow};
}
