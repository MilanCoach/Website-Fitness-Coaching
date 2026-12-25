import {stripeMode} from './billing-stripe.js';
import {notificationSettings,notifyClient,pushConfigured} from './client-notifications.js';
import {notificationCategory,notificationText,notificationLabel,clockAt,inQuietHours,reminderTypes} from '../assets/coaching/notification-model.js';
import {createPlannerStore} from './planner-store.js';
import {createTraining} from './training-store.js';
import {readScheduleCalendar,scheduledWorkouts,calendarPrescription} from './schedule-calendar.js';
import {sessionRecords} from '../assets/training/model.js';
import {endOfZonedDay,hasRecordedIntake,shiftDay} from '../assets/planner/nutrition/core.js';
import {sendWebPush} from './web-push.js';
import {normalizeLanguage} from '../assets/i18n/core.js';

const privatePushTitles={
 en:{account:'Account update',checkins:'Your check-in reminder',coaching:'New coaching update'},
 de:{account:'Konto-Update',checkins:'Deine Check-in-Erinnerung',coaching:'Neues Coaching-Update'},
 fr:{account:'Mise à jour du compte',checkins:'Ton rappel de bilan',coaching:'Nouvelle mise à jour du coaching'},
 sr:{account:'Obaveštenje o nalogu',checkins:'Tvoj check-in podsetnik',coaching:'Novo coaching obaveštenje'}
};

