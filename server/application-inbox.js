import {administratorURL} from './admin-address.js';
import {fail} from './onboarding-core.js';

export const APPLICATION_STATUSES = Object.freeze(['new','contacted','declined','archived']);
export function applicationDashboardURL(env,id) {
  if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return null;
  return administratorURL(env)+'#view=applications&id='+encodeURIComponent(id);
}
// Store the latest public submission separately from contact details edited during onboarding.
export function applicationSubmission(body) {
  const text=(key,max)=>typeof body[key]==='string'?body[key].slice(0,max):'';
  return JSON.stringify({name:text('name',200),email:text('email',254),phone:text('phone',50),message:text('message',450),goals:text('goals',180),obstacles:text('obstacles',180),contactMethod:text('contactMethod',40)||'whatsapp_messaging',start:text('start',100),timeZone:text('timeZone',100)});
}
function present(row) {
  let submitted={};try{submitted=JSON.parse(row.submission_json||'{}');}catch{}
  const {submission_json,application_note,legacy_note,...fields}=row;
  return {...fields,review_status:row.decision==='declined'?'declined':row.review_status,message:submitted.message||'',goals:submitted.goals||'',obstacles:submitted.obstacles||'',time_zone:row.time_zone||submitted.timeZone||'',note:application_note??legacy_note??'',submitted,submission_available:typeof submitted.message==='string'};
}
export function createApplicationInbox({now=()=>Date.now()}={}) {
  const columns="SELECT a.*,n.note AS legacy_note,c.status AS linked_client_status,(SELECT known.id FROM coaching_clients known WHERE lower(trim(known.email))=lower(trim(a.email)) AND known.deleted_at IS NULL ORDER BY CASE known.status WHEN 'active' THEN 0 ELSE 1 END,known.created_at DESC LIMIT 1) AS matching_client_id FROM coaching_applicants a LEFT JOIN admin_notes n ON n.subject_id=a.client_id LEFT JOIN coaching_clients c ON c.id=a.client_id AND c.deleted_at IS NULL";
  const visible="a.deleted_at IS NULL AND a.status IN ('applicant','invited') AND a.expires_at>?1";
  async function get(env,id) {
    const row=await env.ONBOARDING_DB.prepare(columns+' WHERE '+visible+' AND a.id=?2').bind(now(),id).first();
    if(!row)fail('application_not_found',404);return present(row);
  }
  async function list(env) {
    const rows=(await env.ONBOARDING_DB.prepare(columns+' WHERE '+visible+' ORDER BY a.created_at DESC,a.id').bind(now()).all()).results||[];
    return {applications:rows.map(present)};
  }
  async function update(env,input,owner) {
    if(!input||typeof input.id!=='string')fail('application_not_found',404);
    if(input.status!==undefined&&!APPLICATION_STATUSES.includes(input.status))fail('invalid_application_status');
    if(input.note!==undefined&&(typeof input.note!=='string'||input.note.length>20000))fail('invalid_application_note');
    if(input.status===undefined&&input.note===undefined)fail('application_change_required');
    if(input.status==='declined'&&(await get(env,input.id)).status==='invited')fail('application_already_invited',409);
    const storedStatus=input.status==='declined'?'archived':input.status,stamp=now(),result=await env.ONBOARDING_DB.prepare("UPDATE coaching_applicants SET archived_from=CASE WHEN ?1='archived' AND review_status<>'archived' THEN review_status ELSE archived_from END,review_status=COALESCE(?1,review_status),decision=CASE WHEN ?7='declined' THEN 'declined' WHEN ?7 IS NOT NULL THEN NULL ELSE decision END,contact_outcome=CASE WHEN ?7='contacted' THEN 'happened' ELSE contact_outcome END,application_note=CASE WHEN ?2=1 THEN ?3 ELSE application_note END,updated_at=?4,reviewed_by=?5 WHERE id=?6 AND deleted_at IS NULL AND status IN ('applicant','invited') AND expires_at>?4 RETURNING id")
      .bind(storedStatus??null,input.note!==undefined?1:0,input.note??null,stamp,owner,input.id,input.status??null).first();
    if(!result)fail('application_not_found',404);
    return {ok:true,application:await get(env,input.id)};
  }
  async function remove(env,input) {
    const row=await env.ONBOARDING_DB.prepare('SELECT id,client_id,deleted_at,managed_id,booking_state,appointment_at FROM coaching_applicants WHERE id=?1').bind(input?.id||'').first();
    if(!row)fail('application_not_found',404);
    if(row.deleted_at!==null)return {ok:true,id:row.id};
    const managed=row.managed_id&&env.ANALYTICS_DB?await env.ANALYTICS_DB.prepare('SELECT status,start_seconds,operation_id FROM managed_bookings WHERE id=?1').bind(row.managed_id).first():null;
    if(managed?(managed.operation_id||managed.status==='active'&&managed.start_seconds*1000>now()):(row.booking_state==='confirmed'&&row.appointment_at>now()))fail('application_has_upcoming_call',409);
    // Keep an anonymous request tombstone until normal expiry so booking retries cannot restore it.
    // A linked booking, signed contract, actual client and its shared notes remain independent.
    const stamp=now();
    await env.ONBOARDING_DB.batch([
      env.ONBOARDING_DB.prepare("UPDATE coaching_applicants SET status='deleted',deleted_at=?1,name='',email='',whatsapp_phone=NULL,contact_method='',contact_other='',appointment_at=NULL,meeting_url='',booking_reference=NULL,managed_id=NULL,booking_state='',email_verified_at=NULL,name_checked=0,email_checked=0,contact_outcome='',whatsapp_checked=0,whatsapp_verified_at=NULL,reviewed_by=NULL,submission_json='{}',time_zone='',application_note=NULL,updated_at=?1,expires_at=MAX(expires_at,?2) WHERE id=?3 AND deleted_at IS NULL").bind(stamp,stamp+90*86400000,row.id),
      env.ONBOARDING_DB.prepare('DELETE FROM admin_notes WHERE subject_id=?1 AND NOT EXISTS(SELECT 1 FROM coaching_clients WHERE id=?1)').bind(row.client_id)
    ]);
    return {ok:true,id:row.id};
  }
  return {list,update,remove};
}
