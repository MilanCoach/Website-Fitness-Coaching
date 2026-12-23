import {clean,fail as intakeFail,hash} from './onboarding-core.js';

const STATUSES = ['new','replied','archived'];
export function enquiryDashboardURL(env,id) {
 if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return null;
 return new URL(env.ONBOARDING_ORIGIN||env.DOMAIN_PUBLIC_ORIGIN||'https://milangrubor.com').origin+'/admin#view=inbox&tab=enquiries&id='+encodeURIComponent(id);
}
export function createEnquiryInbox({now=()=>Date.now(),fail=intakeFail}={}) {
 const database=env=>{if(!env.ONBOARDING_DB)fail('service_unavailable',503);return env.ONBOARDING_DB;};
 async function receive(env,body,requestId) {
  const db=database(env),stamp=now(),requestHash=await hash('enquiry:'+requestId);
  await db.prepare(`INSERT INTO coaching_enquiries(id,request_hash,name,email,salutation,message,created_at,updated_at,expires_at)
   VALUES(?1,?2,?3,?4,?5,?6,?7,?7,?8) ON CONFLICT(request_hash) DO NOTHING`)
   .bind(crypto.randomUUID(),requestHash,clean(body.name,200),body.email.trim().toLowerCase(),clean(body.salutation||'',20),body.message,stamp,stamp+90*86400000).run();
  const row=await db.prepare('SELECT * FROM coaching_enquiries WHERE request_hash=?1').bind(requestHash).first();
  // Reusing a key for another message must never send an alert linking to different content.
  if(!row.deleted_at&&(row.email!==body.email.trim().toLowerCase()||row.name!==clean(body.name,200)||row.message!==body.message))fail('idempotency_conflict',409);
  return row;
 }
 async function list(env) {
  return {enquiries:(await database(env).prepare('SELECT * FROM coaching_enquiries WHERE deleted_at IS NULL AND expires_at>?1 ORDER BY created_at DESC,id').bind(now()).all()).results||[]};
 }
 async function update(env,input,owner) {
  if(typeof input?.id!=='string')fail('enquiry_not_found',404);
  if(input.status!==undefined&&!STATUSES.includes(input.status))fail('invalid_enquiry_status');
  if(input.note!==undefined&&(typeof input.note!=='string'||input.note.length>20000))fail('invalid_enquiry_note');
  if(input.status===undefined&&input.note===undefined)fail('enquiry_change_required');
  const row=await database(env).prepare(`UPDATE coaching_enquiries SET archived_from=CASE WHEN ?1='archived' AND review_status<>'archived' THEN review_status ELSE archived_from END,
   review_status=COALESCE(?1,review_status),note=CASE WHEN ?2=1 THEN ?3 ELSE note END,updated_at=?4,reviewed_by=?5
   WHERE id=?6 AND deleted_at IS NULL AND expires_at>?4 RETURNING *`).bind(input.status??null,input.note!==undefined?1:0,input.note??'',now(),owner,input.id).first();
  if(!row)fail('enquiry_not_found',404);return {ok:true,enquiry:row};
 }
 async function remove(env,input) {
  const db=database(env),row=await db.prepare('SELECT id FROM coaching_enquiries WHERE id=?1').bind(input?.id||'').first();
  if(!row)fail('enquiry_not_found',404);
  await db.prepare("UPDATE coaching_enquiries SET name='',email='',salutation='',message='',note='',reviewed_by=NULL,deleted_at=?1,updated_at=?1,expires_at=MAX(expires_at,?2) WHERE id=?3 AND deleted_at IS NULL").bind(now(),now()+90*86400000,row.id).run();
  return {ok:true,id:row.id};
 }
 async function cleanup(env) {if(env.ONBOARDING_DB)await env.ONBOARDING_DB.prepare('DELETE FROM coaching_enquiries WHERE expires_at<=?1').bind(now()).run();}
 return {receive,list,update,remove,cleanup};
}