const rows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
export async function refreshClientNotifications(env,clientId,at=Date.now()){
 const db=env.ONBOARDING_DB,client=await db.prepare('SELECT c.status,p.enabled,p.preferences FROM coaching_clients c LEFT JOIN planner_profiles p ON p.client_id=c.id WHERE c.id=?1 AND c.deleted_at IS NULL').bind(clientId).first();if(!client?.enabled||client.status==='left')return;
 const {preferences:p}=await notificationSettings(env,clientId),{date,time}=clockAt(at,p.timeZone),profile=JSON.parse(client.preferences||'{}'),store=createPlannerStore({now:()=>at}),training=createTraining({now:()=>at,store}),state=await training.state(env,clientId),calendar=await readScheduleCalendar(env,clientId),versions=await store.versions(env,clientId),prescribed=await scheduledWorkouts(versions,calendar,date,p.timeZone),dayRow=await db.prepare('SELECT snapshot FROM planner_diaries WHERE client_id=?1 AND date=?2').bind(clientId,date).first(),day=dayRow?JSON.parse(dayRow.snapshot):null;
 const active=await rows(db,"SELECT id,created_at,snapshot FROM onboarding_invites WHERE client_id=?1 AND kind='checkin' AND status IN ('active','expired')",clientId),expiry=endOfZonedDay(date,p.timeZone)+1;
 const completedWorkout=(id,d=date)=>state.sessions.some(s=>s.status==='complete'&&s.date===d&&s.source?.id===id),loggedMeal=index=>!!day&&hasRecordedIntake({...day,meals:day.meals?.[index]?[day.meals[index]]:[],supplementEntries:[]});
 const ensure=async(id,type,data,action,entityId=null,requiresAction=false,createdAt=at,expiresAt=expiry)=>{await notifyClient(env,{id,clientId,type,data,action,entityId,requiresAction},createdAt);await db.prepare('UPDATE client_notifications SET expires_at=?1 WHERE id=?2 AND expires_at IS NULL').bind(expiresAt,id).run();};
 for(const invitation of active){const due=clockAt(invitation.created_at,p.timeZone).date,data={inviteId:invitation.id,date:due,period:JSON.parse(invitation.snapshot).checkinWeek};await ensure('checkin:'+invitation.id,'checkin',data,'checkins',invitation.id,true,invitation.created_at,endOfZonedDay(due,p.timeZone)+1);if(p.checkins&&p.followup&&date===shiftDay(due,1)&&time>=p.checkinTime)await ensure('checkin-followup:'+invitation.id,'checkinFollowup',{...data,date},'checkins',invitation.id,true);}
 if(p.workouts&&time>=p.workoutTime)for(const entry of prescribed)if(!completedWorkout(entry.id))await ensure('workout-reminder:'+clientId+':'+date+':'+entry.id,'workoutReminder',{date,templateId:entry.id,versionId:entry.versionId},'training',entry.id,true);
 if(p.weight&&profile.homeSchedule?.weightDaily!==false&&time>=p.weightTime&&!state.bodyWeights.some(row=>row.date===date))await ensure('weight-reminder:'+clientId+':'+date,'weightReminder',{date},'home',date,true);
 if(p.cardio&&time>=p.cardioTime&&prescribed.some(entry=>entry.template.cardio?.minutes)&&!state.cardioLogs.some(row=>row.date===date)&&!prescribed.filter(entry=>entry.template.cardio?.minutes).every(entry=>completedWorkout(entry.id)))await ensure('cardio-reminder:'+clientId+':'+date,'cardioReminder',{date},'home',date,true);
 if(p.meals)for(const [index,key]of ['mealBreakfast','mealLunch','mealDinner'].entries())if(time>=p[key]&&!loggedMeal(index))await ensure('meal-reminder:'+clientId+':'+date+':'+index,'mealReminder',{date,mealIndex:index,mealId:day?.meals?.[index]?.id||null},'nutrition',date+':'+index,true);
 if(p.prs)for(const session of state.sessions.filter(s=>s.status==='complete'&&s.completedAt>=at-86400000)){const previous=state.sessions.filter(s=>s.id!==session.id&&s.status==='complete'&&s.completedAt<session.completedAt);if(previous.length&&sessionRecords(session,previous).length)await ensure('personal-record:'+clientId+':'+session.id,'personalRecord',{sessionId:session.id,date:session.date},'training',session.id,false,session.completedAt,session.completedAt+86400000);}
 if(p.streaks&&time>=p.streakTime){const diaryRows=await rows(db,'SELECT date,snapshot FROM planner_diaries WHERE client_id=?1 AND date<=?2 ORDER BY date DESC LIMIT 100',clientId,date),logged=new Set(diaryRows.filter(r=>hasRecordedIntake(JSON.parse(r.snapshot))).map(r=>r.date));let streak=0;for(let d=date;logged.has(d);d=shiftDay(d,-1))streak++;if([7,14,30,60,90].includes(streak))await ensure('streak:'+clientId+':'+date,'streak',{date,days:streak},'nutrition',date);}
 const outstanding=await rows(db,"SELECT id,type,data FROM client_notifications WHERE client_id=?1 AND resolved_at IS NULL AND type IN ('checkin','checkinFollowup','workoutReminder','mealReminder','weightReminder','cardioReminder')",clientId);
 for(const item of outstanding){const data=JSON.parse(item.data),stillActive=item.type==='checkin'||item.type==='checkinFollowup'?active.some(i=>i.id===data.inviteId):data.date===date&&({workoutReminder:p.workouts&&!completedWorkout(data.templateId,data.date)&&prescribed.some(e=>e.id===data.templateId),weightReminder:p.weight&&!state.bodyWeights.some(r=>r.date===data.date),cardioReminder:p.cardio&&!state.cardioLogs.some(r=>r.date===data.date),mealReminder:p.meals&&!loggedMeal(data.mealIndex)})[item.type];if(!stillActive)await db.prepare('UPDATE client_notifications SET resolved_at=?1 WHERE id=?2 AND client_id=?3').bind(at,item.id,clientId).run();}
 // Opening a plan through normal navigation also reads its corresponding update.
 await db.prepare("UPDATE client_notifications SET read_at=COALESCE(read_at,?1) WHERE client_id=?2 AND type='plan' AND entity_id IN (SELECT version_id FROM planner_version_views WHERE client_id=?2)").bind(at,clientId).run();
}

