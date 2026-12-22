import {fail} from './onboarding-core.js';
import {stripeMode} from './billing-stripe.js';
import {recordEvent} from './onboarding-events.js';

export async function activateReadyClients(env,stamp,clientId=null){
 const ready=await env.ONBOARDING_DB.prepare(`UPDATE coaching_clients SET status='active',updated_at=?1
 WHERE deleted_at IS NULL AND status='onboarding' AND lifecycle_override IS NULL AND (?2 IS NULL OR id=?2)
 AND EXISTS(SELECT 1 FROM onboarding_submissions s WHERE s.client_id=coaching_clients.id
   AND s.kind='contract' AND s.current=1 AND (s.payment_status='paid' OR EXISTS
    (SELECT 1 FROM billing_payment_exemptions e WHERE e.client_id=coaching_clients.id AND e.mode=?3 AND e.state='enabled'))
   AND (s.contract_state='complete_verified' OR (s.contract_state='complete' AND NOT EXISTS
    (SELECT 1 FROM onboarding_invites i WHERE i.client_id=s.client_id AND i.kind='guardian'))))
 AND EXISTS(SELECT 1 FROM onboarding_submissions q WHERE q.client_id=coaching_clients.id
   AND q.kind='questionnaire' AND q.current=1) RETURNING id`).bind(stamp,clientId,stripeMode(env)).all();
 for(const row of ready.results||[])await recordEvent(env,{clientId:row.id,subjectId:row.id,kind:'client_activated',at:stamp,actor:'Automatic onboarding',detail:'Contract, billing requirements, questionnaire and required guardian checks complete.',key:'client-activated:'+row.id+':'+stamp});
 return ready.results||[];
}
export async function notifyDepartures(env,mail,stamp,origin){
 if(!origin)return;
 const rows=(await env.ONBOARDING_DB.prepare("SELECT id,name,email,portal_access_until FROM coaching_clients WHERE deleted_at IS NULL AND status='left' AND portal_access_until>?1 AND departure_notice_at IS NULL").bind(stamp).all()).results||[];
 for(const row of rows){
  const until=new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(row.portal_access_until))+' (Europe/Berlin)';
  await env.ONBOARDING_DB.batch([
   ...mail.statements(env,[{id:'portal-departure-'+row.id+'-'+row.portal_access_until,kind:'portalDeparture',to:row.email,variables:{endDate:until,actionUrl:origin+'/client'}}]),
   env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET departure_notice_at=?1 WHERE id=?2 AND status='left' AND portal_access_until=?3").bind(stamp,row.id,row.portal_access_until)
  ]);
 }
}
export async function changeClientStatus(env,input,owner,stamp){
 const status=input.status;if(!['active','onboarding','left','automatic'].includes(status))fail('invalid_client_status');
 const client=await env.ONBOARDING_DB.prepare('SELECT * FROM coaching_clients WHERE id=?1 AND deleted_at IS NULL').bind(input.clientId).first();if(!client)fail('client_not_found',404);
 if(status==='automatic'){
  await env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET lifecycle_override=NULL,updated_at=?1 WHERE id=?2").bind(stamp,input.clientId).run();
  await activateReadyClients(env,stamp,input.clientId);
 }else await env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET status=?1,lifecycle_override=?1,updated_at=?2,version=version+1 WHERE id=?3').bind(status,stamp,input.clientId).run();
 await recordEvent(env,{clientId:input.clientId,subjectId:input.clientId,kind:'client_status_changed',at:stamp,actor:owner,detail:status,key:'client-status:'+input.clientId+':'+stamp});
 return {ok:true,status:(await env.ONBOARDING_DB.prepare('SELECT status,portal_access_until FROM coaching_clients WHERE id=?1').bind(input.clientId).first())};
}
