import {hash,random,json,fail,adminIdentity} from './onboarding-core.js';
export const ADMIN_IDLE=10*60*1000;
const cookie=(token,url,seconds=600)=>'mg_admin='+token+'; Path=/api/onboarding/admin; HttpOnly; SameSite=Strict; Max-Age='+seconds+(new URL(url).protocol==='https:'?'; Secure':'');
export const sessionToken=request=>request.headers.get('Cookie')?.split(';').map(part=>part.trim()).find(part=>part.startsWith('mg_admin='))?.slice(9)||'';
export async function loginAdmin(request,env,password,now){
 const identityRequest=new Request(request.url,{headers:{Authorization:'Bearer '+(password||''),...(request.headers.get('Cf-Access-Jwt-Assertion')?{'Cf-Access-Jwt-Assertion':request.headers.get('Cf-Access-Jwt-Assertion')}:{})}});
 const owner=await adminIdentity(identityRequest,env,{login:true,now});const token=random();
 await env.ONBOARDING_DB.batch([env.ONBOARDING_DB.prepare('DELETE FROM onboarding_admin_sessions WHERE owner=?1').bind(owner),env.ONBOARDING_DB.prepare('INSERT INTO onboarding_admin_sessions (token_hash,owner,created_at,last_activity_at,expires_at) VALUES (?1,?2,?3,?3,?4)').bind(await hash(token),owner,now,now+ADMIN_IDLE)]);
 const response=json({ok:true,expiresAt:now+ADMIN_IDLE,serverNow:now});response.headers.set('Set-Cookie',cookie(token,request.url));return response;
}
export async function keepAdmin(request,env,now){
 const token=sessionToken(request);if(!token)fail('unauthorised',401);
 const row=await env.ONBOARDING_DB.prepare('UPDATE onboarding_admin_sessions SET last_activity_at=?1,expires_at=?2 WHERE token_hash=?3 AND expires_at>?1 RETURNING owner').bind(now,now+ADMIN_IDLE,await hash(token)).first();if(!row)fail('unauthorised',401);
 const response=json({ok:true,expiresAt:now+ADMIN_IDLE,serverNow:now});response.headers.set('Set-Cookie',cookie(token,request.url));return response;
}
export async function logoutAdmin(request,env){
 const token=sessionToken(request);if(token)await env.ONBOARDING_DB.prepare('DELETE FROM onboarding_admin_sessions WHERE token_hash=?1').bind(await hash(token)).run();
 const response=json({ok:true});response.headers.set('Set-Cookie',cookie('',request.url,0));return response;
}