export async function drainClientPush(env,{at=Date.now(),fetch=globalThis.fetch,limit=20}={}){
 if(!pushConfigured(env))return {sent:0};const db=env.ONBOARDING_DB;
 await db.prepare(`INSERT INTO client_push_deliveries(notification_id,subscription_id,available_at,expires_at)
 SELECT n.id,s.id,MAX(n.created_at+60000,s.created_at),COALESCE(n.expires_at,n.created_at+86400000)
 FROM client_notifications n JOIN client_push_subscriptions s ON s.client_id=n.client_id
 JOIN coaching_clients c ON c.id=n.client_id JOIN planner_profiles p ON p.client_id=c.id
 WHERE s.disabled_at IS NULL AND c.deleted_at IS NULL AND c.status<>'left' AND p.enabled=1
 AND (n.created_at>=s.created_at OR (n.type IN ('checkin','checkinFollowup','workoutReminder','mealReminder','weightReminder','cardioReminder') AND n.expires_at>?2)) AND n.created_at>?1 AND n.read_at IS NULL AND n.resolved_at IS NULL
 ON CONFLICT(notification_id,subscription_id) DO NOTHING`).bind(at-86400000,at).run();
 const jobs=await rows(db,`SELECT d.*,n.client_id,n.type,n.data,n.action,n.entity_id,n.created_at,n.read_at,n.resolved_at,n.dismissed_at,s.endpoint,s.p256dh,s.auth,s.disabled_at,p.preferences AS profile_preferences,c.status,c.deleted_at,p.enabled
 FROM client_push_deliveries d JOIN client_notifications n ON n.id=d.notification_id JOIN client_push_subscriptions s ON s.id=d.subscription_id JOIN coaching_clients c ON c.id=n.client_id LEFT JOIN planner_profiles p ON p.client_id=c.id
 WHERE d.sent_at IS NULL AND d.cancelled_at IS NULL AND d.available_at<=?1 AND (d.lease_until IS NULL OR d.lease_until<=?1) ORDER BY n.created_at DESC LIMIT ?2`,at,limit);
 const refreshed=new Set();let sent=0;
 for(const job of jobs){
  if(!refreshed.has(job.client_id)){await refreshClientNotifications(env,job.client_id,at);refreshed.add(job.client_id);}
  const live=await db.prepare('SELECT read_at,resolved_at,dismissed_at FROM client_notifications WHERE id=?1').bind(job.notification_id).first(),{preferences:p}=await notificationSettings(env,job.client_id),category=notificationCategory(job.type),cancel=()=>db.prepare('UPDATE client_push_deliveries SET cancelled_at=?1 WHERE notification_id=?2 AND subscription_id=?3 AND sent_at IS NULL').bind(at,job.notification_id,job.subscription_id).run();
  if(job.type==='invoice'&&JSON.parse(job.data).mode!==stripeMode(env)||!live||live.resolved_at||live.read_at||live.dismissed_at||job.disabled_at||job.deleted_at||job.status==='left'||!job.enabled||job.expires_at<=at||!category||!p[category]||job.type==='checkinFollowup'&&!p.followup){await cancel();continue;}
  if((job.type==='checkin'||job.type==='checkinFollowup')&&clockAt(at,p.timeZone).time<p.checkinTime||inQuietHours(p,at)){await db.prepare('UPDATE client_push_deliveries SET available_at=?1 WHERE notification_id=?2 AND subscription_id=?3').bind(at+300000,job.notification_id,job.subscription_id).run();continue;}
  // Prefer one reviewed-week alert over simultaneous plan/request publications.
  if(['plan','request','feedback'].includes(job.type)){const current=new Set((await rows(db,'SELECT id FROM client_notifications WHERE client_id=?1 AND created_at BETWEEN ?2 AND ?3 AND read_at IS NULL AND resolved_at IS NULL AND dismissed_at IS NULL',job.client_id,job.created_at-120000,job.created_at+120000)).map(row=>row.id)),siblings=jobs.filter(other=>other.subscription_id===job.subscription_id&&current.has(other.notification_id)&&['plan','request','feedback'].includes(other.type)&&p[notificationCategory(other.type)]&&Math.abs(other.created_at-job.created_at)<120000),leader=siblings.find(other=>other.type==='feedback')||siblings[0];if(leader&&leader.notification_id!==job.notification_id){await cancel();continue;}}
  const lease=crypto.randomUUID(),claimed=await db.prepare('UPDATE client_push_deliveries SET lease_id=?1,lease_until=?2,attempts=attempts+1 WHERE notification_id=?3 AND subscription_id=?4 AND sent_at IS NULL AND cancelled_at IS NULL AND (lease_until IS NULL OR lease_until<=?5) RETURNING attempts').bind(lease,at+120000,job.notification_id,job.subscription_id,at).first();if(!claimed)continue;
  const language=JSON.parse(job.profile_preferences||'{}').language||'en',item={...job,data:JSON.parse(job.data)},[title,body]=notificationText(item,language),count=await db.prepare('SELECT COUNT(*) AS n FROM client_notifications WHERE client_id=?1 AND read_at IS NULL AND dismissed_at IS NULL').bind(job.client_id).first();
  try{const response=await sendWebPush(env,job,{language:normalizeLanguage(language),title:p.previews?title:privatePushTitles[normalizeLanguage(language)][category==='account'?'account':category==='checkins'?'checkins':'coaching'],body:p.previews?body:notificationLabel(language,'openApp'),url:'/#view=updates&notification='+encodeURIComponent(job.notification_id),notificationId:job.notification_id,tag:'mg-'+job.notification_id,badge:count.n,expiresAt:job.expires_at},{at,ttl:Math.floor((job.expires_at-at)/1000),fetch});
   if([404,410].includes(response.status)){await db.prepare('UPDATE client_push_subscriptions SET disabled_at=?1 WHERE id=?2').bind(at,job.subscription_id).run();await cancel();}
   else if(response.ok){await db.prepare('UPDATE client_push_deliveries SET sent_at=?1,lease_until=NULL,last_error=NULL WHERE notification_id=?2 AND subscription_id=?3 AND lease_id=?4').bind(at,job.notification_id,job.subscription_id,lease).run();sent++;}
   else throw new Error('push_http_'+response.status);
  }catch(error){const exhausted=claimed.attempts>=6;await db.prepare('UPDATE client_push_deliveries SET lease_until=NULL,available_at=?1,last_error=?2,cancelled_at=CASE WHEN ?3 THEN ?4 ELSE cancelled_at END WHERE notification_id=?5 AND subscription_id=?6 AND lease_id=?7').bind(at+Math.min(3600000,300000*2**claimed.attempts),String(error.message||'push_failed').slice(0,100),exhausted?1:0,at,job.notification_id,job.subscription_id,lease).run();}
 }
 await db.prepare('DELETE FROM client_push_deliveries WHERE expires_at<?1').bind(at-7*86400000).run();return {sent};
}
export async function runClientNotifications(env,{at=Date.now(),fetch=globalThis.fetch}={}){
 if(!env.ONBOARDING_DB)return;const db=env.ONBOARDING_DB,cursor=(await db.prepare("SELECT value FROM coaching_settings WHERE key='notification_generation_cursor'").first())?.value||'',clients=await rows(db,"SELECT c.id FROM coaching_clients c JOIN planner_profiles p ON p.client_id=c.id WHERE c.id>?1 AND c.deleted_at IS NULL AND c.status<>'left' AND p.enabled=1 ORDER BY c.id LIMIT 10",cursor);
 for(const client of clients)await refreshClientNotifications(env,client.id,at);
 await db.prepare("INSERT INTO coaching_settings(key,value,updated_at) VALUES('notification_generation_cursor',?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(clients.length===10?clients.at(-1).id:'',at).run();return drainClientPush(env,{at,fetch});
}
