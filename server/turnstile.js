import {hash,random,fail,DAY} from './onboarding-core.js';
const endpoint='https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const turnstileSettings=(env,origin)=>({siteKey:env.TURNSTILE_SITE_KEY||null,hostname:new URL(origin).hostname,required:true,syncProtocol:2,adminAuth:{accessRequired:env.ONBOARDING_REQUIRE_ACCESS==='true',accessEnabled:!!(env.ONBOARDING_ACCESS_ISSUER||env.ONBOARDING_ACCESS_AUD),logoutUrl:env.ONBOARDING_ACCESS_ISSUER?origin+'/cdn-cgi/access/logout':null}});
export async function verifyTurnstile(request,env,token,action,fetcher=globalThis.fetch){
 if(!env.TURNSTILE_SITE_KEY||!env.TURNSTILE_SECRET_KEY)fail('turnstile_setup_required',503);
 if(typeof token!=='string'||!token||token.length>2048)fail('turnstile_required',400);
 const reference=crypto.randomUUID(),body={secret:env.TURNSTILE_SECRET_KEY,response:token,idempotency_key:reference},ip=request.headers.get('CF-Connecting-IP');if(ip)body.remoteip=ip;
 let response,result,stage='network';
 for(let attempt=0;attempt<2;attempt++){
  try{response=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000),redirect:'manual'});stage='response';result=await response.json();if((response.status>=500||response.status===429||result['error-codes']?.includes('internal-error'))&&attempt===0)continue;break;}catch{if(attempt===0)continue;}
 }
 const codes=Array.isArray(result?.['error-codes'])?result['error-codes'].filter(value=>typeof value==='string').slice(0,8):[];
 const requestHostname=new URL(request.url).hostname;
 const allowedHostnames=String(env.TURNSTILE_HOSTNAMES||'').split(',').map(value=>value.trim()).filter(Boolean);
 const hostname=allowedHostnames.length?requestHostname:(env.TURNSTILE_HOSTNAME||requestHostname);
 let code,status=400;if(!result||!response?.ok){code='turnstile_unavailable';status=503;}else if(codes.some(value=>['missing-input-secret','invalid-input-secret'].includes(value))){code='turnstile_configuration_invalid';status=503;}else if(result.success!==true){code=codes.includes('internal-error')?'turnstile_unavailable':'turnstile_verification_failed';if(code==='turnstile_unavailable')status=503;}else if((allowedHostnames.length&&!allowedHostnames.includes(requestHostname))||result.hostname!==hostname){code='turnstile_hostname_mismatch';status=503;}else if(result.action!==action){code='turnstile_action_mismatch';status=503;}
 if(code){
  const diagnostic={at:Date.now(),code,stage,httpStatus:response?.status||null,providerCodes:codes,reference};console.error('Turnstile verification',JSON.stringify(diagnostic));
  try{await env.ONBOARDING_DB?.prepare("INSERT INTO coaching_settings (key,value,updated_at) VALUES ('turnstile_last_error',?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(JSON.stringify(diagnostic),diagnostic.at).run();}catch{}
  try{fail(code,status);}catch(error){error.requestId=reference;throw error;}
 }
 return true;
}
export function submissionProofs({now=()=>Date.now(),fetch=globalThis.fetch,verify=verifyTurnstile}={}){
 async function issue(request,env,{inviteId,attempt,token,action}){
  if(!/^[a-f0-9]{64}$/.test(attempt||''))fail('invalid_submission_key');await verify(request,env,token,action,fetch);
  const proof=random(),id=crypto.randomUUID(),expires=now()+10*60000;
  await env.ONBOARDING_DB.prepare('INSERT INTO coaching_submission_proofs (id,proof_hash,invite_id,attempt_hash,action,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7)').bind(id,await hash(proof),inviteId,await hash(attempt),action,now(),expires).run();
  return {proof,expiresAt:expires};
 }
 async function validate(env,{proof,inviteId,attempt,action}){
  if(!/^[a-f0-9]{64}$/.test(proof||'')||!/^[a-f0-9]{64}$/.test(attempt||''))fail('submission_verification_required',403);
  const row=await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_submission_proofs WHERE proof_hash=?1 AND invite_id=?2 AND attempt_hash=?3 AND action=?4 AND used_at IS NULL AND expires_at>?5').bind(await hash(proof),inviteId,await hash(attempt),action,now()).first();if(!row)fail('submission_verification_required',403);return row;
 }
 async function cleanup(env){await env.ONBOARDING_DB.prepare('DELETE FROM coaching_submission_proofs WHERE expires_at<?1 OR used_at<?2').bind(now(),now()-DAY).run();}
 return {issue,validate,cleanup};
}
