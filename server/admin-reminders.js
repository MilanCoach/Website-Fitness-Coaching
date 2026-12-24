import {clean,fail,json} from './onboarding-core.js';
import {REMINDER_TEMPLATES,normaliseReminderConfig,reminderAfterDays,reminderLocalParts,reminderEnd,clientReminderConfig} from '../assets/coaching/reminder-model.js';

const decode=row=>row?{...row,config:JSON.parse(row.config),enabled:!!row.enabled}:null;
const decodeItem=row=>({...row,source:JSON.parse(row.source)});
const revisionOf=input=>{const revision=input.revision;if(!Number.isInteger(revision)||revision<0)fail('invalid_reminder_revision');return revision;};
const identity=input=>{const id=clean(input.id||crypto.randomUUID(),100);if(!/^[a-zA-Z0-9:_-]{1,100}$/.test(id))fail('invalid_reminder_id');return id;};
const content=input=>{const title=clean(input.title||'',180),note=clean(input.note||'',4000);if(!title)fail('reminder_title_required');return {title,note};};
const configOf=(input,template=false)=>{try{return normaliseReminderConfig(input,{template});}catch{fail('invalid_reminder_config');}};

export function createAdminReminders({now=()=>Date.now(),store}){
 const db=env=>env.ONBOARDING_DB;
 const rows=async(env,sql,...args)=>(await db(env).prepare(sql).bind(...args).all()).results||[];
 async function templates(env){
  const saved=await rows(env,'SELECT * FROM admin_reminder_templates ORDER BY title,id'),result=REMINDER_TEMPLATES.map(p=>structuredClone(p));
  for(const row of saved){const index=result.findIndex(p=>p.id===row.id),value={...row,standard:row.standard===null?!!result[index]?.standard:!!row.standard,config:JSON.parse(row.config),builtin:index>=0};if(index>=0)result[index]=value;else result.push(value);}
  return result.filter(row=>!row.archived_at);
 }
 async function ensureClientDefaults(env,choices){
  const clients=await rows(env,"SELECT c.id,c.created_at,(SELECT json_extract(i.snapshot,'$.startDate') FROM onboarding_invites i WHERE i.client_id=c.id AND i.kind='contract' ORDER BY i.created_at DESC,i.id DESC LIMIT 1) AS agreed_start FROM coaching_clients c LEFT JOIN admin_reminder_client_defaults d ON d.client_id=c.id WHERE c.deleted_at IS NULL AND c.status='active' AND d.client_id IS NULL"),included=choices.filter(t=>t.standard);
  for(const client of clients){
   const token=crypto.randomUUID(),at=now(),statements=[db(env).prepare("INSERT INTO admin_reminder_client_defaults(client_id,configured_at,setup_token) SELECT ?1,?2,?3 WHERE EXISTS(SELECT 1 FROM coaching_clients WHERE id=?1 AND status='active' AND deleted_at IS NULL) ON CONFLICT DO NOTHING").bind(client.id,at,token)];
   for(const template of included){
    const config=clientReminderConfig(template,at,{createdAt:client.created_at,agreedStart:client.agreed_start});
    statements.push(db(env).prepare("INSERT INTO admin_reminder_rules(id,client_id,template_id,title,note,config,enabled,revision,created_at,updated_at,updated_by,change_token) SELECT ?1,?2,?3,?4,?5,?6,1,1,?7,?7,'standard',?8 WHERE EXISTS(SELECT 1 FROM admin_reminder_client_defaults WHERE client_id=?2 AND setup_token=?8) AND NOT EXISTS(SELECT 1 FROM admin_reminder_rules WHERE client_id=?2 AND template_id=?3)").bind(crypto.randomUUID(),client.id,template.id,template.title,template.note,JSON.stringify(config),at,token));
   }
   await db(env).batch(statements);
  }
 }
 async function latestSource(env,rule){
  const {trigger,startAt}=rule.config;let row;
  if(['first_plan','first_training_plan','first_meal_plan'].includes(trigger)){
   const kind=trigger==='first_training_plan'?'training':trigger==='first_meal_plan'?'nutrition':null;
   row=await db(env).prepare("SELECT id,published_at AS at,kind,title FROM planner_versions WHERE client_id=?1 AND (?2 IS NULL OR kind=?2) AND (?3=0 OR json_extract(plan,'$.mode')='meal-plan') ORDER BY published_at,id LIMIT 1").bind(rule.client_id,kind,trigger==='first_meal_plan'?1:0).first();
   if(row)return {key:'plan:'+row.id,at:row.at,label:'First '+row.kind+' plan · '+row.title,route:{view:'client',id:rule.client_id,tab:'plans',kind:row.kind}};
  }
  if(trigger==='plan_update'){
   row=await db(env).prepare('SELECT id,published_at AS at,kind,title FROM planner_versions WHERE client_id=?1 AND sequence>1 AND published_at>=?2 ORDER BY published_at DESC,id DESC LIMIT 1').bind(rule.client_id,startAt).first();
   if(row)return {key:'plan:'+row.id,at:row.at,label:row.kind+' adjustment · '+row.title,route:{view:'client',id:rule.client_id,tab:'plans',kind:row.kind}};
  }
  if(trigger==='first_workout'){
   row=await db(env).prepare("SELECT id,COALESCE(json_extract(snapshot,'$.completedAt'),updated_at) AS at,json_extract(snapshot,'$.name') AS title FROM training_items WHERE client_id=?1 AND kind='session' AND state='complete' AND deleted=0 ORDER BY at,id LIMIT 1").bind(rule.client_id).first();
   if(row)return {key:'workout:'+row.id,at:row.at,label:'First recorded workout'+(row.title?' · '+row.title:''),route:{view:'client',id:rule.client_id,tab:'records',record:'training'}};
  }
  if(trigger==='checkin_review'){
   row=await db(env).prepare('SELECT submission_id AS id,reviewed_at AS at,week_end FROM coaching_checkins WHERE client_id=?1 AND reviewed_at>=?2 ORDER BY reviewed_at DESC,submission_id DESC LIMIT 1').bind(rule.client_id,startAt).first();
   if(row)return {key:'review:'+row.id,at:row.at,label:'Weekly review · week ending '+row.week_end,route:{view:'checkins',id:row.id,tab:'reviewed'}};
  }
  return null;
 }
 async function materialise(env,rule,items,progress){
  if(!rule.enabled||rule.client_status==='left'||rule.deleted_at||items.some(item=>item.status==='pending'))return;
  const config=rule.config,limit=config.maxOccurrences;
  if(limit&&items.length+(progress?.completed_count||0)>=limit)return;
  const previous=[...items,...(progress?[{ordinal:progress.last_ordinal,due_at:progress.last_due_at,completed_at:progress.last_completed_at}]:[])].toSorted((a,b)=>b.ordinal-a.ordinal)[0],ordinal=(previous?.ordinal??-1)+1;let dueAt,source;
  if(config.trigger==='date'){
   if(previous&&!config.intervalDays)return;
   dueAt=config.startAt;
   if(previous){
    dueAt=reminderAfterDays(config.cadence==='completion'?previous.completed_at:previous.due_at,config.intervalDays,config.time);
    if(config.cadence==='scheduled'&&dueAt<=now()){
     // Keep a single actionable occurrence; missed weeks never become a backlog.
     const gap=Math.floor((Date.parse(reminderLocalParts(now()).date)-Date.parse(reminderLocalParts(dueAt).date))/86400000);
     dueAt=reminderAfterDays(dueAt,Math.max(0,Math.floor(gap/config.intervalDays))*config.intervalDays,config.time);
     if(dueAt<=now())dueAt=reminderAfterDays(dueAt,config.intervalDays,config.time);
    }
   }
   source={key:'date:'+ordinal,at:dueAt,label:'Scheduled personally for this client'};
  }else{
   source=await latestSource(env,rule);if(!source||progress&&source.at<=progress.last_source_at||source.at<config.startAt||source.at>now()||items.some(item=>item.source_key===source.key))return;
   dueAt=Math.max(source.at,reminderAfterDays(source.at,config.offsetDays,config.time));
  }
  const end=reminderEnd(config);if(end!==null&&dueAt>end)return;
  await db(env).prepare("INSERT INTO admin_reminder_items(id,client_id,rule_id,ordinal,source_key,source,title,note,due_at,created_at,updated_at,updated_by) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?10,'schedule' WHERE EXISTS(SELECT 1 FROM admin_reminder_rules r JOIN coaching_clients c ON c.id=r.client_id WHERE r.id=?3 AND r.enabled=1 AND r.revision=?11 AND c.status<>'left' AND c.deleted_at IS NULL) AND NOT EXISTS(SELECT 1 FROM admin_reminder_items WHERE rule_id=?3 AND status='pending') ON CONFLICT DO NOTHING").bind(crypto.randomUUID(),rule.client_id,rule.id,ordinal,source.key,JSON.stringify(source),rule.title,rule.note,dueAt,now(),rule.revision).run();
 }
 async function state(env){
  const available=await templates(env);await ensureClientDefaults(env,available);
  const rules=(await rows(env,'SELECT r.*,c.status AS client_status,c.deleted_at FROM admin_reminder_rules r JOIN coaching_clients c ON c.id=r.client_id WHERE c.deleted_at IS NULL ORDER BY r.created_at,r.id')).map(decode);
  const before=await rows(env,'SELECT * FROM admin_reminder_items ORDER BY due_at,id'),byRule=new Map();for(const item of before){if(!byRule.has(item.rule_id))byRule.set(item.rule_id,[]);byRule.get(item.rule_id).push(item);}
  const progress=new Map((await rows(env,'SELECT * FROM admin_reminder_progress')).map(row=>[row.rule_id,row]));
  for(const rule of rules)await materialise(env,rule,byRule.get(rule.id)||[],progress.get(rule.id));
  return {rules,items:(await rows(env,'SELECT * FROM admin_reminder_items ORDER BY due_at,id')).map(decodeItem),templates:available};
 }
 async function saveRule(env,input,owner){
  const id=identity(input),revision=revisionOf(input),value=content(input),config=configOf(input.config),clientId=clean(input.clientId||'',100);
  if(!clientId)fail('reminder_client_required');await store.client(env,clientId);
  const previous=await db(env).prepare('SELECT * FROM admin_reminder_rules WHERE id=?1').bind(id).first();
  if(previous&&(previous.client_id!==clientId||previous.revision!==revision)||!previous&&revision)fail('planner_conflict',409);
  const client=await db(env).prepare('SELECT status,deleted_at FROM coaching_clients WHERE id=?1').bind(clientId).first();if(!client||client.deleted_at)fail('client_not_found',404);if(client.status==='left'&&input.enabled!==false)fail('reminder_client_left',409);
  const change=crypto.randomUUID(),at=now(),templateId=input.templateId?clean(input.templateId,100):null;
  const statement=db(env).prepare('INSERT INTO admin_reminder_rules(id,client_id,template_id,title,note,config,enabled,revision,created_at,updated_at,updated_by,change_token) SELECT ?1,?2,?3,?4,?5,?6,?7,1,?8,?8,?9,?10 WHERE ?11=0 ON CONFLICT(id) DO UPDATE SET title=excluded.title,note=excluded.note,config=excluded.config,enabled=excluded.enabled,revision=admin_reminder_rules.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by,change_token=excluded.change_token WHERE admin_reminder_rules.revision=?11 AND admin_reminder_rules.client_id=?2 RETURNING *');
  // UPDATE existing rows explicitly: an INSERT ... SELECT WHERE false never reaches ON CONFLICT.
  const write=previous?db(env).prepare('UPDATE admin_reminder_rules SET title=?1,note=?2,config=?3,enabled=?4,revision=revision+1,updated_at=?5,updated_by=?6,change_token=?7 WHERE id=?8 AND client_id=?9 AND revision=?10 RETURNING *').bind(value.title,value.note,JSON.stringify(config),input.enabled===false?0:1,at,owner,change,id,clientId,revision):statement.bind(id,clientId,templateId,value.title,value.note,JSON.stringify(config),input.enabled===false?0:1,at,owner,change,revision);
  const scheduleChanged=previous&&JSON.stringify(JSON.parse(previous.config))!==JSON.stringify(config),gate='EXISTS(SELECT 1 FROM admin_reminder_rules WHERE id=?1 AND change_token=?2)';
  const pending=scheduleChanged?db(env).prepare("DELETE FROM admin_reminder_items WHERE rule_id=?1 AND status='pending' AND "+gate).bind(id,change):db(env).prepare("UPDATE admin_reminder_items SET title=?3,note=?4,revision=revision+1,updated_at=?5,updated_by=?6 WHERE rule_id=?1 AND status='pending' AND "+gate).bind(id,change,value.title,value.note,at,owner);
  const result=await db(env).batch([write,pending]);if(!result[0].results?.length)fail('planner_conflict',409);return decode(result[0].results[0]);
 }
 async function saveTemplate(env,input,owner){
  const id=identity(input),revision=revisionOf(input),value=content(input),config=configOf(input.config,true),archived=input.archived===true?now():null;
  const previous=await db(env).prepare('SELECT revision,standard FROM admin_reminder_templates WHERE id=?1').bind(id).first();if((previous?.revision||0)!==revision)fail('planner_conflict',409);
  const standard=typeof input.standard==='boolean'?input.standard:(previous?.standard??REMINDER_TEMPLATES.find(t=>t.id===id)?.standard??false);
  const row=previous?await db(env).prepare('UPDATE admin_reminder_templates SET title=?1,note=?2,config=?3,archived_at=?4,revision=revision+1,updated_at=?5,updated_by=?6,standard=?9 WHERE id=?7 AND revision=?8 RETURNING *').bind(value.title,value.note,JSON.stringify(config),archived,now(),owner,id,revision,standard?1:0).first():await db(env).prepare('INSERT INTO admin_reminder_templates(id,title,note,config,revision,archived_at,updated_at,updated_by,standard) VALUES(?1,?2,?3,?4,1,?5,?6,?7,?8) ON CONFLICT DO NOTHING RETURNING *').bind(id,value.title,value.note,JSON.stringify(config),archived,now(),owner,standard?1:0).first();
  if(!row)fail('planner_conflict',409);return {...row,standard:!!row.standard,config:JSON.parse(row.config)};
 }
 async function updateItem(env,input,owner){
  const id=identity(input),revision=revisionOf(input),row=await db(env).prepare('SELECT * FROM admin_reminder_items WHERE id=?1').bind(id).first();if(!row)fail('reminder_not_found',404);if(row.revision!==revision)fail('planner_conflict',409);
  const at=now();let result;
  if(input.action==='reopen'){
   if(row.status==='pending')fail('planner_conflict',409);
   const later=await db(env).prepare("SELECT id FROM admin_reminder_items WHERE rule_id=?1 AND ordinal>?2 AND (status<>'pending' OR revision<>1) LIMIT 1").bind(row.rule_id,row.ordinal).first();if(later)fail('reminder_undo_unavailable',409);
   const gate="EXISTS(SELECT 1 FROM admin_reminder_items WHERE id=?1 AND revision=?2 AND status<>'pending') AND NOT EXISTS(SELECT 1 FROM admin_reminder_items WHERE rule_id=?3 AND ordinal>?4 AND (status<>'pending' OR revision<>1))";
   const results=await db(env).batch([
    db(env).prepare('DELETE FROM admin_reminder_items WHERE rule_id=?3 AND ordinal>?4 AND '+gate).bind(id,revision,row.rule_id,row.ordinal),
    db(env).prepare("UPDATE admin_reminder_items SET status='pending',completed_at=NULL,snoozed_until=0,revision=revision+1,updated_at=?3,updated_by=?4 WHERE id=?1 AND revision=?2 AND NOT EXISTS(SELECT 1 FROM admin_reminder_items WHERE rule_id=?5 AND ordinal>?6) RETURNING *").bind(id,revision,at,owner,row.rule_id,row.ordinal)
   ]);result=results[1].results?.[0];
  }else if(input.action==='done'||input.action==='skip'){
   if(row.status!=='pending')fail('planner_conflict',409);
   result=await db(env).prepare("UPDATE admin_reminder_items SET status=?1,completed_at=?2,snoozed_until=0,revision=revision+1,updated_at=?2,updated_by=?3 WHERE id=?4 AND revision=?5 AND status='pending' RETURNING *").bind(input.action==='done'?'done':'skipped',at,owner,id,revision).first();
  }else if(input.action==='restore'){
   if(row.status!=='pending')fail('planner_conflict',409);
   result=await db(env).prepare("UPDATE admin_reminder_items SET snoozed_until=0,revision=revision+1,updated_at=?1,updated_by=?2 WHERE id=?3 AND revision=?4 AND status='pending' RETURNING *").bind(at,owner,id,revision).first();
  }else if(input.action==='snooze'||input.action==='reschedule'){
   const until=Number(input.at);if(!Number.isSafeInteger(until)||until<=now()||until>now()+3650*86400000||row.status!=='pending')fail('invalid_reminder_date');
   const field=input.action==='snooze'?'snoozed_until':'due_at';
   result=await db(env).prepare('UPDATE admin_reminder_items SET '+field+'=?1,'+(input.action==='reschedule'?'snoozed_until=0,':'')+'revision=revision+1,updated_at=?2,updated_by=?3 WHERE id=?4 AND revision=?5 AND status=\'pending\' RETURNING *').bind(until,at,owner,id,revision).first();
  }else fail('invalid_reminder_action');
  if(!result)fail('planner_conflict',409);return decodeItem(result);
 }
 async function cleanup(env){
  const cutoff=now()-90*86400000;
  const expired=await rows(env,"SELECT * FROM admin_reminder_items WHERE status<>'pending' AND completed_at<?1 ORDER BY rule_id,ordinal",cutoff),groups=new Map();
  for(const item of expired){const group=groups.get(item.rule_id)||[];group.push(item);groups.set(item.rule_id,group);}
  for(const [ruleId,items]of groups){
   const last=items.at(-1),sourceAt=Math.max(...items.map(item=>{try{return Number(JSON.parse(item.source).at)||0;}catch{return 0;}}));
   await db(env).batch([
    db(env).prepare(`INSERT INTO admin_reminder_progress(rule_id,completed_count,last_ordinal,last_due_at,last_completed_at,last_source_at) SELECT ?1,COUNT(*),?2,?3,?4,?5 FROM admin_reminder_items WHERE rule_id=?1 AND status<>'pending' AND completed_at<?6 AND ordinal<=?2 HAVING COUNT(*)>0 ON CONFLICT(rule_id) DO UPDATE SET completed_count=completed_count+excluded.completed_count,last_due_at=CASE WHEN excluded.last_ordinal>last_ordinal THEN excluded.last_due_at ELSE last_due_at END,last_completed_at=CASE WHEN excluded.last_ordinal>last_ordinal THEN excluded.last_completed_at ELSE last_completed_at END,last_ordinal=MAX(last_ordinal,excluded.last_ordinal),last_source_at=MAX(last_source_at,excluded.last_source_at)`).bind(ruleId,last.ordinal,last.due_at,last.completed_at,sourceAt,cutoff),
    db(env).prepare("DELETE FROM admin_reminder_items WHERE rule_id=?1 AND status<>'pending' AND completed_at<?2 AND ordinal<=?3").bind(ruleId,cutoff,last.ordinal)
   ]);
  }
  await db(env).batch([db(env).prepare("DELETE FROM admin_task_snoozes WHERE task_id IN (SELECT 'followup:'||id FROM admin_followups WHERE completed_at<?1)").bind(cutoff),db(env).prepare('DELETE FROM admin_followups WHERE completed_at<?1').bind(cutoff)]);
 }
 async function admin(env,action,input,owner){
  if(action==='reminders')return json(await state(env));
  if(action==='reminder-rule-save')return json(await saveRule(env,input,owner));
  if(action==='reminder-template-save')return json(await saveTemplate(env,input,owner));
  if(action==='reminder-item')return json(await updateItem(env,input,owner));
  return null;
 }
 return {state,admin,cleanup};
}
