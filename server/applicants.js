import {createReferrals} from './referrals.js';
import {clean, fail, hash, validEmail} from './onboarding-core.js';
import {parsePhoneNumberFromString} from 'libphonenumber-js/max';
import {applicationSubmission} from './application-inbox.js';

export const CONTACT_METHODS = ['video', 'whatsapp_audio', 'whatsapp_messaging', 'other'];
export function createApplicants({now = () => Date.now()} = {}) {
  const db = env => env.ONBOARDING_DB;
  async function receive(env, body, requestId, {bookingState = 'requested', emailVerified = false, bookingReference = null, meetingUrl = ''} = {}) {
    if (!db(env)) fail('service_unavailable', 503);
    const requestHash = await hash('applicant:'+requestId), id = crypto.randomUUID(), clientId = crypto.randomUUID();
    await db(env).prepare(`INSERT INTO coaching_applicants
      (id,client_id,request_hash,name,email,whatsapp_phone,contact_method,appointment_at,meeting_url,booking_reference,booking_state,email_verified_at,created_at,updated_at,expires_at,submission_json,time_zone)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?13,?14,?15,?16) ON CONFLICT(request_hash) DO UPDATE SET
      name_checked=CASE WHEN coaching_applicants.name=excluded.name THEN coaching_applicants.name_checked ELSE 0 END,
      email_checked=CASE WHEN coaching_applicants.email=excluded.email THEN coaching_applicants.email_checked ELSE 0 END,
      whatsapp_checked=CASE WHEN coaching_applicants.whatsapp_phone IS excluded.whatsapp_phone THEN coaching_applicants.whatsapp_checked ELSE 0 END,
      whatsapp_verified_at=CASE WHEN coaching_applicants.whatsapp_phone IS excluded.whatsapp_phone THEN coaching_applicants.whatsapp_verified_at ELSE NULL END,
      name=excluded.name,email=excluded.email,whatsapp_phone=excluded.whatsapp_phone,contact_method=excluded.contact_method,
      appointment_at=excluded.appointment_at,booking_state=excluded.booking_state,updated_at=excluded.updated_at,expires_at=excluded.expires_at,time_zone=excluded.time_zone,
      submission_json=excluded.submission_json
      WHERE coaching_applicants.status='applicant'`)
      .bind(id,clientId,requestHash,clean(body.name,200),body.email.trim().toLowerCase(),body.phone || null,body.contactMethod || 'whatsapp_messaging',body.start?Date.parse(body.start):null,meetingUrl,bookingReference,bookingState,emailVerified?now():null,now(),now()+(bookingState==='awaiting_email'?49*3600000:90*86400000),applicationSubmission(body),typeof body.timeZone==='string'?body.timeZone.slice(0,100):'').run();
    const saved=await db(env).prepare('SELECT * FROM coaching_applicants WHERE request_hash=?1').bind(requestHash).first();if(body.referralAttribution&&!saved.deleted_at)await createReferrals({now}).capture(env,saved.client_id,body.referralAttribution);return saved;
  }
  async function booked(env, requestId, body, result) {
    const row = await receive(env,body,requestId,{emailVerified:true,bookingState:'confirmed',bookingReference:result.booking.booking_id});
    await db(env).prepare("UPDATE coaching_applicants SET appointment_at=?1,booking_state='confirmed',email_verified_at=?2,booking_reference=?3,meeting_url=?4,updated_at=?2,expires_at=?6,managed_id=?7 WHERE id=?5 AND deleted_at IS NULL")
      .bind(Date.parse(body.start),now(),result.booking.booking_id,body.contactMethod==='whatsapp_audio'?'':body.meetingUrl||'',row.id,now()+90*86400000,result.managedId||null).run();
    return row;
  }
  async function state(env, requestId, state) {
    await db(env).prepare('UPDATE coaching_applicants SET booking_state=?1,updated_at=?2 WHERE request_hash=?3 AND status=\'applicant\'').bind(state,now(),await hash('applicant:'+requestId)).run();
  }
  async function review(env, input, owner) {
    const row = await db(env).prepare("SELECT * FROM coaching_applicants WHERE id=?1 AND status='applicant'").bind(input.id).first();
    if (!row) fail('applicant_not_found',404);
    const method = input.contactMethod;
    if (!CONTACT_METHODS.includes(method)) fail('invalid_contact_method');
    const other = method==='other'?clean(input.contactOther||'',200):'';
    if (method==='other'&&!other) fail('contact_other_required');
    if (!['','happened','not_happened'].includes(input.contactOutcome)) fail('invalid_contact_outcome');
    const name=clean(input.name,200),email=clean(input.email,254).toLowerCase();
    if (!name||!validEmail(email)) fail('invalid_applicant_details');
    let phone=null;
    if (input.phone) { const parsed=parsePhoneNumberFromString(clean(input.phone,50),{extract:false}); if(!parsed?.isValid())fail('invalid_phone');phone=parsed.number; }
    const appointment=input.appointmentAt===null||input.appointmentAt===''?null:Number(input.appointmentAt);
    if(appointment!==null&&(!Number.isSafeInteger(appointment)||appointment<0))fail('invalid_appointment_date');
    let url=clean(input.meetingUrl||'',1000);if(url){try{const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw 0;}catch{fail('invalid_meeting_url');}}
    const phoneChanged=phone!==row.whatsapp_phone;
    await db(env).prepare(`UPDATE coaching_applicants SET name=?1,email=?2,whatsapp_phone=?3,contact_method=?4,contact_other=?5,appointment_at=?6,meeting_url=?7,
      name_checked=?8,email_checked=?9,contact_outcome=?10,review_status=CASE WHEN ?10='happened' AND review_status='new' THEN 'contacted' ELSE review_status END,whatsapp_checked=?11,
      whatsapp_verified_at=CASE WHEN whatsapp_phone IS ?3 THEN whatsapp_verified_at ELSE NULL END,
      updated_at=?12,reviewed_by=?13 WHERE id=?14`)
      .bind(name,email,phone,method,other,appointment,url,input.nameChecked===true?1:0,input.emailChecked===true?1:0,input.contactOutcome,input.whatsappChecked===true&&!phoneChanged?1:0,now(),owner,row.id).run();
    if(phoneChanged)await db(env).prepare('UPDATE coaching_whatsapp_verifications SET revoked_at=?1 WHERE client_id=?2 AND verified_at IS NULL AND revoked_at IS NULL').bind(now(),row.client_id).run();
    return {ok:true};
  }
  async function forInvitation(env, input) {
    if(!input.applicantId){
      if(input.clientId||typeof input.email!=='string')return null;
      const row=await db(env).prepare("SELECT a.* FROM coaching_applicants a WHERE lower(a.email)=?1 AND a.status='applicant' AND a.deleted_at IS NULL AND a.expires_at>?2 AND NOT EXISTS(SELECT 1 FROM coaching_clients c WHERE c.id=a.client_id) ORDER BY a.created_at DESC,a.id LIMIT 1").bind(input.email.trim().toLowerCase(),now()).first();
      return row?{...row,automaticLink:true}:null;
    }
    const row=await db(env).prepare("SELECT * FROM coaching_applicants WHERE id=?1 AND status='applicant'").bind(input.applicantId).first();
    if(!row)fail('applicant_not_found',404);
    if(row.decision==='declined'||!row.name_checked||!row.email_checked||row.contact_outcome!=='happened'||row.contact_method==='other'&&!row.contact_other)fail('applicant_checks_required',409);
    const phone=input.phone?parsePhoneNumberFromString(clean(input.phone,50),{extract:false}):null;
    if(input.phone&&(!phone?.isValid()||phone.number!==row.whatsapp_phone||!row.whatsapp_verified_at||!row.whatsapp_checked))fail('verified_whatsapp_required',409);
    if(input.name!==row.name||input.email?.trim().toLowerCase()!==row.email)fail('applicant_details_changed',409);
    return row;
  }
  async function linkInvitation(env,invite,applicant,owner){
    const row=applicant||await db(env).prepare("SELECT * FROM coaching_applicants WHERE lower(email)=?1 AND status='applicant' AND deleted_at IS NULL AND expires_at>?2 ORDER BY created_at DESC,id LIMIT 1").bind(invite.email,now()).first();
    if(!row)return;
    // Keep application notes on the application when an existing client profile is used.
    await db(env).prepare("UPDATE coaching_applicants SET application_note=COALESCE(application_note,(SELECT note FROM admin_notes WHERE subject_id=coaching_applicants.client_id)),client_id=?1,status='invited',archived_from=CASE WHEN review_status<>'archived' THEN review_status ELSE archived_from END,review_status='archived',updated_at=?2,reviewed_by=?3 WHERE id=?4 AND deleted_at IS NULL").bind(invite.clientId,now(),owner,row.id).run();
  }
  async function cleanup(env) {
    if(db(env)){await db(env).prepare('DELETE FROM admin_notes WHERE subject_id IN (SELECT client_id FROM coaching_applicants WHERE expires_at<=?1) AND NOT EXISTS(SELECT 1 FROM coaching_clients WHERE id=admin_notes.subject_id)').bind(now()).run();await db(env).prepare('DELETE FROM coaching_applicants WHERE expires_at<=?1').bind(now()).run();}
  }
  return {receive,booked,state,review,forInvitation,linkInvitation,cleanup};
}
