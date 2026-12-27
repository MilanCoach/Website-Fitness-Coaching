import {clean,fail,hash,json,random} from './onboarding-core.js';

const ENDED=['canceled','cancelled','ended','incomplete_expired'];
const identifier=value=>{if(!/^[a-z][a-z0-9_]*$/.test(value))throw new Error('Invalid database identifier');return '"'+value+'"';};
const all=async(db,sql,...params)=>(await db.prepare(sql).bind(...params).all()).results||[];

export function createClientDeletion({now=()=>Date.now()}={}){
 async function inspect(env,id){
  const db=env.ONBOARDING_DB,client=await db.prepare('SELECT * FROM coaching_clients WHERE id=?1 AND deleted_at IS NULL').bind(id).first();if(!client)fail('client_not_found',404);
  const accounts=await all(db,'SELECT * FROM billing_accounts WHERE client_id=?1',id),blockers=[];
  if(accounts.some(a=>(a.subscription_id||a.schedule_id)&&!ENDED.includes(a.status)))blockers.push('End the client’s recurring billing in Payments before removing their profile.');
  if(accounts.some(a=>a.lease_until>now()))blockers.push('A billing operation is running. Wait for it to finish.');
  const outstanding=await db.prepare("SELECT id FROM billing_snapshots WHERE client_id=?1 AND ((kind='invoice' AND status IN ('open','uncollectible') AND COALESCE(json_extract(data,'$.amount_remaining'),amount,0)>0) OR (kind='payment_intent' AND status IN ('processing','requires_action'))) LIMIT 1").bind(id).first();
  if(outstanding)blockers.push('Resolve the outstanding or processing payment before removal.');
  const busy=await db.prepare("SELECT id FROM onboarding_invites WHERE client_id=?1 AND lease_until>?2 LIMIT 1").bind(id,now()).first();if(busy)blockers.push('A document submission is running. Wait for it to finish.');
  const submissions=await all(db,"SELECT id,kind,manifest_key FROM onboarding_submissions WHERE client_id=?1 AND kind NOT IN ('contract','guardian')",id);
  const versions=await all(db,'SELECT id,manifest_key FROM planner_versions WHERE client_id=?1',id);
  const files=[...await all(db,'SELECT object_key FROM nutrition_attachments WHERE client_id=?1',id),...await all(db,'SELECT object_key FROM admin_agreement_evidence WHERE client_id=?1',id)];
  const uploads=await all(db,'SELECT object_key FROM onboarding_uploads WHERE invite_id IN (SELECT id FROM onboarding_invites WHERE client_id=?1)',id);
  const fingerprint=await hash(JSON.stringify({client,accounts,submissions,versions,files,uploads,outstanding:outstanding?.id||null}));
  return {client,accounts,submissions,versions,files,uploads,blockers,fingerprint};
 }
 async function fileKeys(env,state){
  const keys=new Set([...state.files,...state.uploads].map(row=>row.object_key));
  for(const row of [...state.submissions,...state.versions]){
   keys.add(row.manifest_key);
   if(state.submissions.includes(row)){keys.add('submissions/'+row.id+'/record.json');keys.add('submissions/'+row.id+'/result.json');}
   const object=await env.ONBOARDING_FILES.get(row.manifest_key);
   if(object){const manifest=await object.json();for(const file of manifest.files||[])if(file.key)keys.add(file.key);}
  }
  return [...keys].filter(key=>typeof key==='string'&&key.length>0);
 }
 async function purgeStatements(env,clientId,requestId,stamp,retention=false){
  const db=env.ONBOARDING_DB,selected=new Map(),foreignKeys=new Map();
  const tables=await all(db,"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*'");
  // Use D1's documented PRAGMA statements rather than table-valued PRAGMA
  // functions. Batch schema reads so this stays within the invocation limit.
  const metadata=await db.batch(tables.flatMap(({name})=>[
   db.prepare('PRAGMA table_info('+identifier(name)+')'),
   db.prepare('PRAGMA foreign_key_list('+identifier(name)+')')
  ]));
  for(const [index,{name}]of tables.entries()){
   const columns=metadata[index*2].results||[],relations=metadata[index*2+1].results||[];
   foreignKeys.set(name,relations.map(row=>({table:row.table,from:row.from,to:row.to})));
   if(/^(planner_|training_|nutrition_|pwa_|admin_)/.test(name)&&columns.some(c=>c.name==='client_id'))selected.set(name,'client_id=?1');
  }
  selected.set('coaching_cancellation_followups','client_id=?1');
  selected.set('onboarding_submissions',"client_id=?1 AND kind NOT IN ('contract','guardian')");
  selected.set('onboarding_uploads','invite_id IN (SELECT id FROM onboarding_invites WHERE client_id=?1)');
  selected.set('onboarding_downloads','submission_id IN (SELECT id FROM onboarding_submissions WHERE client_id=?1)');
  selected.set('coaching_whatsapp_verifications','client_id=?1');
  selected.set('coaching_dispatches','client_id=?1');
  selected.set('billing_access_links','client_id=?1');
  selected.set('coaching_applicants','client_id=?1');
  selected.set('coaching_checkins','client_id=?1');
  selected.set('admin_notes','subject_id=?1');
  // Include dependent records before their parent.
  let added=true;while(added){added=false;for(const {name}of tables){if(selected.has(name)||name.startsWith('referral_')||name.startsWith('billing_'))continue;const fk=(foreignKeys.get(name)||[]).find(k=>selected.has(k.table));if(fk){selected.set(name,identifier(fk.from)+' IN (SELECT '+identifier(fk.to)+' FROM '+identifier(fk.table)+' WHERE '+selected.get(fk.table)+')');added=true;}}}
  const ordered=[],seen=new Set();function visit(name){if(seen.has(name))return;seen.add(name);for(const [child,keys]of foreignKeys)if(selected.has(child)&&keys.some(fk=>fk.table===name))visit(child);ordered.push(name);}for(const name of selected.keys())visit(name);
  const gate=retention?'EXISTS(SELECT 1 FROM coaching_retention WHERE client_id=?2 AND health_completed_at=?3)':'EXISTS(SELECT 1 FROM client_deletion_requests WHERE id=?2 AND completed_at=?3)';
  return ordered.map(name=>db.prepare('DELETE FROM '+identifier(name)+' WHERE ('+selected.get(name)+') AND '+gate).bind(clientId,requestId,stamp));
 }
 async function eraseFiles(env,request){
  const keys=JSON.parse(request.file_keys);for(let i=0;i<keys.length;i+=1000)await env.ONBOARDING_FILES.delete(keys.slice(i,i+1000));
  await env.ONBOARDING_DB.prepare('UPDATE client_deletion_requests SET files_deleted_at=?1 WHERE id=?2 AND completed_at IS NOT NULL').bind(now(),request.id).run();
 }
 async function preview(env,input,owner){
  const state=await inspect(env,clean(input.clientId,100)),id=random();
  await env.ONBOARDING_DB.prepare('INSERT INTO client_deletion_requests(id,client_id,owner,fingerprint,created_at,expires_at,email_hash) VALUES(?1,?2,?3,?4,?5,?6,?7)').bind(id,state.client.id,owner,state.fingerprint,now(),now()+5*60000,await hash(state.client.email.trim().toLowerCase())).run();
  return json({id,name:state.client.name,email:state.client.email,blockers:state.blockers,expiresAt:now()+5*60000,removes:['Client profile from the dashboard','Sign-in access, invitations and download links','Online plans, logs, questionnaires, photos and attachments'],retains:['Signed contracts and guardian approvals','Billing records and referral audit history','Existing Mac archive and time-limited backups']});
 }
 async function confirm(env,input,owner){
  if(input.safetySwitch!==true)fail('deletion_safety_switch_required');
  const db=env.ONBOARDING_DB,request=await db.prepare('SELECT * FROM client_deletion_requests WHERE id=?1 AND owner=?2').bind(clean(input.id,100),owner).first();if(!request)fail('deletion_preview_required',409);
  if(await hash(clean(input.email||'',254).toLowerCase())!==request.email_hash)fail('deletion_email_mismatch');
  if(request.completed_at){let pending=false;try{if(!request.files_deleted_at)await eraseFiles(env,request);}catch{pending=true;}return json({ok:true,filesPending:pending});}
  if(request.expires_at<=now())fail('deletion_preview_expired',409);
  const state=await inspect(env,request.client_id);if(state.blockers.length)fail('deletion_billing_or_submission_active',409);
  if(state.fingerprint!==request.fingerprint)fail('deletion_preview_changed',409);
  const keys=await fileKeys(env,state),stamp=now(),gate='EXISTS(SELECT 1 FROM client_deletion_requests WHERE id=?2 AND completed_at=?3)',clientId=state.client.id;
  const statements=[db.prepare(`UPDATE client_deletion_requests SET completed_at=?1,file_keys=?2 WHERE id=?3 AND owner=?4 AND completed_at IS NULL AND expires_at>?1 AND EXISTS(SELECT 1 FROM coaching_clients WHERE id=?5 AND updated_at=?6 AND deleted_at IS NULL) AND NOT EXISTS(SELECT 1 FROM billing_accounts WHERE client_id=?5 AND (lease_until>?1 OR ((subscription_id IS NOT NULL OR schedule_id IS NOT NULL) AND status NOT IN ('canceled','cancelled','ended','incomplete_expired')))) AND NOT EXISTS(SELECT 1 FROM onboarding_invites WHERE client_id=?5 AND lease_until>?1) RETURNING id`).bind(stamp,JSON.stringify(keys),request.id,owner,clientId,state.client.updated_at),
   db.prepare("UPDATE coaching_clients SET deleted_at=?3,status='left',lifecycle_override='left',checkin_schedule_enabled=0,name='Deleted client',email='deleted-'||id||'@removed.invalid',whatsapp_phone=NULL,whatsapp_verified_at=NULL,whatsapp_verified_phone=NULL,updated_at=?3 WHERE id=?1 AND "+gate).bind(clientId,request.id,stamp),
   db.prepare('UPDATE coaching_clients SET portal_access_until=0,departure_notice_at=?3 WHERE id=?1 AND '+gate).bind(clientId,request.id,stamp),
   db.prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL,share_key=NULL WHERE client_id=?1 AND "+gate).bind(clientId,request.id,stamp),
   db.prepare('UPDATE onboarding_submissions SET receipt_expires_at=0,payment_access_expires_at=0 WHERE client_id=?1 AND '+gate).bind(clientId,request.id,stamp),
   db.prepare("DELETE FROM onboarding_mail WHERE (json_extract(payload,'$.to')=?1 OR json_extract(payload,'$.variables.clientId')=?4) AND "+gate).bind(state.client.email,request.id,stamp,clientId),
   ...await purgeStatements(env,clientId,request.id,stamp)];
  const results=await db.batch(statements);if(!results[0].results?.length)fail('deletion_preview_changed',409);
  let pending=false;try{await eraseFiles(env,{...request,file_keys:JSON.stringify(keys)});}catch{pending=true;}
  return json({ok:true,filesPending:pending});
 }
 async function cleanup(env){for(const request of await all(env.ONBOARDING_DB,'SELECT * FROM client_deletion_requests WHERE completed_at IS NOT NULL AND files_deleted_at IS NULL LIMIT 20'))try{await eraseFiles(env,request);}catch{}await env.ONBOARDING_DB.prepare('DELETE FROM client_deletion_requests WHERE completed_at IS NULL AND expires_at<=?1').bind(now()).run();}
 return {preview,confirm,cleanup,retentionInventory:inspect,retentionKeys:fileKeys,retentionStatements:(env,id,job,stamp)=>purgeStatements(env,id,job,stamp,true)};
}
