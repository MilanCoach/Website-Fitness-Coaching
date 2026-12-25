import {paymentExemption} from './payment-exemptions.js';
import {stripeMode} from './billing-stripe.js';
import {invoiceDocument} from './invoice-documents.js';
import {clean,fail,json} from './onboarding-core.js';
import {notificationDefaults,notificationPreferences,notificationText,notificationLabel} from '../assets/coaching/notification-model.js';
import {validateSubscription,sendWebPush} from './web-push.js';
import {hash} from './onboarding-core.js';

// Stable business event identifiers are shared by the Home notice and email job.
export function notificationStatement(env,{id,clientId,type,titleKey=type,bodyKey=type,data={},action='referrals',severity='info',entityId=null,requiresAction=false},at){
 return env.ONBOARDING_DB.prepare(`INSERT INTO client_notifications
 (id,client_id,type,title_key,body_key,data,action,severity,entity_id,created_at,requires_action)
 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT(id) DO NOTHING`)
 .bind(id,clientId,type,titleKey,bodyKey,JSON.stringify(data),action,severity,entityId,at,requiresAction?1:0);
}
export async function notifyClient(env,event,at=Date.now()){if(event.type==='payment'&&(await paymentExemption(env,event.clientId)).blocked)return;await notificationStatement(env,event,at).run();}
export const pushConfigured=env=>!!(env.PUSH_VAPID_PUBLIC_KEY&&env.PUSH_VAPID_PRIVATE_KEY);
export async function notificationSettings(env,clientId){const row=await env.ONBOARDING_DB.prepare('SELECT * FROM client_notification_preferences WHERE client_id=?1').bind(clientId).first();return {preferences:{...notificationDefaults,...(row?JSON.parse(row.settings):{})},revision:row?.revision||0,updatedAt:row?.updated_at||null};}
const parseNotice=row=>row?{...row,data:JSON.parse(row.data||'{}')}:null;
export async function clientNotifications(env,clientId,action,input={},at=Date.now(),context={}){
 const db=env.ONBOARDING_DB;
 if(action==='notification-preferences'){const device=input.endpoint?await db.prepare('SELECT disabled_at FROM client_push_subscriptions WHERE id=?1 AND client_id=?2').bind(await hash(String(input.endpoint)),clientId).first():null;return json({...await notificationSettings(env,clientId),subscribed:!!device&&device.disabled_at===null,pushConfigured:pushConfigured(env),publicKey:pushConfigured(env)?env.PUSH_VAPID_PUBLIC_KEY:null,syncedAt:at});}
 if(action==='notification-preferences-save'){
  const previous=await notificationSettings(env,clientId);if(input.revision!==previous.revision)fail('planner_conflict',409);let preferences;try{preferences=notificationPreferences(input.preferences,previous.preferences);}catch(error){fail('invalid_notification_preferences',400,error.message);}
  const row=await db.prepare(`INSERT INTO client_notification_preferences(client_id,settings,revision,updated_at,invoice_email_enabled_at) VALUES(?1,?2,1,?3,CASE WHEN json_extract(?2,'$.invoiceEmail')=1 THEN ?3 ELSE NULL END) ON CONFLICT(client_id) DO UPDATE SET settings=excluded.settings,revision=client_notification_preferences.revision+1,updated_at=excluded.updated_at,invoice_email_enabled_at=CASE WHEN json_extract(excluded.settings,'$.invoiceEmail')=1 THEN COALESCE(client_notification_preferences.invoice_email_enabled_at,excluded.updated_at) ELSE NULL END WHERE client_notification_preferences.revision=?4 RETURNING revision`).bind(clientId,JSON.stringify(preferences),at,input.revision).first();if(!row)fail('planner_conflict',409);return json({preferences,revision:row.revision,updatedAt:at});
 }
 if(action==='push-subscribe'){
  if(context.client?.status==='left')fail('client_downloads_only',403);if(!pushConfigured(env))fail('push_setup_required',503);let subscription;try{subscription=await validateSubscription(input.subscription);}catch{fail('invalid_push_subscription');}
  const id=await hash(subscription.endpoint),existing=await db.prepare('SELECT client_id FROM client_push_subscriptions WHERE id=?1').bind(id).first();if(existing&&existing.client_id!==clientId)fail('push_subscription_in_use',409);
  const count=await db.prepare('SELECT COUNT(*) AS n FROM client_push_subscriptions WHERE client_id=?1 AND disabled_at IS NULL').bind(clientId).first();if(count.n>=8&&!existing)fail('push_device_limit',409);
  await db.prepare('INSERT INTO client_push_subscriptions(id,client_id,endpoint,p256dh,auth,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?6) ON CONFLICT(id) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth,updated_at=excluded.updated_at,created_at=CASE WHEN client_push_subscriptions.disabled_at IS NULL THEN client_push_subscriptions.created_at ELSE excluded.created_at END,disabled_at=NULL WHERE client_push_subscriptions.client_id=excluded.client_id').bind(id,clientId,subscription.endpoint,subscription.p256dh,subscription.auth,at).run();return json({ok:true,id});
 }
 if(action==='push-unsubscribe'){
  const id=await hash(String(input.endpoint||''));await db.prepare('UPDATE client_push_subscriptions SET disabled_at=?1 WHERE id=?2 AND client_id=?3').bind(at,id,clientId).run();return json({ok:true});
 }
 if(action==='push-test'){
  if(!pushConfigured(env))fail('push_setup_required',503);const subscription=await db.prepare('SELECT * FROM client_push_subscriptions WHERE id=?1 AND client_id=?2 AND disabled_at IS NULL').bind(await hash(String(input.endpoint||'')),clientId).first();if(!subscription)fail('push_not_subscribed',409);
  if(subscription.tested_at&&at-subscription.tested_at<30000)fail('push_test_rate_limited',429);await db.prepare('UPDATE client_push_subscriptions SET tested_at=?1 WHERE id=?2').bind(at,subscription.id).run();
  const preferences=await notificationSettings(env,clientId),language=input.language||'en',item={type:'test',data:{}},[title]=notificationText(item,language),response=await sendWebPush(env,subscription,{language,title,body:notificationLabel(language,'openApp'),url:'/#view=settings&screen=notifications',tag:'mg-notification-test',expiresAt:at+60000},{at,ttl:60});if([404,410].includes(response.status))await db.prepare('UPDATE client_push_subscriptions SET disabled_at=?1 WHERE id=?2').bind(at,subscription.id).run();if(!response.ok)fail('push_delivery_failed',503);return json({ok:true});
 }
 if(action==='notification-read-all'){await db.prepare('UPDATE client_notifications SET read_at=COALESCE(read_at,?1) WHERE client_id=?2').bind(at,clientId).run();return json({ok:true});}
 if(action==='notification-target'){
  const item=parseNotice(await db.prepare('SELECT * FROM client_notifications WHERE id=?1 AND client_id=?2').bind(clean(input.id||'',200),clientId).first());if(!item)fail('not_found',404);let target=null;if(item.type==='invoice'){if(item.data.mode!==stripeMode(env))fail('not_found',404);target=await invoiceDocument(env,clientId,item.entity_id);}
  if(item.type==='plan'){const version=await db.prepare('SELECT id,kind,title,sequence,plan,publication_note,published_at FROM planner_versions WHERE id=?1 AND client_id=?2').bind(item.entity_id,clientId).first();if(version)target={...version,plan:JSON.parse(version.plan)};}
  if(item.type==='schedule'){const row=await db.prepare('SELECT snapshot FROM planner_schedule_state WHERE client_id=?1').bind(clientId).first(),state=row?JSON.parse(row.snapshot):{};target=(state.overrides||[]).find(entry=>entry.id===item.data.operationId||entry.undoneAt===item.created_at)||{schedule:true};}
  if(item.type==='request'&&item.data.kind==='nutrition'){const row=await db.prepare('SELECT id,status,note,coach_reply,resolved_at,issued_version_id,snapshot FROM planner_reviews WHERE id=?1 AND client_id=?2').bind(item.entity_id,clientId).first();if(row)target={...row,plan:JSON.parse(row.snapshot)};}
  if(item.type==='request'&&item.data.kind==='training'){const row=await db.prepare("SELECT snapshot FROM training_items WHERE id=?1 AND client_id=?2 AND kind='request'").bind(item.entity_id,clientId).first();if(row)target=JSON.parse(row.snapshot);}
  return json({item,target});
 }
 if(action==='notifications'){
  const {refreshClientNotifications}=await import('./notification-scheduler.js');await refreshClientNotifications(env,clientId,at);
  const items=(await env.ONBOARDING_DB.prepare('SELECT * FROM client_notifications WHERE client_id=?1 AND (type<>\'invoice\' OR json_extract(data,\'$.mode\')=?2) ORDER BY created_at DESC,id DESC LIMIT 200').bind(clientId,stripeMode(env)).all()).results||[];
  return json({items:items.map(parseNotice),syncedAt:at});
 }
 if(action==='notification-state'){
  const id=clean(input.id||'',200);if(!['read','dismiss','restore'].includes(input.state))fail('invalid_notification_state');
  const row=await env.ONBOARDING_DB.prepare('SELECT * FROM client_notifications WHERE id=?1 AND client_id=?2').bind(id,clientId).first();if(!row)fail('not_found',404);
  if(input.state==='restore'){if(input.dismissedAt!==row.dismissed_at||!row.dismissed_at||at-row.dismissed_at>30000)fail('notification_restore_expired',409);await db.prepare('UPDATE client_notifications SET read_at=?1,dismissed_at=NULL WHERE id=?2 AND client_id=?3 AND dismissed_at=?4').bind(input.wasUnread?null:row.read_at,id,clientId,input.dismissedAt).run();return json({ok:true,syncedAt:at});}
  await env.ONBOARDING_DB.prepare('UPDATE client_notifications SET read_at=COALESCE(read_at,?1),dismissed_at=CASE WHEN ?2=1 THEN COALESCE(dismissed_at,?1) ELSE dismissed_at END WHERE id=?3 AND client_id=?4').bind(at,input.state==='dismiss'?1:0,id,clientId).run();
  return json({ok:true,syncedAt:at});
 }
 return null;
}
