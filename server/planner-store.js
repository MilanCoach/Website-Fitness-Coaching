import {homeSchedule} from '../assets/planner/home-model.js';
import {guideProgress} from '../assets/planner/guide-model.js';
import {protectNotes} from '../assets/planner/content.js';
import {hashBytes,json,fail,clean} from './onboarding-core.js';
import {archiveDigest} from './onboarding-replacements.js';
import {normalisePlan,normaliseNewPlan,clone,uid} from '../assets/planner/model.js';
import {makePlanExcel,makePlanPDF} from './planner-exports.js';
import {syncPage} from './sync-page.js';
export const versionRow=row=>row?{id:row.id,clientId:row.client_id,kind:row.kind,sequence:row.sequence,title:row.title,author:row.author,publishedAt:row.published_at,baseVersionId:row.base_version_id,reviewId:row.review_id,publicationNote:row.publication_note||'',plan:JSON.parse(row.plan)}:null;
export const validate=fn=>{try{return fn();}catch(error){fail('planner_invalid_input',400,clean(error.message,400));}};
export const plannerEvent=(env,{clientId,subjectId=null,kind,actor,at,detail={}})=>env.ONBOARDING_DB.prepare('INSERT INTO planner_events (id,client_id,subject_id,kind,actor,created_at,detail) VALUES (?1,?2,?3,?4,?5,?6,?7)').bind(uid(),clientId,subjectId,kind,actor,at,JSON.stringify(detail));
export function createPlannerStore({now=()=>Date.now(),pdf=makePlanPDF}={}){
 const db=env=>env.ONBOARDING_DB;
 const client=async(env,id)=>{const row=await db(env).prepare('SELECT * FROM coaching_clients WHERE id=?1 AND deleted_at IS NULL').bind(id).first();if(!row)fail('client_not_found',404);return row;};
 const versions=async(env,id)=>{await client(env,id);return ((await db(env).prepare('SELECT * FROM planner_versions WHERE client_id=?1 ORDER BY kind,sequence DESC').bind(id).all()).results||[]).map(versionRow);};
 const version=async(env,id,clientId)=>{const row=await db(env).prepare('SELECT * FROM planner_versions WHERE id=?1 AND client_id=?2').bind(id,clientId).first();if(!row)fail('plan_not_found',404);return versionRow(row);};
 const latest=async(env,id,kind)=>versionRow(await db(env).prepare('SELECT * FROM planner_versions WHERE client_id=?1 AND kind=?2 ORDER BY sequence DESC LIMIT 1').bind(id,kind).first());
 async function profile(env,id){
  const c=await client(env,id),row=await db(env).prepare('SELECT * FROM planner_profiles WHERE client_id=?1').bind(id).first();let birthDate=null,sex=null,coachingStart=null,responseHours=null;
  const records=(await db(env).prepare("SELECT kind,manifest_key FROM onboarding_submissions WHERE client_id=?1 AND kind IN ('contract','questionnaire') AND current=1 ORDER BY created_at DESC LIMIT 4").bind(id).all()).results||[];
  for(const entry of records){try{const object=await env.ONBOARDING_FILES.get(entry.manifest_key.replace(/manifest\.json$/,'record.json')),record=object?await object.json():null;birthDate||=record?.data?.identity?.birthDate||null;sex||=record?.data?.answers?.sex||null;coachingStart||=record?.snapshot?.startDate||null;if(entry.kind==='contract'&&responseHours===null)responseHours=record?.snapshot?.responseHours||Number(JSON.stringify(record?.snapshot?.sections||[]).match(/within (\d+) hours/)?.[1])||48;}catch{}}
  if(!coachingStart){const version=await db(env).prepare("SELECT published_at FROM planner_versions WHERE client_id=?1 AND kind='nutrition' ORDER BY sequence LIMIT 1").bind(id).first();if(version)coachingStart=new Date(version.published_at).toISOString().slice(0,10);}
  const preferences=row?JSON.parse(row.preferences):{language:c.language||'en',massUnit:'g',weightUnit:'kg',theme:'system'};delete preferences.foodLanguage;
  return {clientId:id,name:c.name,email:c.email,phone:c.whatsapp_phone||'',birthDate,sex,coachingStart,responseHours:responseHours||48,enabled:!!row?.enabled,preferences,guides:row?JSON.parse(row.guides):{},revision:row?.revision||0};
 }
 async function prepareProfile(env,id,input,{admin=false}={}){
  const previous=await profile(env,id);if(input.revision!==previous.revision)fail('planner_conflict',409);
  const p=input.preferences||previous.preferences,preferences={language:['en','de','fr','sr'].includes(p.language)?p.language:'en',massUnit:['g','oz','lb'].includes(p.massUnit)?p.massUnit:'g',weightUnit:['kg','lb'].includes(p.weightUnit)?p.weightUnit:'kg',theme:['light','dark','black','system'].includes(p.theme)?p.theme:'system',exerciseLanguage:['en','de','fr','sr'].includes(p.exerciseLanguage)?p.exerciseLanguage:'en',homeSchedule:validate(()=>homeSchedule(admin?p.homeSchedule:previous.preferences.homeSchedule,{strict:admin})),defaultRestSeconds:Number.isFinite(p.defaultRestSeconds)?Math.min(86400,Math.max(0,p.defaultRestSeconds)):90,distanceUnit:['km','mi','m','yd'].includes(p.distanceUnit)?p.distanceUnit:'km',nutritionDefault:typeof p.nutritionDefault==='string'&&/^(auto|coach|diary|personal:[a-zA-Z0-9_:-]{1,160})$/.test(p.nutritionDefault)?p.nutritionDefault:'auto',nutritionNotesRead:String(p.nutritionNotesRead||'').slice(0,160)};
  preferences.appGuide=guideProgress(admin?previous.preferences.appGuide:p.appGuide??previous.preferences.appGuide);
  const guides=admin?Object.fromEntries(['overview','sleep','hydration','activity','supplements','trainingSetup'].map(key=>[key,clean(input.guides?.[key]||'',20000)])):previous.guides;
  const enabled=admin?input.enabled===true:previous.enabled;
  return {previous,preferences,guides,enabled};
 }
 async function saveProfile(env,id,input,actor,{admin=false}={}){
  const {previous,preferences,guides,enabled}=await prepareProfile(env,id,input,{admin});
  const row=await db(env).prepare('INSERT INTO planner_profiles (client_id,enabled,preferences,guides,revision,updated_at,updated_by) VALUES (?1,?2,?3,?4,1,?5,?6) ON CONFLICT(client_id) DO UPDATE SET enabled=excluded.enabled,preferences=excluded.preferences,guides=excluded.guides,revision=planner_profiles.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE planner_profiles.revision=?7 RETURNING revision').bind(id,enabled?1:0,JSON.stringify(preferences),JSON.stringify(guides),now(),actor,input.revision).first();if(!row)fail('planner_conflict',409);
  if(!enabled)await db(env).prepare('UPDATE planner_sessions SET revoked_at=?1 WHERE client_id=?2 AND revoked_at IS NULL').bind(now(),id).run();
  return profile(env,id);
 }
 async function publish(env,input,actor,origin){
  const c=await client(env,input.clientId),plan=validate(()=>normaliseNewPlan(input.plan)),publicationNote=clean(input.publicationNote||'',8000);
  if(!/^[a-zA-Z0-9_-]{20,100}$/.test(input.requestId||''))fail('publication_request_required');
  const previous=await db(env).prepare('SELECT * FROM planner_versions WHERE request_id=?1').bind(input.requestId).first();if(previous){if(previous.client_id!==c.id||(previous.plan!==JSON.stringify(plan)||previous.publication_note!==publicationNote))fail('publication_request_reused',409);return {version:versionRow(previous),alreadyPublished:true};}
  const current=await latest(env,c.id,plan.kind);if((input.baseVersionId||null)!==(current?.id||null))fail('plan_changed_reload',409);
  let trainingReview;if(input.trainingReviewId){trainingReview=await db(env).prepare("SELECT * FROM training_items WHERE client_id=?1 AND kind='request' AND id=?2 AND state='pending' AND revision=?3").bind(c.id,input.trainingReviewId,input.trainingReviewRevision).first();if(!trainingReview||plan.kind!=='training')fail('review_not_pending',409);}
  let review;if(input.reviewId){review=await db(env).prepare("SELECT * FROM planner_reviews WHERE id=?1 AND client_id=?2 AND status='pending'").bind(input.reviewId,c.id).first();if(!review||plan.kind!=='nutrition')fail('review_not_pending',409);if(review.base_version_id!==current?.id&&!input.confirmRebase)fail('review_base_changed',409);}
  if(plan.kind==='nutrition')protectNotes(plan,[review?JSON.parse(review.snapshot):null,current?.plan],'coach');
  if(plan.kind==='training'){const proposal=trainingReview?JSON.parse(trainingReview.snapshot).proposal:null;for(const routine of plan.routines){const reference=routine.id===proposal?.id?proposal:current?.plan.routines.find(row=>row.id===routine.id);routine.notes.client=reference?.notes?.client||'';for(const exercise of routine.exercises)exercise.notes.client=reference?.exercises?.find(row=>row.id===exercise.id)?.notes?.client||'';}}
  const v={id:uid(),clientId:c.id,kind:plan.kind,sequence:(current?.sequence||0)+1,title:plan.title,author:actor,publishedAt:now(),baseVersionId:current?.id||null,reviewId:review?.id||null,publicationNote,plan},prefix='plans/'+c.id+'/'+v.id+'/',manifestKey=prefix+'manifest.json';
  const record=new TextEncoder().encode(JSON.stringify(v,null,2)),excel=makePlanExcel(v,c.name),document=await pdf(env,v,c.name,origin);
  const files=[];for(const [id,name,mime,bytes]of [['document',plan.kind+'-v'+v.sequence+'.pdf','application/pdf',document],['spreadsheet',plan.kind+'-v'+v.sequence+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',excel],['record',plan.kind+'-v'+v.sequence+'.json','application/json',record]]){const key=prefix+name;await env.ONBOARDING_FILES.put(key,bytes,{httpMetadata:{contentType:mime}});files.push({id,name,mime,key,size:bytes.length,sha256:await hashBytes(bytes),generatedBy:'coaching-planner-v1',syncEligible:true});}
  const manifest={id:v.id,clientId:c.id,clientName:c.name,kind:plan.kind+'-plan',createdAt:v.publishedAt,sequence:v.sequence,files};manifest.archiveDigest=await archiveDigest(manifest);await env.ONBOARDING_FILES.put(manifestKey,JSON.stringify(manifest),{httpMetadata:{contentType:'application/json'}});
  const insert=db(env).prepare('INSERT INTO planner_versions (id,client_id,kind,sequence,title,plan,author,published_at,request_id,base_version_id,review_id,manifest_key,publication_note) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?16 WHERE COALESCE((SELECT id FROM planner_versions WHERE client_id=?2 AND kind=?3 ORDER BY sequence DESC LIMIT 1),\'\')=?13 AND (?11 IS NULL OR EXISTS(SELECT 1 FROM planner_reviews WHERE id=?11 AND status=\'pending\')) AND (?14 IS NULL OR EXISTS(SELECT 1 FROM training_items WHERE client_id=?2 AND kind=\'request\' AND id=?14 AND revision=?15 AND state=\'pending\')) RETURNING id').bind(v.id,c.id,plan.kind,v.sequence,plan.title,JSON.stringify(plan),actor,v.publishedAt,input.requestId,v.baseVersionId,v.reviewId,manifestKey,current?.id||'',input.trainingReviewId||null,input.trainingReviewRevision??null,publicationNote);
  const statements=[insert];if(trainingReview)statements.push(db(env).prepare("UPDATE training_items SET state='approved',snapshot=json_set(snapshot,'$.status','approved','$.issuedVersionId',?1),revision=revision+1,updated_at=?2 WHERE client_id=?3 AND kind='request' AND id=?4 AND revision=?5 AND EXISTS(SELECT 1 FROM planner_versions WHERE id=?1)").bind(v.id,now(),c.id,input.trainingReviewId,input.trainingReviewRevision));if(review)statements.push(db(env).prepare("UPDATE planner_reviews SET status='approved',resolved_at=?1,resolved_by=?2,issued_version_id=?3 WHERE id=?4 AND status='pending' AND EXISTS(SELECT 1 FROM planner_versions WHERE id=?3)").bind(now(),actor,v.id,review.id));

  statements.push(db(env).prepare("INSERT INTO planner_events (id,client_id,subject_id,kind,actor,created_at,detail) SELECT ?1,?2,?3,'plan_published',?4,?5,?6 WHERE EXISTS(SELECT 1 FROM planner_versions WHERE id=?3)").bind(uid(),c.id,v.id,actor,now(),JSON.stringify({kind:plan.kind,sequence:v.sequence,reviewId:review?.id||null})));
  let result;try{result=await db(env).batch(statements);}catch(error){const committed=await db(env).prepare('SELECT * FROM planner_versions WHERE request_id=?1').bind(input.requestId).first();if(committed&&committed.plan===JSON.stringify(plan)&&committed.publication_note===publicationNote)return {version:versionRow(committed),alreadyPublished:true};if(/UNIQUE/.test(error.message))fail('plan_changed_reload',409);throw error;}
  if(!result[0].results?.length)fail('plan_changed_reload',409);return {version:v,archiveQueued:true};
 }
 async function manifest(env,id,clientId){const row=await db(env).prepare('SELECT manifest_key FROM planner_versions WHERE id=?1 AND client_id=?2').bind(id,clientId).first();if(!row)fail('plan_not_found',404);const object=await env.ONBOARDING_FILES.get(row.manifest_key);if(!object)fail('plan_file_unavailable',503);return object.json();}
 async function file(env,input){const m=await manifest(env,input.id,input.clientId),entry=m.files.find(file=>file.id===input.file);if(!entry)fail('file_not_found',404);const object=await env.ONBOARDING_FILES.get(entry.key);if(!object)fail('file_not_found',404);return new Response(object.body,{headers:{'Content-Type':entry.mime,'Content-Disposition':'attachment; filename="'+entry.name+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});}
 async function sync(env,action,input){
  if(action==='plan-list')return json(await syncPage(env,'plans',input));
  const row=await db(env).prepare('SELECT client_id FROM planner_versions WHERE id=?1').bind(input.version||input.id).first();if(!row)fail('plan_not_found',404);const body={...input,id:input.version||input.id,clientId:row.client_id};
  if(action==='plan-file')return file(env,body);const m=await manifest(env,body.id,body.clientId);
  if(action==='plan-manifest')return json(m);
  if(action==='plan-complete'){if(input.digest!==m.archiveDigest||input.files!==m.files.length||input.bytes!==m.files.reduce((sum,f)=>sum+f.size,0))fail('sync_confirmation_invalid',409);await db(env).prepare('INSERT INTO planner_sync_receipts (version_id,digest,files,bytes,completed_at) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(version_id) DO UPDATE SET digest=excluded.digest,files=excluded.files,bytes=excluded.bytes,completed_at=excluded.completed_at').bind(body.id,input.digest,input.files,input.bytes,now()).run();return json({ok:true});}return null;
 }
 return {client,versions,version,latest,profile,prepareProfile,saveProfile,publish,manifest,file,sync};
}
