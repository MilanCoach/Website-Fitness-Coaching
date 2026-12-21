import {normalizeLanguage,localeFor} from '../assets/i18n/core.js';
import {BOOKING_MINUTES} from './nylas.js';
import {hash, random} from './onboarding-core.js';
import {keyedPublicHash} from './public-privacy.js';
import {bookingTemplateMessage} from './booking-emails.js';

const MINUTE=60000, HOUR=60*MINUTE;
export const BOOKING_FLOW_SCHEMA=[
  `CREATE TABLE IF NOT EXISTS public_slot_holds (
    id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, owner_hash TEXT NOT NULL,
    start_seconds INTEGER NOT NULL, end_seconds INTEGER NOT NULL, expires_at INTEGER NOT NULL, range_start INTEGER, range_end INTEGER,
    state TEXT NOT NULL DEFAULT 'selecting', payload TEXT, request_id TEXT UNIQUE,
    application_key TEXT, verify_hash TEXT UNIQUE, retry_hash TEXT UNIQUE, retry_until INTEGER,
    failed_notified_at INTEGER, lease_until INTEGER NOT NULL DEFAULT 0, provider_result TEXT, pending_mail TEXT, result TEXT, created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS public_holds_active ON public_slot_holds(expires_at,start_seconds,end_seconds)',
  'CREATE INDEX IF NOT EXISTS public_holds_owner ON public_slot_holds(owner_hash,state)'
];
const tokenOK=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function serviceMessage(env,message) {
  const templated=bookingTemplateMessage(env,message);if(templated||message.templateKey==='audioCancelledOwner')return templated;
  const {to,subject,text,url,action='Continue',secondaryUrl,secondaryAction='Choose another time'}=message;
  return {to,from:env.MAIL_FROM,fromName:env.MAIL_FROM_NAME||'Milan Grubor Coaching',reply:env.MAIL_FROM,
    subject,body:'<!doctype html><html lang="en"><body style="font:19px/1.6 Garamond,Georgia,serif;max-width:560px;margin:32px auto;padding:24px"><p>Milan Grubor Coaching</p><h1 style="font-size:30px">'+escape(subject)+'</h1><p>'+escape(text).replace(/\n/g,'<br>')+'</p>'+(url?'<p><a href="'+escape(url)+'">'+escape(action)+'</a></p>':'')+(secondaryUrl?'<p style="margin-top:28px;padding-top:20px;border-top:1px solid #ccc"><a href="'+escape(secondaryUrl)+'">'+escape(secondaryAction)+'</a></p>':'')+'</body></html>'};
}

export function createBookingFlow({now=()=>Date.now(),fail,scheduler,finalize,enqueue,applicants}) {
  async function database(env) {
    const db=env.ANALYTICS_DB;if(!db?.prepare||!db?.batch)fail('service_unavailable',503);
    await db.batch(BOOKING_FLOW_SCHEMA.map(sql=>db.prepare(sql)));return db;
  }
  async function visible(env,starts,ownToken) {
    const db=await database(env),own=tokenOK(ownToken)?await hash(ownToken):'';
    const busy=(await db.prepare("SELECT start_seconds,end_seconds FROM public_slot_holds WHERE (expires_at>?1 OR state IN ('creating','uncertain')) AND state IN ('selecting','awaiting_email','creating','uncertain') AND token_hash<>?2").bind(now(),own).all()).results||[];
    return starts.filter(start=>!busy.some(row=>start<row.end_seconds&&start+BOOKING_MINUTES*60>row.start_seconds));
  }
  async function hold(env,body) {
    const start=Date.parse(body.start),duration=BOOKING_MINUTES*60;
    if(!Number.isFinite(start)||start%1000||start<=now()||start>now()+366*86400000||!tokenOK(body.ownerToken))fail('invalid_request',400);
    const db=await database(env),owner=await hash(body.ownerToken);
    // At most one selected slot per browser. The insert checks all overlapping holds atomically.
    const current=(await db.prepare("SELECT id,token_hash,start_seconds,expires_at FROM public_slot_holds WHERE owner_hash=?1 AND state='selecting' AND expires_at>?2").bind(owner,now()).all()).results||[];
    if(body.holdToken&&!tokenOK(body.holdToken))fail('invalid_request',400);
    const token=body.holdToken||random(),tokenHash=await hash(token);
    const matching=()=>db.prepare("SELECT * FROM public_slot_holds WHERE token_hash=?1 AND owner_hash=?2 AND state IN ('selecting','awaiting_email') AND expires_at>?3 AND start_seconds=?4").bind(tokenHash,owner,now(),start/1000).first();
    if(body.holdToken){
      const row=await matching();
      if(row)return {ok:true,holdToken:body.holdToken,expiresAt:row.expires_at};
    }
    if(current.length>3)fail('rate_limited',429);
    const rangeStart=body.rangeStart?Date.parse(body.rangeStart):start,rangeEnd=body.rangeEnd?Date.parse(body.rangeEnd):start+duration*1000;
    if(!Number.isFinite(rangeStart)||!Number.isFinite(rangeEnd)||rangeStart>start||rangeEnd<start+duration*1000||rangeEnd-rangeStart>35*86400000||rangeStart<now()-32*86400000||rangeEnd>now()+370*86400000)fail('invalid_request',400);
    const slots=await scheduler.availability(env,Math.floor(rangeStart/1000),Math.floor(rangeEnd/1000));
    if(!slots.includes(start/1000))fail('slot_unavailable',409);
    const id=crypto.randomUUID(),expires=now()+15*MINUTE;
    const row=await db.prepare(`INSERT INTO public_slot_holds (id,token_hash,owner_hash,start_seconds,end_seconds,expires_at,created_at,range_start,range_end)
      SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9 WHERE NOT EXISTS(SELECT 1 FROM public_slot_holds
        WHERE (expires_at>?7 OR state IN ('creating','uncertain')) AND state IN ('selecting','awaiting_email','creating','uncertain')
        AND start_seconds<?5 AND end_seconds>?4 AND NOT(owner_hash=?3 AND state='selecting')) ON CONFLICT(token_hash) DO NOTHING RETURNING id`)
      .bind(id,tokenHash,owner,start/1000,start/1000+duration,expires,now(),Math.floor(rangeStart/1000),Math.floor(rangeEnd/1000)).first();
    if(!row){
      // Selecting and submitting may race. Both requests share the same secret
      // selection token, so a late hold reuses the already claimed reservation.
      const existing=await matching();
      if(existing)return {ok:true,holdToken:token,expiresAt:existing.expires_at};
      fail('slot_unavailable',409);
    }
    await db.prepare("DELETE FROM public_slot_holds WHERE owner_hash=?1 AND state='selecting' AND id<>?2").bind(owner,id).run();
    return {ok:true,holdToken:token,expiresAt:expires};
  }
  async function release(env,body) {
    if(!tokenOK(body.holdToken))return {ok:true};const db=await database(env);
    await db.prepare("DELETE FROM public_slot_holds WHERE token_hash=?1 AND state='selecting'").bind(await hash(body.holdToken)).run();
    return {ok:true};
  }
  async function pending(env,body,requestId,origin) {
    const db=await database(env),existing=await db.prepare('SELECT * FROM public_slot_holds WHERE request_id=?1').bind(requestId).first();
    if(existing){if(!tokenOK(body.holdToken)||existing.token_hash!==await hash(body.holdToken))fail('invalid_request',403);if(existing.state==='confirmed')return JSON.parse(existing.result);if(existing.state==='awaiting_email'&&existing.expires_at>now()){await applicants.receive(env,JSON.parse(existing.payload),existing.application_key||requestId,{bookingState:'awaiting_email'});await sendVerification(env,existing,origin);return {ok:true,emailVerificationRequired:true,expiresAt:existing.expires_at};}fail('booking_in_progress',409);}
    if(!tokenOK(body.holdToken))fail('slot_hold_required',409);
    const present=await db.prepare('SELECT id FROM public_slot_holds WHERE token_hash=?1').bind(await hash(body.holdToken)).first();
    if(!present){
      if(!tokenOK(body.ownerToken))fail('slot_hold_required',409);
      await hold(env,body);
    }
    const selected=await db.prepare('SELECT range_start,range_end FROM public_slot_holds WHERE token_hash=?1').bind(await hash(body.holdToken)).first();
    let applicationKey=requestId,replaces='';
    if(body.retryToken){const old=await retryRow(env,body.retryToken);applicationKey=old.application_key||old.request_id;replaces=old.id;if(JSON.parse(old.payload).email.trim().toLowerCase()!==body.email.trim().toLowerCase())fail('invalid_request',400);}
    const verifyToken=await keyedPublicHash(env,'booking-verification',requestId),retryToken=await keyedPublicHash(env,'booking-retry',requestId),stamp=now(),payload={language:normalizeLanguage(body.language),name:body.name.trim(),salutation:body.salutation||'',email:body.email.trim(),message:body.message||'',phone:body.phone||null,goals:body.goals||'',obstacles:body.obstacles||'',contactMethod:body.contactMethod||'video',start:body.start,timeZone:body.timeZone,...(body.referralAttribution?{referralAttribution:body.referralAttribution}:{})};
    if(selected?.range_start&&selected?.range_end)payload.availabilityRange={start:selected.range_start,end:selected.range_end};
    const updated=await db.batch([db.prepare(`UPDATE public_slot_holds SET state='awaiting_email',payload=?1,request_id=?2,application_key=?3,verify_hash=?4,retry_hash=?5,retry_until=?6,expires_at=?7
      WHERE token_hash=?8 AND start_seconds=?9 AND state='selecting' AND expires_at>?10
      AND (?12='' OR EXISTS(SELECT 1 FROM public_slot_holds old WHERE old.id=?12 AND old.state IN ('awaiting_email','expired') AND old.provider_result IS NULL))
      AND NOT EXISTS(SELECT 1 FROM public_slot_holds other WHERE other.id<>public_slot_holds.id AND other.id<>?12 AND other.state='awaiting_email' AND other.expires_at>?10 AND lower(json_extract(other.payload,'$.email'))=?11) RETURNING id`)
      .bind(JSON.stringify(payload),requestId,applicationKey,await hash(verifyToken),await hash(retryToken),stamp+49*HOUR,stamp+HOUR,await hash(body.holdToken),Date.parse(body.start)/1000,stamp,payload.email.toLowerCase(),replaces),
      db.prepare("UPDATE public_slot_holds SET state='expired',expires_at=?1,payload=NULL,retry_hash=NULL WHERE id=?2 AND state IN ('awaiting_email','expired') AND provider_result IS NULL AND EXISTS(SELECT 1 FROM public_slot_holds replacement WHERE replacement.request_id=?3 AND replacement.state='awaiting_email')").bind(stamp,replaces,requestId)]);
    const row=updated[0].results?.[0];
    if(!row){const pending=await db.prepare("SELECT id FROM public_slot_holds WHERE state='awaiting_email' AND expires_at>?1 AND lower(json_extract(payload,'$.email'))=?2 LIMIT 1").bind(now(),payload.email.toLowerCase()).first();fail(pending?'booking_in_progress':'slot_hold_expired',409);}
    await applicants.receive(env,payload,applicationKey,{bookingState:'awaiting_email'});
    await sendVerification(env,{id:row.id,request_id:requestId,payload:JSON.stringify(payload),expires_at:stamp+HOUR},origin);
    return {ok:true,emailVerificationRequired:true,expiresAt:stamp+HOUR};
  }
  async function sendVerification(env,row,origin){
    const body=JSON.parse(row.payload),verifyToken=await keyedPublicHash(env,'booking-verification',row.request_id);
    const retryToken=await keyedPublicHash(env,'booking-retry',row.request_id);
    await enqueue(env,[{id:'booking-verify:'+row.id,expiresAt:row.expires_at,payload:{kind:'service',serviceMessage:{templateKey:'bookingVerification',data:{language:normalizeLanguage(body.language),guestName:body.name,bookingTime:new Intl.DateTimeFormat(localeFor(body.language),{dateStyle:'full',timeStyle:'short',timeZone:body.timeZone}).format(new Date(body.start))+' ('+body.timeZone.replaceAll('_',' ')+')',contactLabel:body.contactMethod==='whatsapp_audio'?'25 minutes via WhatsApp audio':'25 minutes via Zoom'},to:body.email,subject:'Confirm your booking',text:'Your selected time is held for one hour. Confirm your email using the link below to complete the booking. If you did not request this booking, you can ignore this email.',url:origin+'/call/verify'+(body.language&&body.language!=='en'?'?lang='+normalizeLanguage(body.language):'')+'#token='+verifyToken,action:'Confirm my booking',secondaryUrl:origin+'/application.html'+(body.language&&body.language!=='en'?'?lang='+normalizeLanguage(body.language):'')+'#retry='+retryToken,secondaryAction:'Choose another time'}}}]);
  }
  async function retryRow(env,token) {
    if(!tokenOK(token))fail('booking_retry_expired',410);const db=await database(env);
    const row=await db.prepare("SELECT * FROM public_slot_holds WHERE retry_hash=?1 AND retry_until>?2 AND payload IS NOT NULL AND state IN ('expired','awaiting_email') AND provider_result IS NULL").bind(await hash(token),now()).first();
    if(!row)fail('booking_retry_expired',410);return row;
  }
  async function retry(env,token) {
    const row=await retryRow(env,token),body=JSON.parse(row.payload);
    return {ok:true,details:{language:normalizeLanguage(body.language),name:body.name,salutation:body.salutation,email:body.email,message:body.message,phone:body.phone,goals:body.goals,obstacles:body.obstacles,contactMethod:body.contactMethod,timeZone:body.timeZone},expiresAt:row.retry_until};
  }
  const summary=body=>({name:body.name,email:body.email,phone:body.phone||null,start:body.start,timeZone:body.timeZone,contactMethod:body.contactMethod||'video',durationMinutes:BOOKING_MINUTES});
  async function preview(env,token){
    if(!tokenOK(token))fail('booking_verification_expired',410);
    const db=await database(env),row=await db.prepare('SELECT * FROM public_slot_holds WHERE verify_hash=?1').bind(await hash(token)).first();
    if(!row)fail('booking_verification_expired',410);
    if(row.state==='confirmed')return {ok:true,confirmed:true,...JSON.parse(row.result)};
    if(row.state==='uncertain')fail('booking_uncertain',503);
    if(!['awaiting_email','creating'].includes(row.state)||row.expires_at<=now()||row.start_seconds*1000<=now())fail('booking_verification_expired',410);
    return {ok:true,summary:summary(JSON.parse(row.payload)),expiresAt:row.expires_at};
  }
  async function change(env,body,work) {
    const db=await database(env);
    let token=body.holdToken;
    if(!token)token=(await hold(env,{start:body.start,rangeStart:body.rangeStart,rangeEnd:body.rangeEnd,ownerToken:random()})).holdToken;
    if(!tokenOK(token))fail('slot_hold_required',409);
    let row=await db.prepare('SELECT * FROM public_slot_holds WHERE token_hash=?1 AND start_seconds=?2').bind(await hash(token),Date.parse(body.start)/1000).first();
    if(!row&&tokenOK(body.ownerToken)){
      await hold(env,body);
      row=await db.prepare('SELECT * FROM public_slot_holds WHERE token_hash=?1 AND start_seconds=?2').bind(await hash(token),Date.parse(body.start)/1000).first();
    }
    if(!row||row.expires_at<=now()&&row.state==='selecting')fail('slot_hold_expired',409);
    if(!['selecting','creating','confirmed','uncertain'].includes(row.state))fail('slot_unavailable',409);
    if(row.range_start&&row.range_end)body.availabilityRange={start:row.range_start,end:row.range_end};
    if(row.state==='selecting'){
      const claim=await db.prepare("UPDATE public_slot_holds SET state='creating',lease_until=?1 WHERE id=?2 AND state='selecting' AND expires_at>?3 RETURNING id").bind(now()+300000,row.id,now()).first();
      if(!claim)fail('slot_unavailable',409);
    }
    try{
      const result=await work();
      await db.prepare('UPDATE public_slot_holds SET state=?1,result=?2,expires_at=?3,lease_until=?4 WHERE id=?5').bind(result.pending?result.uncertain?'uncertain':'creating':'confirmed',result.pending?null:JSON.stringify(result),row.end_seconds*1000,result.pending?now()+300000:0,row.id).run();
      return result;
    }catch(error){
      await db.prepare("DELETE FROM public_slot_holds WHERE id=?1 AND state='creating' AND payload IS NULL").bind(row.id).run();throw error;
    }
  }
  async function verify(env,token,origin,context) {
    if(!tokenOK(token))fail('booking_verification_expired',410);
    const db=await database(env),row=await db.prepare('SELECT * FROM public_slot_holds WHERE verify_hash=?1').bind(await hash(token)).first();
    if(!row)fail('booking_verification_expired',410);
    if(row.state==='confirmed')return JSON.parse(row.result);
    if(row.state==='uncertain')fail('booking_uncertain',503);
    if(row.state!=='awaiting_email'||!row.provider_result&&(row.expires_at<=now()||row.start_seconds*1000<=now()))fail('booking_verification_expired',410);
    const claimed=await db.prepare("UPDATE public_slot_holds SET state='creating',lease_until=?1 WHERE id=?2 AND state='awaiting_email' AND (expires_at>?3 OR provider_result IS NOT NULL) RETURNING id").bind(now()+90000,row.id,now()).first();
    if(!claimed)fail('booking_in_progress',409);
    const body=JSON.parse(row.payload);
    try{
      const created=await finalize(env,body,origin,row.application_key||row.request_id,context,{created:row.provider_result?JSON.parse(row.provider_result):null,saveNotifications:jobs=>db.prepare('UPDATE public_slot_holds SET pending_mail=?1 WHERE id=?2').bind(jobs?JSON.stringify(jobs):null,row.id).run(),saveCreated:async result=>{
        try{await db.prepare('UPDATE public_slot_holds SET provider_result=?1 WHERE id=?2 AND state=\'creating\'').bind(JSON.stringify(result),row.id).run();}
        catch{fail('booking_uncertain',503);}
      }});
      const result={...created,summary:summary(body)};
      await db.prepare("UPDATE public_slot_holds SET state='confirmed',result=?1,payload=NULL,retry_hash=NULL,expires_at=?2,lease_until=0 WHERE id=?3").bind(JSON.stringify(result),row.end_seconds*1000,row.id).run();
      await db.prepare("UPDATE public_slot_holds SET payload=NULL,retry_hash=NULL WHERE application_key=?1 AND id<>?2 AND state='expired'").bind(row.application_key||row.request_id,row.id).run();
      return result;
    }catch(error){
      const uncertain=error.code==='booking_uncertain';
      const expired=error.code==='slot_unavailable'||error.code==='booking_exists';
      await db.prepare('UPDATE public_slot_holds SET state=?1,expires_at=CASE WHEN ?2 THEN ?3 ELSE expires_at END,lease_until=0 WHERE id=?4').bind(uncertain?'uncertain':expired?'expired':'awaiting_email',expired?1:0,now(),row.id).run();
      if(uncertain)try{await applicants.state(env,row.application_key||row.request_id,'uncertain');}catch{}
      if(expired)await expire(env,origin);
      throw error;
    }
  }
  async function expire(env,origin) {
    if(!env.ANALYTICS_DB)return;const db=await database(env),stamp=now();
    await db.prepare("UPDATE public_slot_holds SET state=CASE WHEN provider_result IS NULL THEN 'uncertain' ELSE 'awaiting_email' END WHERE state='creating' AND lease_until<=?1").bind(stamp).run();
    const notifications=(await db.prepare("SELECT id,pending_mail FROM public_slot_holds WHERE pending_mail IS NOT NULL AND state='confirmed' LIMIT 20").all()).results||[];
    for(const row of notifications)try{const jobs=JSON.parse(row.pending_mail).filter(job=>job.expiresAt>stamp);if(jobs.length)await enqueue(env,jobs);await db.prepare('UPDATE public_slot_holds SET pending_mail=NULL WHERE id=?1').bind(row.id).run();}catch{}
    if(origin){const interrupted=(await db.prepare("SELECT request_id FROM public_slot_holds WHERE state='awaiting_email' AND provider_result IS NOT NULL LIMIT 10").all()).results||[];for(const row of interrupted)try{await verify(env,await keyedPublicHash(env,'booking-verification',row.request_id),origin);}catch{}}
    await db.prepare("UPDATE public_slot_holds SET state='expired' WHERE state='awaiting_email' AND provider_result IS NULL AND (expires_at<=?1 OR start_seconds<=?2)").bind(stamp,Math.floor(stamp/1000)).run();
    const rows=(await db.prepare("SELECT * FROM public_slot_holds WHERE state='expired' AND failed_notified_at IS NULL AND payload IS NOT NULL AND retry_until>?1 LIMIT 50").bind(stamp).all()).results||[];
    for(const row of rows){
      const body=JSON.parse(row.payload),retryUntil=Math.min(row.retry_until,stamp+48*HOUR);
      if(!origin)continue;
      await applicants.state(env,row.application_key||row.request_id,'expired');
      await enqueue(env,[{id:'booking-expired:'+row.id,expiresAt:retryUntil,payload:{kind:'service',applicationKey:row.application_key||row.request_id,serviceMessage:{templateKey:'bookingExpired',data:{language:normalizeLanguage(body.language)},to:body.email,subject:'Your booking was not completed',text:'Your booking was not completed. The selected time is no longer reserved. You can choose another time with your details already filled in using the private link below. This retry link expires after 48 hours.',url:origin+'/application.html#retry='+await keyedPublicHash(env,'booking-retry',row.request_id),action:'Choose another time'}}}]);
      await db.prepare('UPDATE public_slot_holds SET failed_notified_at=?1,retry_until=?2 WHERE id=?3').bind(stamp,retryUntil,row.id).run();
    }
    await db.prepare("DELETE FROM public_slot_holds WHERE (state='selecting' AND expires_at<=?1) OR (state='expired' AND retry_until<=?1) OR (state='confirmed' AND expires_at<=?1)").bind(stamp).run();
    await db.prepare("UPDATE public_slot_holds SET payload=NULL,verify_hash=NULL,retry_hash=NULL WHERE state='uncertain' AND retry_until<=?1").bind(stamp).run();
    await db.prepare("DELETE FROM public_slot_holds WHERE state='uncertain' AND end_seconds<?1").bind(Math.floor((stamp-86400000)/1000)).run();
  }
  return {visible,hold,release,pending,verify,preview,retry,expire,change};
}
