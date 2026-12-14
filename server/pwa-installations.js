import {validateShoppingState} from '../assets/planner/nutrition/shopping-model.js';
import {createTraining} from './training-store.js';
import {protectNotes} from '../assets/planner/content.js';
import {decodeCredentialPublicKey} from '@simplewebauthn/server/helpers';
import {fail,clean,hash} from './onboarding-core.js';
import {normalisePlan,normaliseMeal,validFood,planChanges,uid} from '../assets/planner/model.js';
import {b64,bytes,signAuthorization,signingKey,verify,random,MAX_OFFLINE_MS,verifyAssertion} from '../assets/pwa/crypto.js';

export function credentialJWK(value){
 const key=decodeCredentialPublicKey(Uint8Array.from(atob(value),c=>c.charCodeAt(0)));
 if(key.get(1)===2&&key.get(3)===-7&&key.get(-1)===1)return {kty:'EC',crv:'P-256',x:b64(key.get(-2)),y:b64(key.get(-3)),ext:true};
 if(key.get(1)===3&&key.get(3)===-257)return {kty:'RSA',n:b64(key.get(-1)),e:b64(key.get(-2)),ext:true};
 fail('offline_passkey_unsupported',409);
}
const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{20,100}$/.test(value);
export function createInstallations({now=()=>Date.now(),mail,store,diary,training}={}){
 training??=createTraining({now,store});
 const db=env=>env.ONBOARDING_DB;
 function configuration(env){try{const privateKey=JSON.parse(env.PWA_OFFLINE_PRIVATE_JWK),publicKey=JSON.parse(env.PWA_OFFLINE_PUBLIC_JWK);if(privateKey.kty!=='EC'||privateKey.crv!=='P-256'||!privateKey.d||publicKey.d||publicKey.x!==privateKey.x||publicKey.y!==privateKey.y)throw new Error();return {privateKey,publicKey};}catch{fail('offline_setup_required',503);}}
 async function registered(env,client,installationId){
  if(!id(installationId))fail('installation_not_found',404);
  const row=await db(env).prepare('SELECT d.*,k.public_key AS credential_key,k.rp_id FROM pwa_installations d JOIN planner_passkeys k ON k.id=d.credential_id WHERE d.id=?1 AND d.client_id=?2 AND k.revoked_at IS NULL').bind(installationId,client.client_id).first();
  if(!row)fail('installation_recovery_required',403);if(row.revoked_at)fail('installation_revoked',403);if(client.status==='left')fail('client_downloads_only',403);return row;
 }
 async function proof(env,client,input,origin){
  const row=await registered(env,client,input.installationId),{signature,...message}=input;
  if(!Number.isSafeInteger(input.stamp)||Math.abs(now()-input.stamp)>300000||!id(input.nonce)||!await verify(JSON.stringify(message),signature,await signingKey(JSON.parse(row.public_key),'verify')))fail('installation_proof_invalid',403);
  if(origin!==(env.CLIENT_PORTAL_ORIGIN||origin))fail('portal_origin_mismatch',403);return row;
 }
 async function authorization(env,client,row,origin){
  const {privateKey,publicKey}=configuration(env),expiresAt=now()+MAX_OFFLINE_MS;
  const claims={v:1,installationId:row.id,clientId:client.client_id,credentialId:row.credential_id,origin,rpId:new URL(origin).hostname,iat:now(),exp:expiresAt,credentialKey:credentialJWK(row.credential_key)};
  const token=await signAuthorization(claims,privateKey);
  await db(env).prepare('UPDATE pwa_installations SET last_online_at=?1,authorization_expires_at=?2 WHERE id=?3 AND revoked_at IS NULL').bind(now(),expiresAt,row.id).run();
  return {token,publicKey,serverNow:now(),expiresAt};
 }
 async function list(env,clientId){return {devices:(await db(env).prepare('SELECT id,label,created_at,last_online_at,authorization_expires_at,offline_tested_at,revoked_at FROM pwa_installations WHERE client_id=?1 ORDER BY created_at DESC LIMIT 100').bind(clientId).all()).results||[]};}
 async function revoke(env,clientId,installationId,actor){const result=await db(env).prepare('UPDATE pwa_installations SET revoked_at=?1,revoked_by=?2 WHERE id=?3 AND client_id=?4 AND revoked_at IS NULL RETURNING id').bind(now(),actor,installationId,clientId).first();if(!result)fail('installation_not_found',404);return {ok:true};}
 async function client(env,identity,action,input,origin){
  if(action==='devices')return list(env,identity.client_id);
  if(action==='device-revoke'){if(identity.sessionCreatedAt<now()-300000)fail('sign_in_again_for_devices',401);return revoke(env,identity.client_id,input.id,'client:'+identity.client_id);}
  if(action==='device-register'){
   if(identity.status==='left')fail('client_downloads_only',403);if(origin!==(env.CLIENT_PORTAL_ORIGIN||origin))fail('portal_origin_mismatch',403);
   if(identity.sessionCreatedAt<now()-300000||!identity.credentialId)fail('sign_in_again_for_devices',401);
   configuration(env);
   if(!id(input.id)||!input.publicKey||input.publicKey.d||input.publicKey.kty!=='EC'||input.publicKey.crv!=='P-256')fail('installation_invalid',400);
   await signingKey(input.publicKey,'verify');
   const credential=await db(env).prepare('SELECT public_key,rp_id FROM planner_passkeys WHERE id=?1 AND client_id=?2 AND revoked_at IS NULL').bind(identity.credentialId,identity.client_id).first();if(!credential||credential.rp_id&&credential.rp_id!==new URL(origin).hostname)fail('offline_passkey_unsupported',409);
   const existing=await db(env).prepare('SELECT * FROM pwa_installations WHERE id=?1').bind(input.id).first();if(existing){if(existing.client_id!==identity.client_id||existing.credential_id!==identity.credentialId||existing.public_key!==JSON.stringify(input.publicKey))fail('installation_recovery_required',403);if(existing.revoked_at)fail('installation_revoked',403);return {...await authorization(env,identity,{...existing,credential_key:credential.public_key},origin),testChallenge:existing.test_challenge,credentialId:identity.credentialId};}
   const challenge=random(),label=clean(input.label||'MG Coaching installation',100);
   const job={id:'device-'+input.id,kind:'deviceRegistered',to:identity.email,variables:{deviceLabel:label,registeredAt:new Date(now()).toISOString(),actionUrl:origin+'/#settings'}};
   await db(env).batch([db(env).prepare('INSERT INTO pwa_installations(id,client_id,credential_id,public_key,label,created_at,last_online_at,authorization_expires_at,test_challenge) VALUES (?1,?2,?3,?4,?5,?6,?6,?7,?8)').bind(input.id,identity.client_id,identity.credentialId,JSON.stringify(input.publicKey),label,now(),now()+MAX_OFFLINE_MS,challenge),...(mail?.statements?mail.statements(env,[job]):[])]);
   await db(env).prepare('UPDATE planner_sessions SET installation_id=?1 WHERE token_hash=?2 AND client_id=?3').bind(input.id,identity.sessionTokenHash,identity.client_id).run();
   if(mail&&!mail.statements)await mail.enqueue(env,job.id,job.kind,job.to,job.variables);
   return {...await authorization(env,identity,{id:input.id,credential_id:identity.credentialId,credential_key:credential.public_key},origin),testChallenge:challenge,credentialId:identity.credentialId};
  }
  if(action==='device-renew'){const row=await proof(env,identity,input,origin);return authorization(env,identity,row,origin);}
  if(action==='device-confirm'){
   const row=await proof(env,identity,input,origin);
   try{await verifyAssertion(input.assertion,{challenge:row.test_challenge,rpId:new URL(origin).hostname,origin,credentialId:row.credential_id,publicKey:credentialJWK(row.credential_key)});}catch{fail('offline_test_failed',400);}
   await db(env).prepare('UPDATE pwa_installations SET offline_tested_at=COALESCE(offline_tested_at,?1),last_online_at=?1 WHERE id=?2 AND revoked_at IS NULL').bind(now(),row.id).run();return {ok:true};
  }
  if(action==='device-sync'){const row=await proof(env,identity,input,origin);if(!row.offline_tested_at)fail('offline_test_required',409);return synchronize(env,identity,row,input);}
  return null;
 }
 async function admin(env,action,input,actor){
  if(action==='devices')return list(env,input.clientId);
  if(action==='device-revoke')return revoke(env,input.clientId,input.id,actor);
  if(action==='device-restore'){
   if(input.identityVerified!==true)fail('verify_client_identity_first');
   const result=await db(env).prepare('UPDATE pwa_installations SET revoked_at=NULL,revoked_by=NULL,authorization_expires_at=0 WHERE id=?1 AND client_id=?2 AND revoked_at IS NOT NULL AND EXISTS(SELECT 1 FROM planner_passkeys k WHERE k.id=pwa_installations.credential_id AND k.revoked_at IS NULL) RETURNING id').bind(input.id,input.clientId).first();if(!result)fail('installation_recovery_required',409);return {ok:true};
  }
  return null;
 }
 async function synchronize(env,identity,installation,input){
  const {operationId,action,payload}=input;if(!id(operationId)||!payload||typeof payload!=='object')fail('sync_invalid',400);
  const clientId=identity.client_id,encoded=JSON.stringify(payload),payloadHash=await hash(action+':'+encoded),previous=await db(env).prepare('SELECT * FROM pwa_sync_operations WHERE client_id=?1 AND operation_id=?2').bind(clientId,operationId).first();
  if(previous){if(previous.payload_hash!==payloadHash||previous.installation_id!==installation.id)fail('sync_operation_reused',409);if(previous.status==='done')return JSON.parse(previous.response);fail('planner_conflict',409);}
  const stamp=now(),actor='client:'+clientId,gate="EXISTS(SELECT 1 FROM pwa_sync_operations op JOIN pwa_installations d ON d.id=op.installation_id JOIN planner_passkeys k ON k.id=d.credential_id JOIN planner_profiles p ON p.client_id=d.client_id JOIN coaching_clients c ON c.id=d.client_id WHERE op.client_id=?1 AND op.operation_id=?2 AND op.status='running' AND d.revoked_at IS NULL AND k.revoked_at IS NULL AND p.enabled=1 AND c.status<>'left')";
  const statements=[db(env).prepare("INSERT INTO pwa_sync_operations(client_id,operation_id,installation_id,action,payload_hash,status,created_at) VALUES (?1,?2,?3,?4,?5,'running',?6) ON CONFLICT DO NOTHING").bind(clientId,operationId,installation.id,action,payloadHash,stamp)];
  let response,done;
  if(action==='training-save'){
   const prepared=await training.prepare(env,clientId,payload,actor);response=prepared.response;
   const trainingGate="EXISTS(SELECT 1 FROM pwa_sync_operations op JOIN pwa_installations d ON d.id=op.installation_id JOIN planner_passkeys k ON k.id=d.credential_id JOIN planner_profiles p ON p.client_id=d.client_id JOIN coaching_clients c ON c.id=d.client_id WHERE op.client_id=?1 AND op.operation_id=?11 AND op.status='running' AND d.revoked_at IS NULL AND k.revoked_at IS NULL AND p.enabled=1 AND c.status<>'left')";
   statements.push(training.statement(env,clientId,prepared,operationId,trainingGate,[operationId]));
   done='EXISTS(SELECT 1 FROM training_items WHERE client_id=?1 AND operation_id=?2)';
  }else if(action==='personal-save'){
   const {templateId,expected,source,base,snapshot}=await diary.preparePersonal(env,clientId,payload),plan=snapshot.plan;
   response={id:templateId,revision:expected+1,updatedAt:stamp,...snapshot};
   statements.push(db(env).prepare("INSERT INTO planner_templates(id,client_id,scope,kind,title,snapshot,revision,created_at,updated_at,author,offline_operation) SELECT ?3,?1,'client','personal-plan',?4,?5,1,?6,?6,?7,?2 WHERE "+gate+" ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot,title=excluded.title,revision=planner_templates.revision+1,updated_at=excluded.updated_at,offline_operation=excluded.offline_operation WHERE planner_templates.revision=?8 AND "+gate).bind(clientId,operationId,templateId,plan.title,JSON.stringify(snapshot),stamp,actor,expected));
   done="EXISTS(SELECT 1 FROM planner_templates WHERE client_id=?1 AND offline_operation=?2)";
  }else if(action==='profile'){
   const {previous,preferences,guides,enabled}=await store.prepareProfile(env,clientId,payload);
   response={...previous,preferences,guides,enabled,revision:previous.revision+1};
   statements.push(db(env).prepare("INSERT INTO planner_profiles(client_id,enabled,preferences,guides,revision,updated_at,updated_by) SELECT ?1,?3,?4,?5,1,?6,?7 WHERE "+gate+" ON CONFLICT(client_id) DO UPDATE SET preferences=excluded.preferences,revision=planner_profiles.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE planner_profiles.revision=?8 AND "+gate).bind(clientId,operationId,enabled?1:0,JSON.stringify(preferences),JSON.stringify(guides),stamp,actor,previous.revision));done="EXISTS(SELECT 1 FROM planner_profiles WHERE client_id=?1 AND revision=json_extract(?3,'$.revision'))";
  }else if(action==='personal-delete'){
   const current=await db(env).prepare("SELECT revision FROM planner_templates WHERE client_id=?1 AND id=?2 AND scope='client' AND kind='personal-plan'").bind(clientId,payload.id).first();if(!current)fail('plan_not_found',404);if(payload.revision!==current.revision)fail('planner_conflict',409);
   response={ok:true,id:payload.id};statements.push(db(env).prepare("DELETE FROM planner_templates WHERE client_id=?1 AND id=?3 AND scope='client' AND kind='personal-plan' AND revision=?4 AND "+gate).bind(clientId,operationId,payload.id,payload.revision));done="NOT EXISTS(SELECT 1 FROM planner_templates WHERE client_id=?1 AND id=json_extract(?3,'$.id'))";
  }else if(action==='day-save'){
   const prepared=await diary.prepareDay(env,clientId,payload),current=prepared?.previous||await diary.getDay(env,clientId,payload.day?.date);if(payload.day.revision!==current.revision)fail('planner_conflict',409);if(!Array.isArray(payload.day.meals)||payload.day.meals.length>50)fail('sync_invalid',400);
   response=prepared?{...prepared.day,updatedAt:stamp}:{...current,meals:payload.day.meals.map(m=>({...normaliseMeal(m),logged:true,changeKind:'client'})),complete:false,revision:current.revision+1,updatedAt:stamp};
   const notePlans=[current,response.prescribed?.plan,(await store.version(env,current.planId,clientId)).plan,...(await diary.personalPlans(env,clientId)).map(row=>row.plan)];protectNotes(response,notePlans,'client');
   statements.push(db(env).prepare('INSERT INTO planner_diaries(client_id,date,snapshot,revision,updated_at,updated_by,offline_operation) SELECT ?1,?3,?4,1,?5,?6,?2 WHERE '+gate+' ON CONFLICT(client_id,date) DO UPDATE SET snapshot=excluded.snapshot,revision=planner_diaries.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by,offline_operation=excluded.offline_operation WHERE planner_diaries.revision=?7 AND '+gate).bind(clientId,operationId,current.date,JSON.stringify(response),stamp,actor,current.revision));
   statements.push(db(env).prepare('INSERT INTO planner_diary_history(id,client_id,date,revision,snapshot,actor,created_at) SELECT ?2,?1,?3,?4,?5,?6,?7 WHERE EXISTS(SELECT 1 FROM planner_diaries WHERE client_id=?1 AND offline_operation=?2) ON CONFLICT DO NOTHING').bind(clientId,operationId,current.date,response.revision,JSON.stringify(response),actor,stamp));
   done='EXISTS(SELECT 1 FROM planner_diaries WHERE client_id=?1 AND offline_operation=?2)';
  }else if(action==='nutrition-shopping-save'){
   const current=await db(env).prepare('SELECT revision FROM nutrition_shopping_lists WHERE client_id=?1').bind(clientId).first(),expected=payload.revision;
   if(!Number.isSafeInteger(expected)||expected!==(current?.revision||0))fail('planner_conflict',409);
   let list;try{list=validateShoppingState(payload.list);}catch{fail('sync_invalid',400);}
   response={list,revision:expected+1};statements.push(db(env).prepare('INSERT INTO nutrition_shopping_lists(client_id,snapshot,revision,updated_at,offline_operation) SELECT ?1,?3,1,?4,?2 WHERE '+gate+' ON CONFLICT(client_id) DO UPDATE SET snapshot=excluded.snapshot,revision=nutrition_shopping_lists.revision+1,updated_at=excluded.updated_at,offline_operation=excluded.offline_operation WHERE nutrition_shopping_lists.revision=?5 AND '+gate).bind(clientId,operationId,JSON.stringify(list),stamp,expected));done='EXISTS(SELECT 1 FROM nutrition_shopping_lists WHERE client_id=?1 AND offline_operation=?2)';
  }else if(action==='save-template'){
   if(!['meal','food'].includes(payload.kind))fail('sync_action_online_only',409);
   const snapshot=payload.kind==='food'?validFood(payload.snapshot):normaliseMeal(payload.snapshot),templateId=payload.id;if(!id(templateId))fail('sync_invalid',400);
   const current=await db(env).prepare('SELECT client_id,scope,revision FROM planner_templates WHERE id=?1').bind(templateId).first(),expected=payload.revision||0;if(current&&(current.client_id!==clientId||current.scope!=='client'))fail('template_not_found',404);if(expected!==(current?.revision||0))fail('planner_conflict',409);
   response={id:templateId,revision:expected+1};statements.push(db(env).prepare("INSERT INTO planner_templates(id,client_id,scope,kind,title,snapshot,revision,created_at,updated_at,author,offline_operation) SELECT ?3,?1,'client',?9,?4,?5,1,?6,?6,?7,?2 WHERE "+gate+' ON CONFLICT(id) DO UPDATE SET title=excluded.title,snapshot=excluded.snapshot,revision=planner_templates.revision+1,updated_at=excluded.updated_at,offline_operation=excluded.offline_operation WHERE planner_templates.revision=?8 AND '+gate).bind(clientId,operationId,templateId,snapshot.name,JSON.stringify(snapshot),stamp,actor,expected,payload.kind));done='EXISTS(SELECT 1 FROM planner_templates WHERE client_id=?1 AND offline_operation=?2)';
  }else if(action==='review'){
   const {base,plan}=await diary.prepareReview(env,clientId,payload);response={id:operationId,status:'pending',baseVersionId:base.id,plan,note:clean(payload.note||'',8000)};
   statements.push(db(env).prepare("UPDATE planner_reviews SET status='superseded',resolved_at=?3,resolved_by=?4 WHERE client_id=?1 AND status='pending' AND "+gate).bind(clientId,operationId,stamp,actor));
   statements.push(db(env).prepare('INSERT INTO planner_reviews(id,client_id,base_version_id,snapshot,note,submitted_at,submitted_by) SELECT ?2,?1,?3,?4,?5,?6,?7 WHERE '+gate+' ON CONFLICT DO NOTHING').bind(clientId,operationId,base.id,JSON.stringify(plan),clean(payload.note||'',8000),stamp,actor));done='EXISTS(SELECT 1 FROM planner_reviews WHERE client_id=?1 AND id=?2)';
  }else fail('sync_action_online_only',409);
  statements.push(db(env).prepare("UPDATE pwa_sync_operations SET status='done',response=?3 WHERE client_id=?1 AND operation_id=?2 AND status='running' AND "+done).bind(clientId,operationId,JSON.stringify(response)));
  try{await db(env).batch(statements);}catch(error){if(/training_historical_workout/.test(error.message))fail('training_retrospective_exists',409);throw error;}
  const receipt=await db(env).prepare('SELECT status,response FROM pwa_sync_operations WHERE client_id=?1 AND operation_id=?2').bind(clientId,operationId).first();if(receipt?.status!=='done'){await registered(env,identity,installation.id);fail('planner_conflict',409);}return JSON.parse(receipt.response);
 }
 return {client,admin,list,proof};
}
