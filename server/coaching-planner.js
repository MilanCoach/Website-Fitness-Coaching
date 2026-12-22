import {createDownloads} from './onboarding-downloads.js';
import {paymentExemption,assertBillingAllowed} from './payment-exemptions.js';
import {stripeClient} from './billing-stripe.js';
import {createReferrals} from './referrals.js';
import {clientNotifications} from './client-notifications.js';
import {createCheckinService} from './checkin-service.js';
import {createAdminWorkspace} from './admin-workspace.js';
import {planTemplates,planDay} from '../assets/planner/nutrition/day-templates.js';
import {accountFor} from './billing-store.js';
import {createTraining} from './training-store.js';
import {makeTrainingPDF} from './training-pdf.js';
import {phoneRequest} from './phone-access.js';
import {makePlanPDF} from './planner-exports.js';
import {createInstallations} from './pwa-installations.js';
import {createPortalDocuments} from './portal-documents.js';
import {json,fail,clean,hash} from './onboarding-core.js';
import {createPlannerStore,validate,plannerEvent} from './planner-store.js';
import {createPlannerDiary} from './planner-diary.js';
import {createScheduleChanges} from './schedule-changes.js';
import {readScheduleCalendar,scheduledWorkouts} from './schedule-calendar.js';
import {createNutritionService} from './nutrition-service.js';
import {upgradeDay,noteValue} from '../assets/planner/nutrition/core.js';
import {createPlannerWorkouts} from './planner-workouts.js';
import {createPlannerAuth} from './planner-auth.js';
import {normaliseIngredient,normaliseMeal,normalisePlan,normaliseNewPlan,validFood,emptyPlan,uid,dateRange} from '../assets/planner/model.js';
import {whatsappMessage} from './whatsapp-mode.js';
export function createCoachingPlanner({now=()=>Date.now(),mail,pdf,webauthn,fetch=globalThis.fetch}={}){
 const store=createPlannerStore({now,pdf}),diary=createPlannerDiary({now,store}),workouts=createPlannerWorkouts({now}),auth=createPlannerAuth({now,webauthn,mail,fetch}),documents=createPortalDocuments({fetch,now}),db=env=>env.ONBOARDING_DB;
 const training=createTraining({now,store}),installations=createInstallations({now,mail,store,diary,training});
 const nutritionService=createNutritionService({now,store,diary});
 const scheduleChanges=createScheduleChanges({now,store,diary});
 const workspace=createAdminWorkspace({now,store,mail});
 const checkinService=createCheckinService({now,store,diary,training,nutritionService});
 const meta=v=>{const {plan,...rest}=v;return rest;};
 async function rowsForArchives(env){return (await db(env).prepare("SELECT * FROM planner_templates WHERE scope='coach' AND archived_at IS NOT NULL ORDER BY archived_at DESC").all()).results||[];}
 async function templates(env,id,scope){return {templates:((await db(env).prepare('SELECT * FROM planner_templates WHERE scope=?1 AND (client_id=?2 OR (?1=\'coach\' AND client_id IS NULL)) AND kind<>\'personal-plan\' AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 200').bind(scope,id||null).all()).results||[]).map(row=>({...row,snapshot:JSON.parse(row.snapshot)}))};}
 async function saveTemplate(env,id,input,actor,scope){
  const kind=['meal','nutrition','training','food'].includes(input.kind)?input.kind:null;if(!kind)fail('invalid_template_kind');
  const snapshot=validate(()=>kind==='meal'?normaliseMeal(input.snapshot):kind==='food'?validFood(input.snapshot):normaliseNewPlan({...input.snapshot,kind})),templateId=input.id||uid(),previous=await db(env).prepare('SELECT * FROM planner_templates WHERE id=?1').bind(templateId).first();
  if(previous&&(previous.scope!==scope||previous.client_id!==(id||null)))fail('template_not_found',404);if((input.revision||0)!==(previous?.revision||0))fail('planner_conflict',409);
  const row=await db(env).prepare('INSERT INTO planner_templates (id,client_id,scope,kind,title,snapshot,revision,created_at,updated_at,author) VALUES (?1,?2,?3,?4,?5,?6,1,?7,?7,?8) ON CONFLICT(id) DO UPDATE SET title=excluded.title,snapshot=excluded.snapshot,revision=planner_templates.revision+1,updated_at=excluded.updated_at WHERE planner_templates.revision=?9 RETURNING revision').bind(templateId,id||null,scope,kind,snapshot.name||snapshot.title,JSON.stringify(snapshot),now(),actor,input.revision||0).first();if(!row)fail('planner_conflict',409);return {id:templateId,revision:row.revision};
 }
 async function foods(env){const rows=(await db(env).prepare('SELECT id,food,revision,archived_at FROM planner_foods ORDER BY name LIMIT 2000').all()).results||[];return {foods:rows.filter(row=>!row.archived_at).map(row=>JSON.parse(row.food)),entries:rows.map(row=>({id:row.id,revision:row.revision,archived_at:row.archived_at,food:JSON.parse(row.food)}))};}
 async function saveFood(env,input,owner){const ingredient=validate(()=>normaliseIngredient({food:{...input.food,source:'Coach custom food',sourceVersion:'v'+((input.revision||0)+1)},quantity:100,unit:'g'})),food=ingredient.food,id=input.id||'custom:'+uid();food.id=id;const row=await db(env).prepare('INSERT INTO planner_foods (id,name,food,revision,created_at,updated_at,author) VALUES (?1,?2,?3,1,?4,?4,?5) ON CONFLICT(id) DO UPDATE SET name=excluded.name,food=excluded.food,revision=planner_foods.revision+1,updated_at=excluded.updated_at WHERE planner_foods.revision=?6 RETURNING revision').bind(id,food.name,JSON.stringify(food),now(),owner,input.revision||0).first();if(!row)fail('planner_conflict',409);return {food,revision:row.revision};}
 async function diagnostics(env,id=null){return {syncDiagnostics:((await db(env).prepare("SELECT e.id,e.client_id,e.created_at,e.detail,c.name FROM planner_events e JOIN coaching_clients c ON c.id=e.client_id WHERE e.kind='sync_diagnostic' AND (?1 IS NULL OR e.client_id=?1) ORDER BY e.created_at DESC LIMIT 100").bind(id).all()).results||[]).map(row=>({...row,detail:JSON.parse(row.detail)}))};}
 async function diagnostic(env,id,input){
  const valid=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,120}$/.test(value),correlationId=valid(input.correlationId)?input.correlationId:uid();
  // Whitelist fields: never store payloads, user content, headers or exception messages.
  const detail={timestamp:now(),operation:valid(input.operation)?input.operation:'unknown',code:valid(input.code)?input.code:'sync_failed',correlationId};
  const exists=await db(env).prepare("SELECT id FROM planner_events WHERE client_id=?1 AND kind='sync_diagnostic' AND subject_id=?2").bind(id,correlationId).first();
  if(!exists)await plannerEvent(env,{clientId:id,subjectId:correlationId,kind:'sync_diagnostic',actor:'client:'+id,at:now(),detail}).run();
  return {ok:true,correlationId};
 }
 async function nutritionPDF(env,id,input,origin){
  let version;
  if(input.source==='day'){const saved=await diary.getDay(env,id,input.date,{timeZone:input.timeZone||'UTC'}),day=upgradeDay(saved,saved.baseline),plan={...emptyPlan(),...planDay(day.prescribed?.plan||day.baseline?.plan||emptyPlan(),day.source?.templateId),title:'Nutrition · '+day.date,meals:day.meals,instructions:noteValue(day,'plan',day.planNotes||day.baseline?.plan.instructions||''),supplementItems:day.supplementEntries};for(const meal of plan.meals)meal.instructions=noteValue(meal,'preparation',meal.instructions);version={id:'day:'+day.date,plan,sequence:null,author:'Client diary',publishedAt:day.updatedAt||now()};}
  else if(input.source==='personal'){const saved=await diary.personalPlan(env,id,{source:'own',planId:input.id});if(!saved)fail('plan_not_found',404);if(input.revision!==undefined&&input.revision!==saved.revision)fail('planner_conflict',409);version={...saved,sequence:null,author:'Client',publishedAt:saved.updatedAt,plan:saved.plan};}
  else version=await store.version(env,input.id,id);
  if(version.plan.kind!=='nutrition')fail('nutrition_plan_required');if(input.templateId){if(!planTemplates(version.plan).some(day=>day.id===input.templateId))fail('day_template_not_found',404);const day=planTemplates(version.plan).find(day=>day.id===input.templateId);version={...version,plan:{...planDay(version.plan,day.id),title:version.plan.title+' · '+day.name}};}
  const profile=await store.profile(env,id),bytes=await makePlanPDF(env,version,profile.name,origin),name=version.plan.title.replace(/[^a-zA-Z0-9 _-]/g,'').trim().slice(0,100)||'meal-plan';
  return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+name+'.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 async function trainingPDF(env,id,input,origin){
  const state=await training.state(env,id);let entry;
  if(input.source==='personal'){const saved=state.templates.find(row=>row.id===input.id);if(!saved)fail('template_not_found',404);if(input.revision!==undefined&&input.revision!==saved.revision)fail('planner_conflict',409);entry={template:saved,kind:'personal',sequence:null,publishedAt:saved.updatedAt};}
  else entry=[...state.coachTemplates,...state.pastTemplates].find(row=>row.id===input.id&&(!input.templateVersion||row.templateVersion===input.templateVersion));
  if(!entry)fail('template_not_found',404);const profile=await store.profile(env,id),bytes=await makeTrainingPDF(env,entry,profile.name,origin);
  return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+(entry.template.name.replace(/[^a-zA-Z0-9 _-]/g,'').slice(0,100)||'training-template')+'.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 async function reviews(env,id){return {reviews:((await db(env).prepare('SELECT r.*,c.name FROM planner_reviews r JOIN coaching_clients c ON c.id=r.client_id WHERE (?1 IS NULL OR r.client_id=?1) ORDER BY r.submitted_at DESC LIMIT 200').bind(id||null).all()).results||[]).map(row=>({...row,plan:JSON.parse(row.snapshot),multimedia:JSON.parse(row.multimedia||'{"voices":[],"files":[]}'),snapshot:undefined}))};}
 async function admin(env,action,input,owner,origin){
  if(['archive-template','archive-food'].includes(action)){const table=action==='archive-template'?'planner_templates':'planner_foods',gate=table==='planner_templates'?" AND scope='coach'":'';const row=await db(env).prepare('UPDATE '+table+' SET archived_at=?1,revision=revision+1,updated_at=?2 WHERE id=?3 AND revision=?4'+gate+' RETURNING id').bind(input.restore===true?null:now(),now(),input.id,input.revision).first();if(!row)fail('planner_conflict',409);return json({ok:true});}
  const workspaceResponse=await workspace.admin(env,action,input,owner);if(workspaceResponse)return workspaceResponse;
  if(['schedule-override-preview','schedule-override','schedule-override-undo','schedule-preview','schedule-apply'].includes(action)){
   await store.client(env,input.clientId);
   if(action==='schedule-override-preview')return json(await scheduleChanges.overridePreview(env,input.clientId,input));
   if(action==='schedule-override')return json(await scheduleChanges.override(env,input.clientId,input,owner));
   if(action==='schedule-override-undo')return json(await scheduleChanges.undoOverride(env,input.clientId,input,owner));
   if(input.choice!=='undo')fail('invalid_request');
   return json(action==='schedule-preview'?await scheduleChanges.preview(env,input.clientId,input):await scheduleChanges.apply(env,input.clientId,input,owner));
  }
  if(action==='nutrition-media'){await store.client(env,input.clientId);return nutritionService.attachment(env,input.clientId,input,{admin:true});}
  if(action==='training-custom')return json(await training.save(env,input.clientId,{kind:'exercise',id:input.exercise.id,value:input.exercise,revision:input.revision||0,operationId:uid()},owner));
  if(action==='training-state'){const {pins,drafts,...state}=await training.state(env,input.clientId);return json({...state,pins:[],drafts:[]});}
  if(action==='training-item')return json(await training.item(env,input.clientId,input.kind,input.id));
  if(action==='training-resolve')return json(await training.resolve(env,input.clientId,input,owner,origin));
  if(action==='training-csv')return new Response(await training.exportCSV(env,input.clientId),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="training-history.csv"','Cache-Control':'private, no-store'}});
  if(action==='training-pdf')return trainingPDF(env,input.clientId,input,origin);
  if(action==='sync-diagnostics')return json(await diagnostics(env,input.clientId||null));
  if(action==='review-queue'){const nutrition=(await db(env).prepare("SELECT r.id,r.client_id,r.submitted_at,c.name FROM planner_reviews r JOIN coaching_clients c ON c.id=r.client_id WHERE r.status='pending' ORDER BY r.submitted_at LIMIT 200").all()).results||[],training=(await db(env).prepare("SELECT r.id,r.client_id,r.updated_at AS submitted_at,c.name FROM training_items r JOIN coaching_clients c ON c.id=r.client_id WHERE r.kind='request' AND r.state='pending' AND r.deleted=0 ORDER BY r.updated_at").all()).results||[];return json({reviews:[...nutrition.map(row=>({...row,kind:'nutrition'})),...training.map(row=>({...row,kind:'training'}))]});}
  if(action==='saved-plans'){const query=clean(input.query||'',150);const versions=(await db(env).prepare('SELECT v.id,v.client_id,v.kind,v.sequence,v.title,v.author,v.published_at,v.base_version_id,v.review_id,c.name,s.completed_at AS mac_synced_at FROM planner_versions v JOIN coaching_clients c ON c.id=v.client_id LEFT JOIN planner_sync_receipts s ON s.version_id=v.id WHERE (?1=\'\' OR v.title LIKE ?2 OR c.name LIKE ?2) AND (?3 IS NULL OR v.client_id=?3) ORDER BY v.published_at DESC,v.id DESC').bind(query,'%'+query+'%',input.clientId||null).all()).results||[];return json({versions,trainingRequests:(await db(env).prepare("SELECT r.id,r.client_id,r.updated_at AS submitted_at,c.name,json_extract(r.snapshot,'$.proposal.name') AS template_name FROM training_items r JOIN coaching_clients c ON c.id=r.client_id WHERE r.kind='request' AND r.state='pending' AND r.deleted=0 ORDER BY r.updated_at").all()).results||[],...await diagnostics(env),...await templates(env,null,'coach'),...await reviews(env,null)});}
  if(['schedule-calendar','day','portal-state','activity'].includes(action)&&!input.clientId)fail('client_required');
  if(input.clientId)await store.client(env,input.clientId);
  // Read adapters for data already available in the PWA. No client schedule
  // detection or client mutations run when a coach opens a reference.
  if(action==='schedule-calendar'){
   const dates=validate(()=>dateRange(input.start,input.end,62)),timeZone=input.timeZone||'Europe/Berlin';
   validate(()=>new Intl.DateTimeFormat('en',{timeZone}).format(now()));
   const calendar=await readScheduleCalendar(env,input.clientId),versions=await store.versions(env,input.clientId),days=[];
   for(const date of dates)days.push({date,workouts:await scheduledWorkouts(versions,calendar,date,timeZone)});
   return json({calendar,days});
  }
  if(action==='day')return json(await diary.getDay(env,input.clientId,input.date,{timeZone:input.timeZone||'Europe/Berlin'}));
  if(action==='activity')return json({events:(await db(env).prepare('SELECT id,kind,subject_id,actor,created_at,detail FROM planner_events WHERE client_id=?1 ORDER BY created_at DESC LIMIT 500').bind(input.clientId).all()).results||[]});
  if(action==='portal-state')return json({state:await db(env).prepare('SELECT first_seen_at,seen_nutrition,seen_training,seen_checkin_at FROM planner_portal_state WHERE client_id=?1').bind(input.clientId).first(),views:(await db(env).prepare('SELECT version_id,first_opened_at FROM planner_version_views WHERE client_id=?1 ORDER BY first_opened_at DESC').bind(input.clientId).all()).results||[]});
  if(action==='bootstrap')return json({profile:await store.profile(env,input.clientId),versions:await store.versions(env,input.clientId),...await diagnostics(env,input.clientId),personalPlans:await diary.personalPlans(env,input.clientId),personalPlan:await diary.personalPlan(env,input.clientId),...await reviews(env,input.clientId),...await templates(env,input.clientId,'coach')});
  if(action==='profile')return json(await store.saveProfile(env,input.clientId,input,owner,{admin:true}));
  if(['devices','device-revoke','device-restore'].includes(action))return json(await installations.admin(env,action,input,owner));
  if(action==='version')return json({version:await store.version(env,input.id,input.clientId)});
  if(action==='publish')return json(await store.publish(env,input,owner,origin),201);
  if(action==='file')return store.file(env,input);
  if(action==='foods')return json(await foods(env));
  if(action==='save-food')return json(await saveFood(env,input,owner));
  if(action==='templates')return json(await templates(env,input.clientId||null,'coach'));if(action==='archived-templates')return json({templates:(await rowsForArchives(env)).map(row=>({...row,snapshot:JSON.parse(row.snapshot)}))});
  if(action==='save-template')return json(await saveTemplate(env,input.clientId||null,input,owner,'coach'));
  if(action==='week')return json(await diary.week(env,input.clientId,input.start,input.end));
  if(action==='week-csv'){const summary=await diary.week(env,input.clientId,input.start,input.end);return new Response(diary.weekCSV(summary),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="nutrition-'+input.start+'-'+input.end+'.csv"','Cache-Control':'private, no-store'}});}
  if(action==='review-decline'){const result=await db(env).prepare("UPDATE planner_reviews SET status='declined',resolved_at=?1,resolved_by=?2,coach_reply=?5 WHERE id=?3 AND client_id=?4 AND status='pending' RETURNING id").bind(now(),owner,input.id,input.clientId,clean(input.reply||'',8000)).first();if(!result)fail('review_not_pending',409);return json({ok:true});}
  if(action==='workout-import')return json(await workouts.imported(env,input.clientId,input,owner));
  if(action==='workout-notes')return json(await workouts.note(env,input.clientId,input,owner));
  if(action==='workouts')return json(await workouts.list(env,input.clientId,input.start,input.end));
  if(action==='setup-invitation'){
   if(input.identityVerified!==true)fail('verify_client_identity_first');
   if(!(await store.profile(env,input.clientId)).enabled)fail('portal_access_disabled',409);
   const manualDelivery=input.delivery==='manual',recovery=input.recovery===true;
   const manualAudit=manualDelivery?plannerEvent(env,{clientId:input.clientId,kind:recovery?'portal_recovery_manual':'portal_setup_manual',actor:owner,at:now()}):null;
   let invitation;try{invitation=await auth.issueEnrolment(env,input.clientId,owner,origin,{recovery,identityVerified:input.identityVerified===true,manualDelivery,manualAudit});}catch(error){if(error.code==='client_sign_in_required')fail('portal_invitation_ineligible',409);throw error;}
   const response=json(invitation,201);response.headers.set('Cache-Control','private, no-store');return response;
  }
  if(action==='passkeys'){return json({passkeys:(await db(env).prepare('SELECT id,label,created_at,last_used_at,revoked_at FROM planner_passkeys WHERE client_id=?1').bind(input.clientId).all()).results||[]});}
  if(action==='delivery'){
   const client=await store.client(env,input.clientId),url=(env.CLIENT_PORTAL_ORIGIN||origin)+(env.DOMAIN_MIGRATION_STAGE==='pwa'?'/':'/client'),message='Hello '+client.name+', your updated coaching plan is available in your private dashboard: '+url;
   if(input.channel==='email'){await mail.enqueue(env,'plan-notification-'+input.clientId+'-'+uid(),'planReady',client.email,{actionUrl:url});await plannerEvent(env,{clientId:input.clientId,kind:'plan_notification_email',actor:owner,at:now()}).run();return json({queued:true});}
   return json({...whatsappMessage(client.whatsapp_phone||'',message),message,url,manual:true});
  }
  return null;
 }
 async function checkinSummary(env,id){
  const schedule=await db(env).prepare('SELECT checkin_schedule_enabled,checkin_interval_days,checkin_next_date FROM coaching_clients WHERE id=?1').bind(id).first(),last=await db(env).prepare('SELECT week_start,week_end,created_at,reviewed_at FROM coaching_checkins WHERE client_id=?1 ORDER BY created_at DESC LIMIT 1').bind(id).first();
  const checkins=await checkinService.list(env,id);return {active:checkins.active,previous:checkins.previous,nextDue:schedule?.checkin_schedule_enabled?schedule.checkin_next_date:null,intervalDays:schedule?.checkin_interval_days||7,last:last?{periodStart:last.week_start,periodEnd:last.week_end,submittedAt:last.created_at,reviewedAt:last.reviewed_at}:null};
 }
 async function client(request,env,action,input,origin){
  if(env.DOMAIN_MIGRATION_STAGE==='pwa'&&!phoneRequest(request))fail('mobile_device_required',403);
  if(action==='setup-context')return json(await auth.setupContext(env,input.setupToken));
  if(action==='request-setup-code')return json(await auth.requestSetupCode(env,input.setupToken,origin));
  if(action==='auth-options')return json(await auth.authenticationOptions(env,origin));
  if(action==='auth-verify')return auth.authenticationVerify(request,env,input,origin);
  if(action==='logout')return auth.logout(request,env);
  if((action==='register-options'||action==='register-verify')&&input.setupToken){return action==='register-options'?json(await auth.registrationOptions(env,input,origin)):auth.registrationVerify(request,env,input,origin);}
  const client=await auth.identity(request,env,{touch:action==='activity'}),id=client.client_id,actor='client:'+id;
  if(action==='activity')return json({ok:true});
  const notifications=await clientNotifications(env,id,action,input,now(),{client,request,origin});if(notifications)return notifications;
  const referrals=createReferrals({now,mail});if(action==='referrals')return json(await referrals.summary(env,id));if(action==='referral-claim'){if(client.status==='left')fail('client_downloads_only',403);return json(await referrals.claim(env,id,input));}
  if(action==='devices'||action.startsWith('device-')){const result=await installations.client(env,client,action,input,origin);if(result)return json(result);}
  if(client.status==='left'&&!['bootstrap','account','version','file','documents','document-file','nutrition-pdf','training-state','training-item','training-pdf','training-csv','sync-diagnostic','day','week','nutrition-media','nutrition-foods','nutrition-shopping','templates','workouts','seen'].includes(action))fail('client_downloads_only',403);
  if(action==='schedule-state')return json(await scheduleChanges.state(env,id,input));
  if(action==='schedule-preview')return json(await scheduleChanges.preview(env,id,input));
  if(action==='schedule-apply')return json(await scheduleChanges.apply(env,id,input));
  if(action==='schedule-retrospective')return json(await scheduleChanges.retrospective(env,id,input));
  if(action.startsWith('nutrition-')&&!['nutrition-pdf'].includes(action)||action==='week'){const response=await nutritionService.client(env,id,action,input);if(response)return response;}
  if(action==='training-state')return json(await training.state(env,id));
  if(action==='training-item')return json(await training.item(env,id,input.kind,input.id));
  if(action==='training-save')return json(await training.save(env,id,input,actor));
  if(action==='training-csv')return new Response(await training.exportCSV(env,id),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="training-history.csv"','Cache-Control':'private, no-store'}});
  if(action==='training-pdf')return trainingPDF(env,id,input,origin);
  if(action==='sync-diagnostic')return json(await diagnostic(env,id,input));
  if(action==='nutrition-pdf')return nutritionPDF(env,id,input,origin);
  if(action==='billing-setup'){await assertBillingAllowed(env,id);const row=await db(env).prepare("SELECT * FROM onboarding_submissions WHERE client_id=?1 AND kind='contract' AND current=1 AND contract_state LIKE 'complete%'").bind(id).first();if(!row)fail('contract_required',409);if(await db(env).prepare("SELECT id FROM coaching_cancellations WHERE contract_id=?1 AND status='processed' LIMIT 1").bind(row.id).first())fail('contract_cancelled',410);const access=createDownloads({now,fetch,getJSON:async(env,key)=>{const object=await env.ONBOARDING_FILES.get(key);if(!object)fail('document_not_available',404);return object.json();}});return json({url:origin+'/onboarding/payment#payment='+await access.paymentAccess(env,row)});}
  if(action==='billing-portal'){await assertBillingAllowed(env,id);const account=await accountFor(env,id);if(!account?.customer_id)fail('payment_authorisation_required',409);if(!env.STRIPE_PORTAL_CONFIGURATION_ID)fail('stripe_portal_setup_required',503);const session=await stripeClient(env,fetch).billingPortal.sessions.create({customer:account.customer_id,configuration:env.STRIPE_PORTAL_CONFIGURATION_ID,return_url:origin+'/',locale:'auto'});return json({url:session.url});}
  if(action==='account'){const exemption=await paymentExemption(env,id),account=await accountFor(env,id);return json({paymentExemption:exemption,paymentSetupRequired:exemption.version>0&&!exemption.blocked&&!account?.subscription_id&&!account?.schedule_id,account:account?{status:account.status,paymentMethod:account.method_summary||account.payment_method,nextPaymentAt:account.next_payment_at,nextPaymentAmount:account.next_payment_amount,cancelAt:account.cancel_at}:null});}
  if(action==='documents')return json(await documents.list(env,id,input));
  if(action==='document-file')return documents.file(env,id,input);
  if(action==='seen'){
   if(['nutrition','training'].includes(input.kind)){const version=await store.version(env,input.id,id);if(version.kind!==input.kind)fail('invalid_request');await db(env).batch([db(env).prepare('UPDATE planner_portal_state SET seen_'+input.kind+'=?1 WHERE client_id=?2').bind(version.id,id),db(env).prepare('INSERT INTO planner_version_views(client_id,version_id,first_opened_at) VALUES(?1,?2,?3) ON CONFLICT DO NOTHING').bind(id,version.id,now())]);}
   else if(input.kind==='checkins')await db(env).prepare('UPDATE planner_portal_state SET seen_checkin_at=?1 WHERE client_id=?2').bind(now(),id).run();
   else fail('invalid_request');return json({ok:true});
  }
  if(action==='register-options')return json(await auth.registrationOptions(env,input,origin,client));
  if(action==='register-verify')return auth.registrationVerify(request,env,input,origin,client);
  if(action==='bootstrap'){const versions=await store.versions(env,id),first=await db(env).prepare('INSERT INTO planner_portal_state(client_id,first_seen_at) VALUES (?1,?2) ON CONFLICT(client_id) DO NOTHING RETURNING client_id').bind(id,now()).first(),state=await db(env).prepare('SELECT * FROM planner_portal_state WHERE client_id=?1').bind(id).first();return json({firstVisit:!!first,portalState:state,departure:client.status==='left'?{accessUntil:client.portal_access_until,downloadsOnly:true}:null,profile:await store.profile(env,id),versions:versions.map(meta),current:{nutrition:versions.find(v=>v.kind==='nutrition')||null,training:versions.find(v=>v.kind==='training')||null},personalPlan:await diary.personalPlan(env,id),ownPlan:await diary.personalPlan(env,id,{source:'own'}),personalPlans:await diary.personalPlans(env,id),checkinSummary:await checkinSummary(env,id),...await reviews(env,id),...await templates(env,id,'client'),checkins:(await db(env).prepare("SELECT id,created_at,expires_at,snapshot FROM onboarding_invites WHERE client_id=?1 AND kind='checkin' AND status IN ('active','expired') ORDER BY created_at DESC").bind(id).all()).results||[]});}
  if(action==='version')return json({version:await store.version(env,input.id,id)});
  if(action==='profile')return json(await store.saveProfile(env,id,input,actor));
  if(action==='foods')return json(await foods(env));
  if(action==='file')return store.file(env,{...input,clientId:id});
  if(action==='personal-delete')return json(await diary.deletePersonal(env,id,input,actor));
  if(action==='personal-save')return json(await diary.savePersonal(env,id,input,actor));
  if(action==='personal-restore')return json(await diary.restore(env,id,actor,input));
  if(action==='review')return json(await diary.submitReview(env,id,input,actor),201);
  if(action==='day')return json(await diary.getDay(env,id,input.date,{timeZone:input.timeZone||'UTC'}));
  if(action==='day-save')return json(await diary.saveDay(env,id,input,actor));
  if(action==='save-template')return json(await saveTemplate(env,id,input,actor,'client'));
  if(action==='templates')return json(await templates(env,id,'client'));
  if(action==='workout-import')return json(await workouts.imported(env,id,input,actor));
  if(action==='workout-notes')return json(await workouts.note(env,id,input,actor));
  if(action==='workouts')return json(await workouts.list(env,id,input.start,input.end));
  if(action==='passkeys')return json({passkeys:(await db(env).prepare('SELECT id,label,created_at,last_used_at FROM planner_passkeys WHERE client_id=?1 AND revoked_at IS NULL').bind(id).all()).results||[]});
  if(action==='revoke-passkey'){const count=await db(env).prepare('SELECT COUNT(*) AS n FROM planner_passkeys WHERE client_id=?1 AND revoked_at IS NULL').bind(id).first();if(count.n<2)fail('keep_at_least_one_passkey');const removed=await db(env).prepare('UPDATE planner_passkeys SET revoked_at=?1 WHERE client_id=?2 AND id=?3 AND revoked_at IS NULL AND (SELECT COUNT(*) FROM planner_passkeys WHERE client_id=?2 AND revoked_at IS NULL)>1 RETURNING id').bind(now(),id,input.id).first();if(!removed)fail('keep_at_least_one_passkey');return json({ok:true});}
  if(action==='checkin-list')return json(await checkinService.list(env,id));
  if(action==='checkin-submission')return json(await checkinService.submission(env,id,input.id));
  if(action==='checkin-link'){const row=input.id?await checkinService.inviteFor(env,id,input.id):await db(env).prepare("SELECT id FROM onboarding_invites WHERE client_id=?1 AND kind='checkin' AND status IN ('active','expired') ORDER BY created_at DESC LIMIT 1").bind(id).first();if(!row)fail('checkin_not_available',404);const {keyedToken}=await import('./onboarding-downloads.js');const token='c1e7c1e7c1e7c1e7'+uid().replaceAll('-','')+uid().replaceAll('-','').slice(0,16);await db(env).prepare('INSERT INTO planner_checkin_access (token_hash,invite_id,client_id,expires_at) VALUES (?1,?2,?3,?4)').bind(await hash(token),row.id,id,now()+86400000).run();return json({url:origin+'/check-in#token='+token});}
  return null;
 }
 return {admin,client,store,diary,auth,workouts,training,installations,nutritionService,scheduleChanges,checkinService,cleanup:async env=>{await workspace.cleanup(env);await auth.cleanup(env);await nutritionService.cleanup(env);}};
}
