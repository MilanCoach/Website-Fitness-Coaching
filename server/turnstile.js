import {hash,random,fail,DAY} from './onboarding-core.js';
const endpoint='https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const turnstileSettings=(env,origin)=>({siteKey:env.TURNSTILE_SITE_KEY||null,hostname:new URL(origin).hostname,required:true,adminAuth:{accessEnabled:!!(env.ONBOARDING_ACCESS_ISSUER||env.ONBOARDING_ACCESS_AUD),logoutUrl:env.ONBOARDING_ACCESS_ISSUER?origin+'/cdn-cgi/access/logout':null}});
export async function verifyTurnstile(request,env,token,action,fetcher=globalThis.fetch){
 if(!env.TURNSTILE_SITE_KEY||!env.TURNSTILE_SECRET_KEY)fail('turnstile_setup_required',503);
 if(typeof token!=='string'||!token||token.length>2048)fail('turnstile_required',400);
 const body={secret:env.TURNSTILE_SECRET_KEY,response:token,idempotency_key:crypto.randomUUID()},ip=request.headers.get('CF-Connecting-IP');if(ip)body.remoteip=ip;
 let response,result;try{response=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000),redirect:'error'});result=await response.json();}catch{fail('turnstile_unavailable',503);}
 const hostname=env.TURNSTILE_HOSTNAME||new URL(request.url).hostname;
 if(!response.ok||result.success!==true||result.hostname!==hostname||result.action!==action)fail('turnstile_verification_failed',400);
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
