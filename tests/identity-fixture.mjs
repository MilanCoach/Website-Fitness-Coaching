import {readdirSync,readFileSync} from 'node:fs';
import {memoryD1} from './d1-helper.mjs';

export function onboardingDatabase(){
  const db=memoryD1();
  for(const name of readdirSync(new URL('../migrations/onboarding/',import.meta.url)).filter(name=>name.endsWith('.sql')).sort())db.sqlite.exec(readFileSync(new URL('../migrations/onboarding/'+name,import.meta.url),'utf8'));
  return db;
}
// Fixture precondition: this client has already completed number verification.
export async function setupInvitation(auth,env,clientId,origin,{recovery=false}={}) {
  await env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET whatsapp_phone=?1,whatsapp_verified_phone=?1,whatsapp_verified_at=?2 WHERE id=?3').bind('+33612345678',Date.now(),clientId).run();
  const invitation=await auth.issueEnrolment(env,clientId,'Coach',origin,{identityVerified:true,recovery});
  const token=new URLSearchParams(new URL(invitation.url).hash.slice(1)).get('setup');
  await auth.requestSetupCode(env,token,origin);
  const delivery=await auth.manualSetupCode(env,invitation.id);
  return {...invitation,code:delivery.message.match(/code is ([A-F0-9]{5}-[A-F0-9]{5})/)[1]};
}
