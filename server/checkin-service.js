import {fail,json,clean} from './onboarding-core.js';
import {addDays,daysBetween,isoDate} from '../assets/coaching/billing-rules.js';
import {homeSchedule,cardioPrescription} from '../assets/planner/home-model.js';
import {legacySessions} from '../assets/training/model.js';
import {readScheduleCalendar,scheduledWorkouts} from './schedule-calendar.js';
import {CHECKIN_DESIGN_VERSION,QUESTIONS,LEGACY_QUESTIONS,permanentQuestions,activeQuestions,completion,reportingStats,graphRange,trainingSeries,inPeriod} from '../assets/check-in/model.js';

export function createCheckinService({store,diary,training,nutritionService,now=()=>Date.now()}){
 const db=env=>env.ONBOARDING_DB;
 const read=async(env,key)=>{const object=await env.ONBOARDING_FILES.get(key);if(!object)fail('not_found',404);return object.json();};
 async function settings(env,clientId){const row=await db(env).prepare('SELECT * FROM checkin_question_settings WHERE client_id=?1').bind(clientId).first();return {temporary:{},...(row?JSON.parse(row.snapshot):{}),revision:row?.revision||0};}
 async function configure(env,input,owner){
  if(!await db(env).prepare('SELECT id FROM coaching_clients WHERE id=?1').bind(input.clientId).first())fail('not_found',404);
  const previous=await settings(env,input.clientId);if(input.revision!==undefined&&input.revision!==previous.revision)fail('planner_conflict',409);
  const temporary={};
  for(const question of QUESTIONS.filter(row=>row.temporary)){
   const value=input.temporary?.[question.id];if(!value)continue;
   const count=value.count===null?null:Number(value.count);if(count!==null&&(!Number.isInteger(count)||count<1||count>100))fail('invalid_question_duration');
   const old=previous.temporary[question.id],same=old&&old.count===count&&old.planId===(value.planId||null)&&value.restart!==true;
   temporary[question.id]={count,planId:clean(value.planId||'',150)||null,activationId:same?old.activationId:crypto.randomUUID(),activatedAt:same?old.activatedAt:now()};
  }
  const row=await db(env).prepare('INSERT INTO checkin_question_settings(client_id,snapshot,revision,updated_at) VALUES(?1,?2,1,?3) ON CONFLICT(client_id) DO UPDATE SET snapshot=excluded.snapshot,revision=checkin_question_settings.revision+1,updated_at=excluded.updated_at WHERE checkin_question_settings.revision=?4 RETURNING revision').bind(input.clientId,JSON.stringify({temporary}),now(),previous.revision).first();if(!row)fail('planner_conflict',409);
  return {ok:true,temporary,revision:row.revision};
 }
 async function configuration(env,clientId,period){
  const rows=(await db(env).prepare("SELECT snapshot FROM onboarding_invites WHERE client_id=?1 AND kind='checkin' ORDER BY json_extract(snapshot,'$.checkinWeek.end') DESC,created_at DESC,id DESC").bind(clientId).all()).results||[];
  const snapshots=rows.map(row=>JSON.parse(row.snapshot)),same=snapshots.find(s=>s.checkinWeek?.start===period.start&&s.checkinWeek?.end===period.end&&s.checkinQuestions);
  if(same)return same.checkinQuestions;
  const rules=await settings(env,clientId),questions=permanentQuestions(),activations={};
  for(const question of QUESTIONS.filter(row=>row.temporary)){
   const rule=rules.temporary[question.id];if(!rule)continue;
   const used=new Set(snapshots.filter(s=>s.checkinQuestions?.activations?.[question.id]===rule.activationId).map(s=>s.checkinWeek.start+':'+s.checkinWeek.end)).size;
   if(rule.count===null||used<rule.count){questions.push({...question,planId:rule.planId});activations[question.id]=rule.activationId;}
  }
  const last=snapshots[0],before=last?.checkinQuestions?.questions||(last?[...LEGACY_QUESTIONS,...permanentQuestions().filter(q=>['activity','nutrition','sleep','feel'].includes(q.id))]:[]),removed=before.filter(q=>!questions.some(row=>row.id===q.id));
  return {version:CHECKIN_DESIGN_VERSION,questions,removed,activations,settingsRevision:rules.revision};
 }
 async function inviteFor(env,clientId,id){const invite=await db(env).prepare("SELECT * FROM onboarding_invites WHERE id=?1 AND client_id=?2 AND kind='checkin' AND status IN ('active','expired')").bind(id,clientId).first();if(!invite)fail('checkin_not_available',404);return invite;}
 async function records(env,clientId,period,custom){
  const range=graphRange(period,custom),start=[range.plot.start,range.previous.start,period.start].sort()[0],end=[range.plot.end,period.end].sort().at(-1);
  if(!isoDate(start)||!isoDate(end)||daysBetween(start,end)>731)fail('invalid_graph_range');
  const [state,nutrition,profile]=await Promise.all([training.state(env,clientId),diary.week(env,clientId,start,end,{maxDays:732,timeZone:(await db(env).prepare('SELECT checkin_timezone FROM coaching_clients WHERE id=?1').bind(clientId).first())?.checkin_timezone||'Europe/Berlin'}),store.profile(env,clientId)]);
  const versions=await store.versions(env,clientId);for(const row of nutrition.days)if(row.day){const sourceId=row.day.baseVersionId||row.day.source?.id;row.prescribed=versions.find(v=>v.kind==='nutrition'&&v.id===sourceId)||null;}
  const sessions=[...state.sessions,...legacySessions(state.legacy)].filter(row=>!row.deleted&&row.status==='complete'&&row.date>=start&&row.date<=end),weights=state.bodyWeights.filter(row=>!row.deleted&&row.date>=start&&row.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||(a.recordedAt||0)-(b.recordedAt||0)),cardio=state.cardioLogs.filter(row=>!row.deleted&&row.date>=start&&row.date<=end);
  const schedule=homeSchedule(profile.preferences.homeSchedule),guide=cardioPrescription(schedule,state),prescribed=[];
  const calendar=await readScheduleCalendar(env,clientId),timeZone=(await db(env).prepare('SELECT checkin_timezone FROM coaching_clients WHERE id=?1').bind(clientId).first())?.checkin_timezone||'Europe/Berlin';
  for(let date=period.start;date<=period.end;date=addDays(date,1))for(const entry of await scheduledWorkouts(versions,calendar,date,timeZone))prescribed.push({date,templateId:entry.id,name:entry.template.name,template:entry.template});
  const workoutCardio=sessions.filter(row=>inPeriod(row.date,period)).flatMap(session=>(session.exercises||[]).filter(ex=>ex.type==='distance'||ex.category==='cardio'||['mg:jump-rope','mg:stair-climber','mg:elliptical'].includes(ex.exerciseId)).map(ex=>({id:session.id+':'+ex.id,date:session.date,minutes:ex.setRows.filter(set=>set.completed).reduce((sum,set)=>sum+(set.seconds||0),0)/60,activity:ex.name,sessionId:session.id}))).filter(row=>row.minutes>0);
  return {period,collectedAt:now(),training:{sessions,prescribed,completed:sessions.filter(row=>inPeriod(row.date,period)).length,target:prescribed.length||null},weights,cardio:{sessions:[...cardio.filter(row=>inPeriod(row.date,period)),...workoutCardio],target:guide.weeklyMinutes?guide.weeklyMinutes*(daysBetween(period.start,period.end)+1)/7:null,prescription:guide},nutrition};
 }
 async function context(env,invite){const snapshot=JSON.parse(invite.snapshot),configuration=snapshot.checkinQuestions||await configurationForLegacy(env,invite),draft=await db(env).prepare('SELECT snapshot,revision,updated_at FROM checkin_drafts WHERE invite_id=?1 AND client_id=?2').bind(invite.id,invite.client_id).first();return {configuration,records:await records(env,invite.client_id,snapshot.checkinWeek),draft:draft?{...JSON.parse(draft.snapshot),revision:draft.revision,updatedAt:draft.updated_at}:null,limits:limits(env)};}
 async function configurationForLegacy(env,invite){const snapshot=JSON.parse(invite.snapshot),config=await configuration(env,invite.client_id,snapshot.checkinWeek);await db(env).prepare('UPDATE onboarding_invites SET snapshot=?1 WHERE id=?2 AND status IN (\'active\',\'expired\')').bind(JSON.stringify({...snapshot,checkinQuestions:config}),invite.id).run();return config;}
 const limits=env=>({voices:Math.max(0,Math.min(20,Number(env.CHECKIN_MAX_VOICES??5))),files:Math.max(0,Math.min(20,Number(env.CHECKIN_MAX_FILES??5))),photos:Math.max(0,Math.min(20,Number(env.CHECKIN_MAX_PHOTOS??10))),maxBytes:Math.min(10*1024*1024,Number(env.CHECKIN_MAX_FILE_BYTES)||10*1024*1024),totalBytes:Math.min(100*1024*1024,Number(env.CHECKIN_MAX_TOTAL_BYTES)||50*1024*1024)});
 async function saveDraft(env,invite,input){
  const value=input.draft;if(!value||typeof value!=='object'||JSON.stringify(value).length>300000)fail('invalid_checkin_draft');
  const previous=await db(env).prepare('SELECT revision FROM checkin_drafts WHERE invite_id=?1 AND client_id=?2').bind(invite.id,invite.client_id).first();
  if((input.revision||0)!==(previous?.revision||0))fail('planner_conflict',409);
  const row=await db(env).prepare('INSERT INTO checkin_drafts(invite_id,client_id,snapshot,revision,updated_at) VALUES(?1,?2,?3,1,?4) ON CONFLICT(invite_id) DO UPDATE SET snapshot=excluded.snapshot,revision=checkin_drafts.revision+1,updated_at=excluded.updated_at WHERE checkin_drafts.client_id=?2 AND checkin_drafts.revision=?5 RETURNING revision').bind(invite.id,invite.client_id,JSON.stringify(value),now(),input.revision||0).first();if(!row)fail('planner_conflict',409);return {ok:true,revision:row.revision,updatedAt:now()};
 }
 async function list(env,clientId){
  const active=(await db(env).prepare("SELECT i.id,i.snapshot,i.created_at,i.expires_at,d.snapshot AS draft FROM onboarding_invites i LEFT JOIN checkin_drafts d ON d.invite_id=i.id WHERE i.client_id=?1 AND i.kind='checkin' AND i.status IN ('active','expired') ORDER BY json_extract(i.snapshot,'$.checkinWeek.end') DESC,i.created_at DESC").bind(clientId).all()).results||[];
  const previous=(await db(env).prepare('SELECT c.submission_id AS id,c.week_start,c.week_end,c.created_at,c.reviewed_at,c.coach_feedback FROM coaching_checkins c JOIN onboarding_submissions s ON s.id=c.submission_id WHERE c.client_id=?1 AND s.current=1 ORDER BY c.week_end DESC,c.created_at DESC').bind(clientId).all()).results||[];
  return {active:active.map(row=>{const snapshot=JSON.parse(row.snapshot),draft=row.draft?JSON.parse(row.draft):{};return {id:row.id,period:snapshot.checkinWeek,createdAt:row.created_at,draft:!!row.draft,questions:snapshot.checkinQuestions?.questions,removed:snapshot.checkinQuestions?.removed,...completion(snapshot.checkinQuestions,draft),status:'draft',due:row.created_at};}),previous:previous.map(row=>({id:row.id,period:{start:row.week_start,end:row.week_end},submittedAt:row.created_at,reviewedAt:row.reviewed_at,status:row.coach_feedback?.trim()?'feedback':row.reviewed_at?'reviewed':'submitted'}))};
 }
 async function submission(env,clientId,id){
  const row=await db(env).prepare('SELECT c.*,s.manifest_key FROM coaching_checkins c JOIN onboarding_submissions s ON s.id=c.submission_id WHERE c.client_id=?1 AND c.submission_id=?2 AND s.current=1').bind(clientId,id).first();if(!row)fail('not_found',404);
  const record=await read(env,'submissions/'+id+'/record.json');return {id,period:{start:row.week_start,end:row.week_end},checkin:record.data.checkin,reviewedAt:row.reviewed_at,feedback:row.coach_feedback||'',submittedAt:row.created_at};
 }
 async function prepareSubmission(env,invite,input){
  if(!input||typeof input!=='object'||!Array.isArray(input.restored||[])||input.restored?.length>20)fail('invalid_checkin');
  const snap=JSON.parse(invite.snapshot),configuration=snap.checkinQuestions||await configurationForLegacy(env,invite),questions=activeQuestions(configuration,input),progress=completion(configuration,input);
  if(progress.answered!==progress.total)fail('checkin_incomplete');
  const scores=Object.fromEntries(questions.map(q=>[q.id,input.scores[q.id]])),notes={};
  for(const section of ['training','nutrition','overall']){const value=input.sectionNotes?.[section]||{};if(value.recording)fail('unfinished_recording');notes[section]={text:clean(value.text||'',12000),voices:[],files:[]};}
  const attachments=[],max=limits(env);let total=0;
  const groups=[...['training','nutrition','overall'].flatMap(section=>[['voices','voice'],['files','file']].map(([group,kind])=>({section,group,kind,values:input.sectionNotes?.[section]?.[group]||[],limit:max[group]}))),{section:'photos',group:'photos',kind:'file',values:input.photos||[],limit:max.photos}];
  for(const group of groups){if(!Array.isArray(group.values)||group.values.length>group.limit)fail('too_many_files');for(const file of group.values){
   const row=await db(env).prepare("SELECT * FROM nutrition_attachments WHERE id=?1 AND client_id=?2 AND checkin_invite_id=?3 AND purpose='checkin' AND kind=?4 AND state='ready'").bind(file.id,invite.client_id,invite.id,group.kind).first();if(!row)fail('attachment_scan_required',423);if(group.section==='photos'&&!row.mime.startsWith('image/'))fail('invalid_progress_photo',415);
   if(attachments.some(a=>a.id===row.id))fail('invalid_attachment');total+=row.size;
   const value={id:row.id,name:clean(file.name||row.original_name,200),originalName:row.original_name,mime:row.mime,size:row.size,sha256:row.sha256,description:group.kind==='voice'?'':clean(file.description||'',8000),duration:row.duration,metadata:JSON.parse(row.metadata),section:group.section,group:group.group};attachments.push({...value,objectKey:row.object_key});if(group.section!=='photos')notes[group.section][group.group].push(value);
  }}
  if(total>max.totalBytes)fail('total_upload_limit',413);if(attachments.filter(a=>a.group==='voices').length>max.voices||attachments.filter(a=>a.group==='files').length>max.files)fail('too_many_files');
  const automaticSnapshot=await records(env,invite.client_id,snap.checkinWeek),stats=reportingStats(automaticSnapshot,snap.checkinWeek),performance=trainingSeries(automaticSnapshot,graphRange(snap.checkinWeek));
  return {week:snap.checkinWeek,version:CHECKIN_DESIGN_VERSION,configuration:{...configuration,questions},scores,sectionNotes:notes,notes:notes.overall.text,trainingLog:notes.training.text,photos:attachments.filter(row=>row.section==='photos').map(({objectKey,...row})=>row),media:attachments.map(({objectKey,...row})=>row),weights:stats.weights.map(row=>({date:row.date,kg:row.valueKg,value:row.valueKg,unit:'kg'})),averageKg:stats.averageKg,automaticSnapshot,statistics:{daysLogged:stats.days.length,averageKg:stats.averageKg,trainingDifference:performance.difference,comparableExercises:performance.comparable},accurate:true,preferredChannel:input.preferredChannel==='whatsapp'?'whatsapp':'email',restored:questions.filter(q=>!(configuration.questions||[]).some(row=>row.id===q.id)).map(q=>q.id),_attachments:attachments};
 }
 async function actions(env,invite,action,input){
  if(action==='checkin-draft-save')return json(await saveDraft(env,invite,input));
  if(action==='checkin-records')return json(await records(env,invite.client_id,JSON.parse(invite.snapshot).checkinWeek,input.range));
  if(action==='checkin-upload')return json(await nutritionService.upload(env,invite.client_id,input,{purpose:'checkin',checkinInviteId:invite.id,limits:limits(env)}),201);
  if(action==='checkin-media')return nutritionService.attachment(env,invite.client_id,input,{purpose:'checkin',checkinInviteId:invite.id});
  return null;
 }
 return {settings,configure,configuration,context,records,saveDraft,list,submission,prepareSubmission,actions,inviteFor,limits};
}
