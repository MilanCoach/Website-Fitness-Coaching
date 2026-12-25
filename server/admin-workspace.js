import {parsePhoneNumberFromString} from 'libphonenumber-js/max';
import {clean,fail,hash,validEmail,json} from './onboarding-core.js';
import {plannerEvent} from './planner-store.js';
import {workspaceDefaults,saveWorkspaceDefaults} from './workspace-defaults.js';
import {createArchiveJobs} from './archive-jobs.js';
import {createAdminReminders} from './admin-reminders.js';

export function createAdminWorkspace({now=()=>Date.now(),store,mail}) {
 const db=env=>env.ONBOARDING_DB,archives=createArchiveJobs({now}),reminders=createAdminReminders({now,store});
 const event=(env,id,kind,owner,detail={})=>plannerEvent(env,{clientId:id,kind,actor:owner,at:now(),detail});
 async function contact(env,input,owner){
  const c=await store.client(env,input.clientId);
  if(input.identityVerified!==true)fail('verify_client_identity_first');
  if(input.revision!==c.contact_revision)fail('planner_conflict',409);
  let value,challenge;
  if(input.challengeId){
   challenge=await db(env).prepare('SELECT * FROM admin_contact_challenges WHERE id=?1 AND client_id=?2 AND used_at IS NULL AND expires_at>?3 AND attempts<5').bind(input.challengeId,c.id,now()).first();
   if(!challenge||challenge.contact_revision!==c.contact_revision||challenge.created_by!==owner)fail('contact_verification_expired',409);
   const attempt=await db(env).prepare('UPDATE admin_contact_challenges SET attempts=attempts+1 WHERE id=?1 AND attempts<5 AND used_at IS NULL AND expires_at>?2 RETURNING id').bind(challenge.id,now()).first();if(!attempt)fail('contact_verification_expired',409);
   if(await hash(challenge.id+':'+String(input.code||''))!==challenge.code_hash)fail('contact_code_invalid');
   value=JSON.parse(challenge.snapshot);
  }else{
   value={name:clean(input.name||'',200),email:clean(input.email||'',254).toLowerCase(),phone:''};
   if(!value.name||!validEmail(value.email))fail('invalid_contact_details');
   if(input.phone){const phone=parsePhoneNumberFromString(clean(input.phone,50),{extract:false});if(!phone?.isValid())fail('invalid_phone');value.phone=phone.number;}
   if(value.email!==c.email){
    const recent=await db(env).prepare('SELECT id FROM admin_contact_challenges WHERE client_id=?1 AND created_at>?2').bind(c.id,now()-60000).first();if(recent)fail('verification_rate_limited',429);
    const id=crypto.randomUUID(),code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
    await db(env).prepare('INSERT INTO admin_contact_challenges(id,client_id,snapshot,code_hash,contact_revision,expires_at,created_at,created_by) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)').bind(id,c.id,JSON.stringify(value),await hash(id+':'+code),c.contact_revision,now()+10*60000,now(),owner).run();
    await mail.enqueue(env,'contact-verification-'+id,'contactVerification',value.email,{code});
    return {verificationRequired:true,challengeId:id,revision:c.contact_revision,email:value.email};
   }
  }
  const duplicate=await db(env).prepare('SELECT id FROM coaching_clients WHERE lower(email)=?1 AND id<>?2').bind(value.email,c.id).first();if(duplicate)fail('email_already_in_use',409);
  const contactChanged=value.email!==c.email||value.phone!==(c.whatsapp_phone||''),phoneChanged=value.phone!==(c.whatsapp_phone||''),at=now();
  const gate='EXISTS(SELECT 1 FROM coaching_clients WHERE id=?2 AND contact_revision=?3)';
  const change=db(env).prepare('UPDATE coaching_clients SET name=?1,email=?2,whatsapp_phone=?3,whatsapp_verified_at=CASE WHEN whatsapp_phone IS ?3 THEN whatsapp_verified_at ELSE NULL END,whatsapp_verified_phone=CASE WHEN whatsapp_phone IS ?3 THEN whatsapp_verified_phone ELSE NULL END,contact_revision=contact_revision+1,updated_at=?4 WHERE id=?5 AND contact_revision=?6 RETURNING id').bind(value.name,value.email,value.phone||null,at,c.id,c.contact_revision);
  const statements=[change];
  // Invalidate contact-bound invitations and sessions within the same transaction.
  if(contactChanged)for(const table of ['planner_enrolments','planner_sessions'])statements.push(db(env).prepare('UPDATE '+table+' SET revoked_at=?1 WHERE client_id=?2 AND revoked_at IS NULL AND '+gate).bind(at,c.id,c.contact_revision+1));
  if(contactChanged){statements.push(db(env).prepare('UPDATE onboarding_downloads SET revoked_at=?1 WHERE submission_id IN (SELECT id FROM onboarding_submissions WHERE client_id=?2) AND revoked_at IS NULL AND '+gate).bind(at,c.id,c.contact_revision+1));statements.push(db(env).prepare("UPDATE onboarding_invites SET status='revoked',draft_key=NULL WHERE client_id=?1 AND status='active' AND EXISTS(SELECT 1 FROM coaching_clients WHERE id=?1 AND contact_revision=?2)").bind(c.id,c.contact_revision+1));}
  if(phoneChanged)statements.push(db(env).prepare('UPDATE coaching_whatsapp_verifications SET revoked_at=?1 WHERE client_id=?2 AND revoked_at IS NULL AND '+gate).bind(at,c.id,c.contact_revision+1));
  if(challenge)statements.push(db(env).prepare('UPDATE admin_contact_challenges SET used_at=?1 WHERE client_id=?2 AND used_at IS NULL AND '+gate).bind(at,c.id,c.contact_revision+1));
  const results=await db(env).batch(statements);if(!results[0].results?.length)fail('planner_conflict',409);
  await db(env).prepare('INSERT INTO billing_reconcile_jobs(client_id,mode,requested_at) SELECT client_id,mode,?1 FROM billing_accounts WHERE client_id=?2 ON CONFLICT(client_id,mode) DO UPDATE SET requested_at=excluded.requested_at,next_attempt_at=0').bind(now(),c.id).run();
  await event(env,c.id,'contact_updated',owner,{emailChanged:value.email!==c.email,phoneChanged}).run();
  return {ok:true,revision:c.contact_revision+1};
 }
 async function admin(env,action,input,owner){
  if(action==='workspace-state'){
   // mg-workspace-diagnostics-2026-12-25
   let stage='defaults';
   try{
    const defaults=(await workspaceDefaults(env)).values;
    stage='followups';
    const followups=(await db(env).prepare('SELECT * FROM admin_followups ORDER BY due_at,id LIMIT 2000').all()).results||[];
    stage='snoozes';
    const snoozes=(await db(env).prepare('SELECT * FROM admin_task_snoozes').all()).results||[];
    stage='reminders';
    const reminderState=await reminders.state(env);
    return json({defaults,followups,snoozes,reminders:reminderState});
   }catch(error){
    const requestId=crypto.randomUUID();
    const safe=value=>String(value??'')
     .replace(/\b(?:sk|rk)_(?:test|live)_[A-Za-z0-9_]+\b/g,'[secret]')
     .replace(/\bwhsec_[A-Za-z0-9_]+\b/g,'[secret]')
     .replace(/\bBearer\s+[^\s"']+/gi,'Bearer [secret]')
     .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email]')
     .replace(/https?:\/\/[^\s"'<>]+/gi,'[url]').slice(0,800);
    console.error('Admin workspace state failed',{
     requestId,stage,name:safe(error?.name||'Error'),
     message:safe(error?.message||'Unknown error'),
     cause:safe(error?.cause?.message||(typeof error?.cause==='string'?error.cause:''))
    });
    return json({code:'service_unavailable',requestId},503);
   }
  }
  const reminderResponse=await reminders.admin(env,action,input,owner);if(reminderResponse)return reminderResponse;
  if(action==='defaults')return json(await workspaceDefaults(env));
  if(action==='defaults-save')return json(await saveWorkspaceDefaults(env,input,owner,now()));
  if(action==='archive-status')return json(await archives.status(env));
  if(action==='archive-request')return json(await archives.request(env,owner));
  if(action==='followup-save'){
   if(input.clientId)await store.client(env,input.clientId);
   const id=clean(input.id||crypto.randomUUID(),100),title=clean(input.title||'',1000),dueAt=Number(input.dueAt),revision=input.revision??0;
   if(!title||!Number.isSafeInteger(dueAt)||dueAt<0||!Number.isInteger(revision)||revision<0)fail('invalid_followup');
   const row=await db(env).prepare('INSERT INTO admin_followups(id,client_id,title,due_at,completed_at,revision,updated_at,updated_by) SELECT ?1,?2,?3,?4,?5,1,?6,?7 WHERE ?8=0 OR EXISTS(SELECT 1 FROM admin_followups WHERE id=?1 AND revision=?8) ON CONFLICT(id) DO UPDATE SET client_id=excluded.client_id,title=excluded.title,due_at=excluded.due_at,completed_at=excluded.completed_at,revision=admin_followups.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE admin_followups.revision=?8 RETURNING *').bind(id,input.clientId||null,title,dueAt,input.completed===true?now():null,now(),owner,revision).first();
   if(!row||revision&&row.revision!==revision+1)fail('planner_conflict',409);return json(row);
  }
  if(action==='task-snooze'){
   const id=clean(input.taskId||'',200),until=Number(input.untilAt),revision=input.revision??0;if(!id||!Number.isSafeInteger(until)||until!==0&&until<=now())fail('invalid_snooze');
   const row=await db(env).prepare('INSERT INTO admin_task_snoozes(task_id,until_at,revision,updated_by) SELECT ?1,?2,1,?3 WHERE ?4=0 OR EXISTS(SELECT 1 FROM admin_task_snoozes WHERE task_id=?1 AND revision=?4) ON CONFLICT(task_id) DO UPDATE SET until_at=excluded.until_at,revision=admin_task_snoozes.revision+1,updated_by=excluded.updated_by WHERE admin_task_snoozes.revision=?4 RETURNING *').bind(id,until,owner,revision).first();if(!row)fail('planner_conflict',409);return json(row);
  }
  if(action==='onboarding-note'||action==='onboarding-note-save'){
   let subject=input.clientId;if(input.applicantId){const a=await db(env).prepare('SELECT client_id FROM coaching_applicants WHERE id=?1').bind(input.applicantId).first();if(!a)fail('applicant_not_found',404);subject=a.client_id;}else await store.client(env,subject);
   if(action==='onboarding-note')return json((await db(env).prepare('SELECT * FROM admin_notes WHERE subject_id=?1').bind(subject).first())||{note:'',revision:0});
   const note=clean(input.note||'',20000),row=await db(env).prepare('INSERT INTO admin_notes(subject_id,note,revision,updated_at,updated_by) SELECT ?1,?2,1,?3,?4 WHERE ?5=0 OR EXISTS(SELECT 1 FROM admin_notes WHERE subject_id=?1 AND revision=?5) ON CONFLICT(subject_id) DO UPDATE SET note=excluded.note,revision=admin_notes.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE admin_notes.revision=?5 RETURNING *').bind(subject,note,now(),owner,input.revision).first();if(!row)fail('planner_conflict',409);return json(row);
  }
  if(action==='contact')return json({client:await store.client(env,input.clientId)});
  if(action==='contact-save')return json(await contact(env,input,owner));
  if(action==='identity-checks'||action==='identity-check-save'){
   await store.client(env,input.clientId);
   if(action==='identity-check-save'){
    const method=clean(input.method||'',300),note=clean(input.note||'',2000);if(!method||input.verified!==true)fail('identity_check_required');
    await db(env).prepare('INSERT INTO admin_identity_checks(id,client_id,method,note,verified_at,verified_by) VALUES(?1,?2,?3,?4,?5,?6)').bind(crypto.randomUUID(),input.clientId,method,note,now(),owner).run();
    await event(env,input.clientId,'identity_checked',owner,{method}).run();
   }
   return json({checks:(await db(env).prepare('SELECT * FROM admin_identity_checks WHERE client_id=?1 ORDER BY verified_at DESC,rowid DESC').bind(input.clientId).all()).results||[]});
  }
  if(action==='revoke-passkey'){
   await store.client(env,input.clientId);if(input.identityVerified!==true)fail('verify_client_identity_first');
   const count=await db(env).prepare('SELECT COUNT(*) AS n FROM planner_passkeys WHERE client_id=?1 AND revoked_at IS NULL').bind(input.clientId).first();
   if(count.n<=1&&input.confirmRecovery!==true)fail('last_passkey_recovery_required',409);
   const row=await db(env).prepare('UPDATE planner_passkeys SET revoked_at=?1 WHERE client_id=?2 AND id=?3 AND revoked_at IS NULL RETURNING id').bind(now(),input.clientId,input.id).first();if(!row)fail('passkey_not_found',404);
   await db(env).prepare('UPDATE planner_sessions SET revoked_at=?1 WHERE client_id=?2 AND revoked_at IS NULL').bind(now(),input.clientId).run();
   await event(env,input.clientId,'passkey_revoked',owner,{keyId:row.id}).run();return json({ok:true,recoveryRequired:count.n<=1});
  }
  return null;
 }
 async function cleanup(env){await reminders.cleanup(env);await db(env).prepare('DELETE FROM admin_contact_challenges WHERE expires_at<?1').bind(now()).run();}
 return {admin,cleanup};
}
