import {clean,fail,json} from './onboarding-core.js';

// Stable business event identifiers are shared by the Home notice and email job.
export function notificationStatement(env,{id,clientId,type,titleKey=type,bodyKey=type,data={},action='referrals',severity='info',entityId=null,requiresAction=false},at){
 return env.ONBOARDING_DB.prepare(`INSERT INTO client_notifications
 (id,client_id,type,title_key,body_key,data,action,severity,entity_id,created_at,requires_action)
 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT(id) DO NOTHING`)
 .bind(id,clientId,type,titleKey,bodyKey,JSON.stringify(data),action,severity,entityId,at,requiresAction?1:0);
}
export async function notifyClient(env,event,at=Date.now()){await notificationStatement(env,event,at).run();}
export async function clientNotifications(env,clientId,action,input={},at=Date.now()){
 if(action==='notifications'){
  const items=(await env.ONBOARDING_DB.prepare('SELECT * FROM client_notifications WHERE client_id=?1 ORDER BY created_at DESC,id DESC LIMIT 200').bind(clientId).all()).results||[];
  return json({items:items.map(row=>({...row,data:JSON.parse(row.data)})),syncedAt:at});
 }
 if(action==='notification-state'){
  const id=clean(input.id||'',200);if(!['read','dismiss'].includes(input.state))fail('invalid_notification_state');
  const row=await env.ONBOARDING_DB.prepare('SELECT * FROM client_notifications WHERE id=?1 AND client_id=?2').bind(id,clientId).first();if(!row)fail('not_found',404);
  if(input.state==='dismiss'&&row.requires_action&&!row.resolved_at)fail('notification_task_unresolved',409);
  await env.ONBOARDING_DB.prepare('UPDATE client_notifications SET read_at=COALESCE(read_at,?1),dismissed_at=CASE WHEN ?2=1 THEN COALESCE(dismissed_at,?1) ELSE dismissed_at END WHERE id=?3 AND client_id=?4').bind(at,input.state==='dismiss'?1:0,id,clientId).run();
  return json({ok:true,syncedAt:at});
 }
 return null;
}
