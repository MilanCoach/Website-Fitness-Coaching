import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {hash,random,json,fail,clean} from './onboarding-core.js';
import {uid} from '../assets/planner/model.js';
import {keyedToken} from './onboarding-downloads.js';
import {createWhatsAppVerification,automaticIdentityWhatsApp} from './whatsapp-verification.js';
import {whatsappMessage} from './whatsapp-mode.js';
import {sendDownloadCode} from './onboarding-whatsapp.js';
const SESSION_AGE=7*86400000,IDLE=60*60000;
export const clientCookie=request=>request.headers.get('Cookie')?.split(';').map(part=>part.trim()).find(part=>part.startsWith('mg_client='))?.slice(10)||'';
const cookie=(token,url,age=SESSION_AGE/1000)=>'mg_client='+token+'; Path=/api/onboarding/client; HttpOnly; SameSite=Strict; Max-Age='+age+(new URL(url).protocol==='https:'?'; Secure':'');
const b64=bytes=>btoa(String.fromCharCode(...bytes));
const bytes=value=>Uint8Array.from(atob(value),char=>char.charCodeAt(0));
export function createPlannerAuth({now=()=>Date.now(),mail,fetch=globalThis.fetch,webauthn={generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse}}={}){
 const db=env=>env.ONBOARDING_DB;
 const whatsapp=createWhatsAppVerification({now,fetch});
 const relyingParty=(env,origin)=>{const requested=new URL(origin),legacy=env.DOMAIN_MIGRATION_STAGE==='pwa'&&origin===env.DOMAIN_LEGACY_CLIENT_ORIGIN;const configured=legacy?requested:new URL(env.CLIENT_PORTAL_ORIGIN||env.ONBOARDING_ORIGIN||origin);if(configured.origin!==origin)fail('portal_origin_mismatch',403);if(configured.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(configured.hostname))fail('portal_https_required',503);return {rpID:configured.hostname,origin:configured.origin};};
 async function active(env,id){const c=await db(env).prepare("SELECT c.id,c.name,c.email,c.status,c.portal_access_until FROM coaching_clients c JOIN planner_profiles p ON p.client_id=c.id WHERE c.id=?1 AND c.deleted_at IS NULL AND c.deleted_at IS NULL AND p.enabled=1 AND (c.status<>'left' OR c.portal_access_until>?2)").bind(id,now()).first();if(!c)fail('client_sign_in_required',401);return c;}
 async function issueEnrolment(env,id,actor,origin,{recovery=false,identityVerified=false,automatic=false,manualDelivery=false,manualAudit=null}={}){
  // Invitations follow the configured client origin even when issued from the
  // new public website. WebAuthn verification still checks its exact origin.
  origin=env.CLIENT_PORTAL_ORIGIN||origin;
  if(manualDelivery&&(!identityVerified||automatic||!manualAudit))fail('verify_client_identity_first');
  if(!identityVerified&&!automatic)fail('verify_client_identity_first');const client=await active(env,id);if(client.status==='left')fail('client_downloads_only',403);relyingParty(env,origin);
  const count=await db(env).prepare('SELECT COUNT(*) AS n FROM planner_passkeys WHERE client_id=?1 AND revoked_at IS NULL').bind(id).first();if(count.n&&!recovery&&!(env.DOMAIN_MIGRATION_STAGE==='pwa'&&!(await db(env).prepare('SELECT id FROM planner_passkeys WHERE client_id=?1 AND rp_id=?2 AND revoked_at IS NULL LIMIT 1').bind(id,new URL(origin).hostname).first())))fail('client_already_has_passkey',409);
  const contact=await whatsapp.target(env,id),token=random(),invitationId=uid(),expiresAt=now()+7*86400000;
  const url=origin+(env.DOMAIN_MIGRATION_STAGE==='pwa'?'/#setup=':'/client#setup=')+token;
  const job={id:'portal-setup-'+invitationId,kind:'portalSetup',to:client.email,variables:{actionUrl:url}};
  await db(env).batch([db(env).prepare('UPDATE planner_enrolments SET revoked_at=?1 WHERE client_id=?2 AND used_at IS NULL AND revoked_at IS NULL').bind(now(),id),db(env).prepare('INSERT INTO planner_enrolments (id,client_id,token_hash,created_at,expires_at,created_by,recovery,phone,email) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)').bind(invitationId,id,await hash(token),now(),expiresAt,actor,recovery?1:0,contact.phone||null,client.email),...(!manualDelivery&&mail?.statements?mail.statements(env,[job]):[]),...(manualDelivery?[manualAudit]:[])]);
  if(!manualDelivery&&mail&&!mail.statements)await mail.enqueue(env,job.id,job.kind,job.to,job.variables);
  return {id:invitationId,url,expiresAt,recovery,emailQueued:!manualDelivery&&!!mail,...(manualDelivery?{manualDelivery:true,email:client.email}:{})};
 }
 async function ensureEnrolment(env,id,origin){
  const existing=await db(env).prepare('SELECT id FROM planner_enrolments WHERE client_id=?1 LIMIT 1').bind(id).first();
  const keys=await db(env).prepare('SELECT id FROM planner_passkeys WHERE client_id=?1 AND revoked_at IS NULL LIMIT 1').bind(id).first();
  if(existing||keys)return;
  return issueEnrolment(env,id,'Contract signed',origin,{automatic:true});
 }
 async function enrolment(env,token){const row=typeof token==='string'&&token.length===64?await db(env).prepare('SELECT e.* FROM planner_enrolments e JOIN coaching_clients c ON c.id=e.client_id WHERE e.token_hash=?1 AND e.used_at IS NULL AND e.revoked_at IS NULL AND e.expires_at>?2 AND e.email=c.email').bind(await hash(token),now()).first():null;if(!row)fail('setup_invitation_unavailable',410);await active(env,row.client_id);return row;}
 async function setupContext(env,token){const invitation=await enrolment(env,token),c=await active(env,invitation.client_id),contact=await whatsapp.target(env,c.id),[local,domain]=c.email.split('@');return {name:c.name,emailHint:local.slice(0,2)+'…@'+domain,recovery:!!invitation.recovery,codeRequired:true,whatsappVerified:!!contact.verifiedAt&&contact.phone===invitation.phone,phoneHint:contact.phone?contact.phone.slice(0,3)+' •••• '+contact.phone.slice(-3):'',codeRequested:!!invitation.code_requested_at,deliveryMode:automaticIdentityWhatsApp(env)?'api':'manual'};}
 async function requestSetupCode(env,token,origin){
  const invitation=await enrolment(env,token),contact=await whatsapp.target(env,invitation.client_id);
  if(!contact.verifiedAt||contact.phone!==invitation.phone)fail('verified_whatsapp_required',409);
  const window=invitation.code_request_window>now()-3600000?invitation.code_request_window:now(),count=window===invitation.code_request_window?invitation.code_request_count:0;
  if(invitation.code_requested_at>now()-60000||count>=5)fail('verification_rate_limited',429);
  const row=await db(env).prepare('UPDATE planner_enrolments SET code_requested_at=?1,code_expires_at=?2,code_generation=code_generation+1,code_request_window=?3,code_request_count=?4,verification_attempts=0 WHERE id=?5 AND used_at IS NULL AND revoked_at IS NULL AND (code_requested_at IS NULL OR code_requested_at<=?6) RETURNING *').bind(now(),now()+10*60000,window,count+1,invitation.id,now()-60000).first();
  if(!row)fail('verification_rate_limited',429);
  const code=(await keyedToken(env,'portal-code:'+row.id+':'+row.code_generation)).slice(0,10).toUpperCase();
  await db(env).prepare('UPDATE planner_enrolments SET verification_hash=?1 WHERE id=?2 AND code_generation=?3').bind(await hash(row.token_hash+':'+code),row.id,row.code_generation).run();
  if(automaticIdentityWhatsApp(env))await sendDownloadCode({...env,WHATSAPP_DELIVERY_MODE:'api'},contact.phone,code,fetch);
  else if(mail)await mail.enqueue(env,'portal-code-request-'+row.id+'-'+row.code_generation,'manualMessageReady',env.MAIL_TO,{actionUrl:origin+'/admin#view=client&id='+invitation.client_id});
  return {ok:true,deliveryMode:automaticIdentityWhatsApp(env)?'api':'manual',expiresAt:row.code_expires_at};
 }
 async function manualSetupCode(env,id){
  const invitation=await db(env).prepare('SELECT * FROM planner_enrolments WHERE id=?1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>?2 AND code_expires_at>?2').bind(id,now()).first();
  if(!invitation||!invitation.code_requested_at)fail('setup_code_not_requested',409);
  const contact=await whatsapp.target(env,invitation.client_id);if(!contact.verifiedAt||contact.phone!==invitation.phone)fail('verified_whatsapp_required',409);
  const code=(await keyedToken(env,'portal-code:'+invitation.id+':'+invitation.code_generation)).slice(0,10).toUpperCase(),formatted=code.slice(0,5)+'-'+code.slice(5);
  return {...whatsappMessage(contact.phone,'Your Milan Grubor Coaching passkey setup code is '+formatted+'. It expires in 10 minutes. Enter it only on your private passkey setup page.'),expiresAt:invitation.code_expires_at};
 }
 async function verifySetupCode(env,invitation,input){
  const code=String(input.setupCode||'').replace(/[-\s]/g,'').toUpperCase();
  const contact=await whatsapp.target(env,invitation.client_id);
  if(!contact.verifiedAt||contact.phone!==invitation.phone)fail('verified_whatsapp_required',409);
  if(!invitation.code_requested_at||invitation.code_expires_at<=now())fail('setup_code_expired',410);
  if(!invitation.verification_hash||invitation.verification_attempts>=5)fail('setup_invitation_unavailable',410);
  if(!/^[A-F0-9]{10}$/.test(code)||await hash(invitation.token_hash+':'+code)!==invitation.verification_hash){
   await db(env).prepare('UPDATE planner_enrolments SET verification_attempts=verification_attempts+1,revoked_at=CASE WHEN verification_attempts>=4 THEN ?1 ELSE revoked_at END WHERE id=?2 AND used_at IS NULL').bind(now(),invitation.id).run();
   fail('setup_code_invalid',400);
  }
 }
 async function challenge(env,{clientId=null,kind,enrolmentId=null,options}){const id=random();try{await db(env).prepare('INSERT INTO planner_auth_challenges (id,client_id,challenge,kind,enrolment_id,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7)').bind(id,clientId,options.challenge,kind,enrolmentId,now(),now()+300000).run();}catch(error){if(/no such table|no such column|does not exist/i.test(error.message||''))fail('client_portal_setup_required',503);throw error;}return {challengeId:id,options};}
 async function registrationOptions(env,input,origin,sessionClient=null){
  const rp=relyingParty(env,origin),invitation=input.setupToken?await enrolment(env,input.setupToken):null;
  if(!invitation&&!sessionClient)fail('client_sign_in_required',401);const id=invitation?.client_id||sessionClient.client_id;
  if(sessionClient&&!invitation&&sessionClient.sessionCreatedAt<now()-5*60000)fail('sign_in_again_to_add_passkey',401);
  const c=await active(env,id),keys=(await db(env).prepare('SELECT id,transports FROM planner_passkeys WHERE client_id=?1 AND revoked_at IS NULL').bind(id).all()).results||[];
  if(invitation)await verifySetupCode(env,invitation,input);
  const options=await webauthn.generateRegistrationOptions({extensions:{prf:{}},rpName:'MG Coaching',rpID:rp.rpID,userID:new TextEncoder().encode(id),userName:c.email,userDisplayName:c.name,attestationType:'none',supportedAlgorithmIDs:[-7,-257],authenticatorSelection:{residentKey:'required',userVerification:'required'},excludeCredentials:keys.map(key=>({id:key.id,transports:JSON.parse(key.transports)})),timeout:120000});
  return challenge(env,{clientId:id,kind:'registration',enrolmentId:invitation?.id||null,options});
 }
 async function getChallenge(env,id,kind){const row=typeof id==='string'&&id.length===64?await db(env).prepare('SELECT * FROM planner_auth_challenges WHERE id=?1 AND kind=?2 AND used_at IS NULL AND expires_at>?3').bind(id,kind,now()).first():null;if(!row)fail('passkey_challenge_expired',401);return row;}
 async function sessionResponse(request,env,{clientId,challengeId,credentialId,enrolmentId=null,verificationHash=null,statements=[]}){
  const installationId=request.headers.get('X-MG-Installation')||null;if(installationId){const installation=await db(env).prepare('SELECT client_id,revoked_at FROM pwa_installations WHERE id=?1').bind(installationId).first();if(!installation||installation.client_id!==clientId||installation.revoked_at)fail('installation_recovery_required',403);}
  const token=random(),digest=await hash(token),stamp=now();
  const result=await db(env).batch([
   db(env).prepare('UPDATE planner_auth_challenges SET used_at=?1,consumed_by=?2 WHERE id=?3 AND used_at IS NULL AND expires_at>?1 AND (?4 IS NULL OR EXISTS(SELECT 1 FROM planner_enrolments e JOIN coaching_clients c ON c.id=e.client_id WHERE e.id=?4 AND e.used_at IS NULL AND e.revoked_at IS NULL AND e.expires_at>?1 AND e.code_expires_at>?1 AND e.verification_hash=?5 AND e.phone=c.whatsapp_phone AND e.phone=c.whatsapp_verified_phone AND c.whatsapp_verified_at IS NOT NULL AND e.email=c.email)) RETURNING id').bind(stamp,digest,challengeId,enrolmentId,verificationHash),
   ...statements.map(make=>make(digest)),
   db(env).prepare('UPDATE planner_sessions SET revoked_at=?1 WHERE client_id=?2 AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM planner_auth_challenges WHERE id=?3 AND consumed_by=?4)').bind(stamp,clientId,challengeId,digest),
   db(env).prepare('INSERT INTO planner_sessions (token_hash,client_id,created_at,expires_at,last_activity_at,credential_id,installation_id) SELECT ?1,?2,?3,?4,?3,?6,?7 WHERE EXISTS(SELECT 1 FROM planner_auth_challenges WHERE id=?5 AND consumed_by=?1) AND EXISTS(SELECT 1 FROM planner_passkeys WHERE id=?6 AND client_id=?2 AND revoked_at IS NULL) RETURNING token_hash').bind(digest,clientId,stamp,stamp+SESSION_AGE,challengeId,credentialId,installationId)
  ]);
  if(!result[0].results?.length||!result.at(-1).results?.length)fail('passkey_challenge_expired',401);const response=json({ok:true,serverNow:stamp});response.headers.set('Set-Cookie',cookie(token,request.url));return response;
 }
 async function registrationVerify(request,env,input,origin,sessionClient=null){
  const rp=relyingParty(env,origin),c=await getChallenge(env,input.challengeId,'registration');let invitation;
  if(c.enrolment_id){invitation=await enrolment(env,input.setupToken);if(invitation.id!==c.enrolment_id)fail('setup_invitation_unavailable',410);await verifySetupCode(env,invitation,input);}else if(!sessionClient||sessionClient.client_id!==c.client_id||sessionClient.sessionCreatedAt<now()-5*60000)fail('client_sign_in_required',401);
  let result;try{result=await webauthn.verifyRegistrationResponse({response:input.response,expectedChallenge:c.challenge,expectedOrigin:rp.origin,expectedRPID:rp.rpID,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]});}catch{fail('passkey_verification_failed',401);}if(!result.verified||!result.registrationInfo)fail('passkey_verification_failed',401);
  const info=result.registrationInfo,key=info.credential,label=clean(input.label||'Passkey',100),statements=[];
  // Every mutation is gated by this ceremony's unique consumed_by value.
  const gate='EXISTS(SELECT 1 FROM planner_auth_challenges WHERE id=?1 AND consumed_by=?2)';
  if(invitation){
   statements.push(digest=>db(env).prepare('UPDATE planner_enrolments SET used_at=?3,consumed_by=?2 WHERE id=?4 AND used_at IS NULL AND '+gate).bind(c.id,digest,now(),invitation.id));
   if(invitation.recovery){statements.push(digest=>db(env).prepare('UPDATE planner_passkeys SET revoked_at=?3 WHERE client_id=?4 AND revoked_at IS NULL AND '+gate).bind(c.id,digest,now(),c.client_id));statements.push(digest=>db(env).prepare('UPDATE planner_sessions SET revoked_at=?3 WHERE client_id=?4 AND '+gate).bind(c.id,digest,now(),c.client_id));}
  }
  statements.push(digest=>db(env).prepare('INSERT INTO planner_passkeys (id,client_id,public_key,counter,transports,device_type,backed_up,label,created_at,rp_id) SELECT ?3,?4,?5,?6,?7,?8,?9,?10,?11,?12 WHERE '+gate).bind(c.id,digest,key.id,c.client_id,b64(key.publicKey),key.counter,JSON.stringify(key.transports||[]),info.credentialDeviceType,info.credentialBackedUp?1:0,label,now(),rp.rpID));
  return sessionResponse(request,env,{clientId:c.client_id,challengeId:c.id,credentialId:key.id,enrolmentId:invitation?.id||null,verificationHash:invitation?.verification_hash||null,statements});
 }
 async function authenticationOptions(env,origin){const rp=relyingParty(env,origin),options=await webauthn.generateAuthenticationOptions({rpID:rp.rpID,userVerification:'required',allowCredentials:[],timeout:120000});return challenge(env,{kind:'authentication',options});}
 async function authenticationVerify(request,env,input,origin){
  const rp=relyingParty(env,origin),c=await getChallenge(env,input.challengeId,'authentication'),key=await db(env).prepare('SELECT * FROM planner_passkeys WHERE id=?1 AND revoked_at IS NULL').bind(String(input.response?.id||'').slice(0,2000)).first();if(!key||key.rp_id&&key.rp_id!==rp.rpID||!key.rp_id&&env.DOMAIN_MIGRATION_STAGE==='pwa'&&origin!==env.DOMAIN_LEGACY_CLIENT_ORIGIN)fail('passkey_verification_failed',401);await active(env,key.client_id);
  let result;try{result=await webauthn.verifyAuthenticationResponse({response:input.response,expectedChallenge:c.challenge,expectedOrigin:rp.origin,expectedRPID:rp.rpID,requireUserVerification:true,credential:{id:key.id,publicKey:bytes(key.public_key),counter:key.counter,transports:JSON.parse(key.transports)}});}catch{fail('passkey_verification_failed',401);}if(!result.verified)fail('passkey_verification_failed',401);
  return sessionResponse(request,env,{clientId:key.client_id,challengeId:c.id,credentialId:key.id,statements:[digest=>db(env).prepare('UPDATE planner_passkeys SET counter=?3,last_used_at=?4 WHERE id=?5 AND counter=?6 AND EXISTS(SELECT 1 FROM planner_auth_challenges WHERE id=?1 AND consumed_by=?2)').bind(c.id,digest,result.authenticationInfo.newCounter,now(),key.id,key.counter)]});
 }
 async function identity(request,env,{touch=false}={}){const token=clientCookie(request);if(!token)fail('client_sign_in_required',401);const row=await db(env).prepare("SELECT s.client_id,s.created_at AS sessionCreatedAt,s.credential_id AS credentialId,s.token_hash AS sessionTokenHash,s.installation_id AS installationId,c.name,c.email,c.language,c.status,c.portal_access_until,p.preferences,p.guides,p.revision FROM planner_sessions s JOIN coaching_clients c ON c.id=s.client_id JOIN planner_profiles p ON p.client_id=c.id WHERE s.token_hash=?1 AND s.revoked_at IS NULL AND s.expires_at>?2 AND s.last_activity_at>?3 AND (s.credential_id IS NULL OR EXISTS(SELECT 1 FROM planner_passkeys k WHERE k.id=s.credential_id AND k.revoked_at IS NULL)) AND (s.installation_id IS NULL OR EXISTS(SELECT 1 FROM pwa_installations d WHERE d.id=s.installation_id AND d.revoked_at IS NULL)) AND p.enabled=1 AND (c.status<>'left' OR c.portal_access_until>?2)").bind(await hash(token),now(),now()-IDLE).first();if(!row)fail('client_sign_in_required',401);if(touch)await db(env).prepare('UPDATE planner_sessions SET last_activity_at=?1 WHERE token_hash=?2').bind(now(),await hash(token)).run();return {...row,preferences:JSON.parse(row.preferences),guides:JSON.parse(row.guides)};}
 async function logout(request,env){const token=clientCookie(request);if(token)await db(env).prepare('DELETE FROM planner_sessions WHERE token_hash=?1').bind(await hash(token)).run();const response=json({ok:true});response.headers.set('Set-Cookie',cookie('',request.url,0));return response;}
 async function cleanup(env){await db(env).batch([db(env).prepare('DELETE FROM planner_auth_challenges WHERE expires_at<?1').bind(now()-86400000),db(env).prepare('DELETE FROM planner_enrolments WHERE expires_at<?1').bind(now()-30*86400000),db(env).prepare('DELETE FROM planner_sessions WHERE expires_at<?1 OR revoked_at IS NOT NULL').bind(now()),db(env).prepare('DELETE FROM planner_checkin_access WHERE expires_at<=?1').bind(now())]);}
 return {issueEnrolment,ensureEnrolment,setupContext,requestSetupCode,manualSetupCode,registrationOptions,registrationVerify,authenticationOptions,authenticationVerify,identity,logout,cleanup};
}
