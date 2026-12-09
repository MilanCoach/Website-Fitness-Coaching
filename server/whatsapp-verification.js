import {fail, hash, tokenOK} from './onboarding-core.js';
import {keyedToken} from './onboarding-downloads.js';
import {whatsappMessage} from './whatsapp-mode.js';
import {parsePhoneNumberFromString} from 'libphonenumber-js/max';

// Enable only when the seven.io sender and approved templates are released.
export function automaticIdentityWhatsApp(_env) {
  // return _env.WHATSAPP_DELIVERY_MODE === 'api';
  return false;
}

export async function sendNumberVerification(env, phone, url, fetcher=globalThis.fetch) {
  if(!env.SEVEN_API_KEY||!env.SEVEN_WHATSAPP_FROM||!env.SEVEN_WHATSAPP_VERIFY_TEMPLATE)fail('whatsapp_setup_required',503);
  const response=await fetcher('https://gateway.seven.io/api/waba/messages',{method:'POST',headers:{'X-Api-Key':env.SEVEN_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.SEVEN_WHATSAPP_FROM.replace(/\D/g,''),to:phone.replace(/\D/g,''),type:'template',template:env.SEVEN_WHATSAPP_VERIFY_TEMPLATE,language:env.SEVEN_WHATSAPP_LANGUAGE||'en',components:{body:[{type:'text',text:url}]}}),signal:AbortSignal.timeout(15000),redirect:'manual'});
  const result=await response.json();if(!response.ok||result.success===false||result.error_code||result.error_message)fail('whatsapp_delivery_failed',503);
}

export function createWhatsAppVerification({now=()=>Date.now(),fetch=globalThis.fetch}={}) {
  const db=env=>env.ONBOARDING_DB;
  async function target(env,clientId) {
    const client=await db(env).prepare('SELECT id,name,whatsapp_phone,whatsapp_verified_at,whatsapp_verified_phone FROM coaching_clients WHERE id=?1').bind(clientId).first();
    if(client)return {id:client.id,name:client.name,phone:client.whatsapp_phone,verifiedAt:client.whatsapp_verified_phone===client.whatsapp_phone?client.whatsapp_verified_at:null};
    const applicant=await db(env).prepare("SELECT client_id,name,whatsapp_phone,whatsapp_verified_at FROM coaching_applicants WHERE client_id=?1 AND status='applicant'").bind(clientId).first();
    if(!applicant)fail('client_not_found',404);
    return {id:applicant.client_id,name:applicant.name,phone:applicant.whatsapp_phone,verifiedAt:applicant.whatsapp_verified_at};
  }
  async function issue(env,clientId,origin) {
    const contact=await target(env,clientId),parsed=contact.phone&&parsePhoneNumberFromString(contact.phone,{extract:false});if(!parsed?.isValid())fail('verification_phone_missing',409);
    const existing=await db(env).prepare('SELECT * FROM coaching_whatsapp_verifications WHERE client_id=?1 AND phone=?2 AND expires_at>?3 AND revoked_at IS NULL AND verified_at IS NULL ORDER BY created_at DESC LIMIT 1').bind(clientId,parsed.number,now()).first();
    const id=existing?.id||crypto.randomUUID(),token=await keyedToken(env,'whatsapp-number:'+id);
    if(!existing)await db(env).batch([
      db(env).prepare('UPDATE coaching_whatsapp_verifications SET revoked_at=?1 WHERE client_id=?2 AND revoked_at IS NULL AND verified_at IS NULL').bind(now(),clientId),
      db(env).prepare('INSERT INTO coaching_whatsapp_verifications(id,client_id,phone,token_hash,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6)').bind(id,clientId,parsed.number,await hash(token),now(),now()+86400000)
    ]);
    const url=origin+'/onboarding/verify-whatsapp#token='+token;
    // Future automatic delivery. Kept off until seven.io is released:
    // if (automaticIdentityWhatsApp(env)) await sendNumberVerification(env, parsed.number, url, fetch);
    return {...whatsappMessage(parsed.number,'Hello '+contact.name+', confirm your WhatsApp number for Milan Grubor Coaching: '+url),url,expiresAt:existing?.expires_at||now()+86400000};
  }
  async function resolve(env,token) {
    if(!tokenOK(token))fail('verification_link_unavailable',410);
    const row=await db(env).prepare('SELECT * FROM coaching_whatsapp_verifications WHERE token_hash=?1 AND expires_at>?2 AND revoked_at IS NULL').bind(await hash(token),now()).first();
    if(!row)fail('verification_link_unavailable',410);
    const contact=await target(env,row.client_id);if(contact.phone!==row.phone)fail('verification_link_unavailable',410);
    return row;
  }
  async function info(env,token) {const row=await resolve(env,token);return {phoneHint:row.phone.slice(0,3)+' •••• '+row.phone.slice(-3),verified:!!row.verified_at};}
  async function confirm(env,token) {
    const row=await resolve(env,token);
    if(!row.verified_at)await db(env).batch([
      db(env).prepare('UPDATE coaching_whatsapp_verifications SET verified_at=?1 WHERE id=?2 AND verified_at IS NULL AND revoked_at IS NULL AND expires_at>?1').bind(now(),row.id),
      db(env).prepare('UPDATE coaching_clients SET whatsapp_verified_at=?1,whatsapp_verified_phone=?2 WHERE id=?3 AND whatsapp_phone=?2 AND EXISTS(SELECT 1 FROM coaching_whatsapp_verifications WHERE id=?4 AND verified_at IS NOT NULL AND revoked_at IS NULL)').bind(now(),row.phone,row.client_id,row.id),
      db(env).prepare('UPDATE coaching_applicants SET whatsapp_verified_at=?1 WHERE client_id=?2 AND whatsapp_phone=?3 AND EXISTS(SELECT 1 FROM coaching_whatsapp_verifications WHERE id=?4 AND verified_at IS NOT NULL AND revoked_at IS NULL)').bind(now(),row.client_id,row.phone,row.id)
    ]);
    return {ok:true};
  }
  async function cleanup(env){if(db(env))await db(env).prepare('DELETE FROM coaching_whatsapp_verifications WHERE expires_at<=?1').bind(now()).run();}
  return {target,issue,info,confirm,cleanup};
}
