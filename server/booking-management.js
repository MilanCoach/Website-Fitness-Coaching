import {normalizeLanguage} from '../assets/i18n/core.js';
import {callCancellationMessage} from '../assets/coaching/call-cancellation.js';
import { reserveBooking } from "./booking-limit.js";
import { BOOKING_MINUTES } from "./nylas.js";
import { zoomMeetingId } from "./zoom-cleanup.js";
import {keyedPublicHash} from './public-privacy.js';

export const MAX_RESCHEDULES = 3;
const DAY = 86400000;
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS managed_booking_languages (managed_id TEXT PRIMARY KEY, language TEXT NOT NULL DEFAULT 'en')",
  "CREATE TABLE IF NOT EXISTS booking_reschedule_counts (email_hash TEXT PRIMARY KEY, reschedules INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS managed_bookings (id TEXT PRIMARY KEY, email_hash TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, time_zone TEXT NOT NULL, origin TEXT NOT NULL, booking_id TEXT NOT NULL, event_id TEXT, calendar_id TEXT NOT NULL, start_seconds INTEGER NOT NULL, end_seconds INTEGER NOT NULL, zoom_id TEXT, status TEXT NOT NULL DEFAULT 'active', guest_token_hash TEXT NOT NULL UNIQUE, owner_token_hash TEXT NOT NULL UNIQUE, version INTEGER NOT NULL DEFAULT 0, operation_id TEXT, expires_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS managed_bookings_email ON managed_bookings(email_hash)",
  "CREATE TABLE IF NOT EXISTS managed_booking_contacts (managed_id TEXT PRIMARY KEY, channel TEXT NOT NULL, phone TEXT)",
  "CREATE TABLE IF NOT EXISTS booking_change_operations (id TEXT PRIMARY KEY, managed_id TEXT NOT NULL, email_hash TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE, input_hash TEXT NOT NULL, token_hash TEXT NOT NULL, role TEXT NOT NULL, kind TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'ready', status TEXT NOT NULL DEFAULT 'pending', source TEXT NOT NULL, replacement TEXT, desired_start INTEGER, desired_zone TEXT, reason TEXT NOT NULL, invite INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, lease_id TEXT, lease_until INTEGER NOT NULL DEFAULT 0, notifications TEXT, result TEXT, error_code TEXT)",
  "CREATE INDEX IF NOT EXISTS booking_change_due ON booking_change_operations(status, lease_until, updated_at)"
];
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2, "0")).join("");
const tokenValid = token => typeof token === "string" && /^[a-f0-9]{64}$/.test(token);

export function createBookingManagement({ scheduler, zoom, outbox, createJobs, digest, fail, now = () => Date.now() }) {
  async function database(env) {
    const db = env.ANALYTICS_DB;
    if (!db?.batch || !db?.prepare) fail("service_unavailable", 503);
    await db.batch(SCHEMA.map(sql => db.prepare(sql)));
    return db;
  }
  function link(origin, role, token, language='en') {
    const url = new URL(role === "owner" ? "/call/cancel" : "/call/reschedule", origin);
    if(normalizeLanguage(language)!=='en')url.searchParams.set('lang',normalizeLanguage(language));
    url.hash = `token=${token}`;
    return url.href;
  }
  async function tokens(origin,guest = randomToken(),owner = randomToken(),language='en') {
    return { guestHash: await digest(guest), ownerHash: await digest(owner), rescheduleUrl: link(origin, "guest", guest,language), cancelUrl: link(origin, "owner", owner,language) };
  }
  async function register(env, body, start, result, origin) {
    const db = await database(env);
    const previous=await db.prepare('SELECT id,version FROM managed_bookings WHERE booking_id=?1').bind(result.booking.booking_id).first();
    const id = previous?.id||crypto.randomUUID();
    const email = body.email.trim();
    const emailHash = await digest(email.toLowerCase());
    const links = await tokens(origin,await keyedPublicHash(env,'booking-guest-link',id),await keyedPublicHash(env,'booking-owner-link',id),body.language);
    if(previous)return {id,version:previous.version,rescheduleUrl:links.rescheduleUrl,cancelUrl:links.cancelUrl};
    const booking = result.booking;
    await db.batch([
      db.prepare("INSERT INTO booking_reschedule_counts (email_hash) VALUES (?1) ON CONFLICT(email_hash) DO NOTHING").bind(emailHash),
      db.prepare("INSERT INTO managed_bookings (id,email_hash,email,name,time_zone,origin,booking_id,event_id,calendar_id,start_seconds,end_seconds,zoom_id,guest_token_hash,owner_token_hash,expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)").bind(id,emailHash,email,body.name.trim(),body.timeZone,origin,booking.booking_id,booking.event_id || null,result.calendarId,start / 1000,start / 1000 + BOOKING_MINUTES * 60,zoomMeetingId(booking) || null,links.guestHash,links.ownerHash,start + BOOKING_MINUTES * 60000)
    ]);
    await db.batch([db.prepare('INSERT INTO managed_booking_contacts(managed_id,channel,phone) VALUES (?1,?2,?3)').bind(id,body.contactMethod||'video',body.phone||null),db.prepare('INSERT INTO managed_booking_languages(managed_id,language) VALUES (?1,?2)').bind(id,normalizeLanguage(body.language))]);
    return { id, version: 0, rescheduleUrl: links.rescheduleUrl, cancelUrl: links.cancelUrl };
  }
  async function authenticate(env, token, role, {recovery=false}={}) {
    if (!tokenValid(token)) fail("invalid_booking_link", 404);
    const db = await database(env);
    const column = role === "owner" ? "owner_token_hash" : "guest_token_hash";
    const row = await db.prepare(`SELECT * FROM managed_bookings WHERE ${column} = ?1`).bind(await digest(token)).first();
    if (!row || row.expires_at <= now() && !(recovery && role === 'owner' && row.operation_id)) fail("invalid_booking_link", 404);
    const contact=await db.prepare('SELECT channel,phone FROM managed_booking_contacts WHERE managed_id=?1').bind(row.id).first();
    const locale=await db.prepare('SELECT language FROM managed_booking_languages WHERE managed_id=?1').bind(row.id).first();
    return {...row,language:normalizeLanguage(locale?.language),channel:contact?.channel||'video',phone:contact?.phone||null};
  }
  async function view(env, token, role) {
    const row = await authenticate(env, token, role, {recovery:true});
    const operation = row.operation_id ? await loadOperation(env,row.operation_id) : null;
    const count = await env.ANALYTICS_DB.prepare("SELECT reschedules FROM booking_reschedule_counts WHERE email_hash = ?1").bind(row.email_hash).first();
    const remaining = Math.max(0, MAX_RESCHEDULES - (count?.reschedules || 0));
    return { ok: true, state: row.operation_id ? "processing" : row.status === "cancelled_closed" ? "closed" : role === "guest" && remaining === 0 ? "limited" : row.status, remaining,
      booking: { language:row.language,name: row.name, email: row.email, start: new Date(row.start_seconds * 1000).toISOString(), timeZone: row.time_zone, contactMethod:row.channel },
      contactEmail: env.MAIL_TO,
      ...(role === 'owner' && operation?.status === 'uncertain' ? {recovery:{operationId:operation.id,requestedStart:operation.desired_start ? new Date(operation.desired_start*1000).toISOString() : null}} : {}),    };
  }
  async function languageForBooking(env,bookingId){
    const db=await database(env),row=await db.prepare('SELECT l.language FROM managed_bookings b LEFT JOIN managed_booking_languages l ON l.managed_id=b.id WHERE b.booking_id=?1').bind(bookingId).first();
    return normalizeLanguage(row?.language);
  }
  async function current(env, reference) {
    if (!reference?.id) return true;
    const db = await database(env);
    const row = await db.prepare("SELECT status, version, operation_id FROM managed_bookings WHERE id = ?1").bind(reference.id).first();
    return !!row && row.version === reference.version && !row.operation_id && (reference.cancelled ? row.status !== "active" : row.status === "active");
  }
  async function rememberZoom(env, reference, zoomId) {
    if (!reference?.id || !zoomId) return;
    await env.ANALYTICS_DB.prepare("UPDATE managed_bookings SET zoom_id = ?1 WHERE id = ?2 AND version = ?3").bind(zoomId, reference.id, reference.version).run();
  }
  async function assertCanBook(env, email) {
    const db = await database(env);
    const pending = await db.prepare("SELECT id FROM booking_change_operations WHERE email_hash = ?1 AND status IN ('pending','uncertain') LIMIT 1").bind(await digest(email.trim().toLowerCase())).first();
    if (pending) fail("booking_in_progress", 409);
  }
  async function flush(env, operation) {
    if (!operation.notifications) return;
    await outbox.enqueue(env, JSON.parse(operation.notifications));
    await env.ANALYTICS_DB.prepare("UPDATE booking_change_operations SET notifications = NULL WHERE id = ?1").bind(operation.id).run();
  }
  async function result(env, operation) {
    if (operation.status === "complete") {
      try { await flush(env, operation); } catch { console.error("Booking change email queue deferred"); }
      return JSON.parse(operation.result);
    }
    if (operation.status === "failed") fail(operation.error_code || "service_unavailable", 409);
    return { ok: true, pending: true, operationId: operation.id, uncertain: operation.status === "uncertain" };
  }
  async function loadOperation(env, id) { return env.ANALYTICS_DB.prepare("SELECT * FROM booking_change_operations WHERE id = ?1").bind(id).first(); }
  async function hasChange(env,token,role,requestId){
    if(!tokenValid(token))return false;
    const db=await database(env),key=await digest(`${role}\n${await digest(token)}\n${requestId}`);
    return !!await db.prepare('SELECT id FROM booking_change_operations WHERE request_key=?1').bind(key).first();
  }
  async function recoverUncertain(env,id,{automatic=false,note=''}={}) {
    const db=await database(env),operation=await loadOperation(env,id);
    if(!operation||operation.status!=='uncertain')return false;
    const source=JSON.parse(operation.source),lastEnd=Math.max(source.end_seconds,(operation.desired_start||0)+BOOKING_MINUTES*60);
    // A provider POST with an unknown outcome is never replayed. Automatic recovery
    // waits until both appointments have passed and verifies there is no future event.
    if(automatic&&now()<lastEnd*1000+DAY)return false;
    if(!automatic&&(typeof note!=='string'||!note.trim()||note.length>2000))fail('booking_recovery_note_required',400);
    const lease=crypto.randomUUID(),claimed=await db.prepare("UPDATE booking_change_operations SET lease_id=?1,lease_until=?2 WHERE id=?3 AND status='uncertain' AND lease_until<=?4 RETURNING id").bind(lease,now()+300000,id,now()).first();
    if(!claimed)return false;
    try{
      const event=await scheduler.event(env,source.event_id,source.calendar_id);
      const future=event&&event.status!=='cancelled'&&(!Number.isSafeInteger(event.when?.end_time)||event.when.end_time>now()/1000);
      if(future||await scheduler.upcoming(env,{calendarId:source.calendar_id},source.email,Math.floor(now()/1000))){if(!automatic)fail('booking_recovery_events_remain',409);return false;}
      const resolution={at:now(),automatic,note:automatic?'Both appointment times passed; provider confirmed no future appointment.':note.trim()};
      await db.batch([
        db.prepare("UPDATE managed_bookings SET operation_id=NULL,status='cancelled_closed',version=version+1 WHERE id=?1 AND operation_id=?2 AND EXISTS(SELECT 1 FROM booking_change_operations WHERE id=?2 AND lease_id=?3)").bind(source.id,id,lease),
        db.prepare("UPDATE booking_change_operations SET status='failed',stage='resolved',error_code='booking_recovered',result=?1,updated_at=?2 WHERE id=?3 AND lease_id=?4 AND status='uncertain'").bind(JSON.stringify(resolution),now(),id,lease)
      ]);
      return true;
    }finally{await db.prepare('UPDATE booking_change_operations SET lease_id=NULL,lease_until=0,updated_at=?1 WHERE id=?2 AND lease_id=?3').bind(now(),id,lease).run();}
  }
  async function resolveUncertain(env,token,{operationId,note}) {
    const row=await authenticate(env,token,'owner',{recovery:true});
    if(row.operation_id!==operationId)fail('booking_changed',409);
    if(!await recoverUncertain(env,operationId,{note}))fail('booking_in_progress',409);
    return {ok:true,recovered:true};
  }
  async function process(env, id) {
    const db = await database(env);
    const lease = crypto.randomUUID();
    const claimed = await db.prepare("UPDATE booking_change_operations SET lease_id = ?1, lease_until = ?2 WHERE id = ?3 AND status = 'pending' AND lease_until <= ?4 RETURNING *").bind(lease,now()+300000,id,now()).all();
    let operation = claimed.results?.[0];
    if (!operation) return result(env, await loadOperation(env,id));
    let guard;
    const source = JSON.parse(operation.source);
    async function stage(name, replacement) {
      await db.prepare("UPDATE booking_change_operations SET stage = ?1, replacement = COALESCE(?2,replacement), updated_at = ?3 WHERE id = ?4 AND lease_id = ?5").bind(name,replacement ? JSON.stringify(replacement) : null,now(),id,lease).run();
      operation.stage = name;
      if (replacement) operation.replacement = JSON.stringify(replacement);
    }
    try {
      guard = await reserveBooking(env,source.email,Math.floor(now()/1000),{digest,fail});
      if (operation.stage === "creating") {

        await db.prepare("UPDATE booking_change_operations SET status = 'uncertain', error_code = 'booking_uncertain' WHERE id = ?1").bind(id).run();
        return {ok:true,pending:true,uncertain:true,operationId:id};
      }
      if (operation.stage === "ready") {
        const counter = await db.prepare("SELECT reschedules FROM booking_reschedule_counts WHERE email_hash=?1").bind(source.email_hash).first();
        if (operation.role === "guest" && (counter?.reschedules || 0) >= MAX_RESCHEDULES) fail("reschedule_limit",409);
        const oldEvent = source.status === "active" ? await scheduler.event(env,source.event_id,source.calendar_id) : null;
        source.zoom_id ||= zoomMeetingId(oldEvent);
        if (source.status === "active" && source.channel!=='whatsapp_audio' && !source.zoom_id) fail("zoom_cleanup_pending",503);
        if (oldEvent && oldEvent.status !== "cancelled" && oldEvent.when?.start_time !== source.start_seconds) fail("booking_changed",409);
        if(source.channel!=='whatsapp_audio')await zoom.preflight(env,source.status === "active" ? source.zoom_id : "");

        await db.prepare("UPDATE booking_change_operations SET source = ?1 WHERE id = ?2 AND lease_id = ?3").bind(JSON.stringify(source),id,lease).run();
        if (operation.kind === "reschedule") {
          await stage("creating");
          let replacement;
          try {
            replacement = await scheduler.book(env,operation.desired_start,{name:source.name,email:source.email,timezone:operation.desired_zone},{
              channel:source.channel,phone:source.phone,availabilityRange:source.availabilityRange,
              beforeCreate: source.status === "cancelled_invited" ? config => guard.check(scheduler,config) : undefined
            });
          } catch (error) {
            if (error.code === "booking_uncertain") {
              await db.prepare("UPDATE booking_change_operations SET status = 'uncertain', error_code = 'booking_uncertain' WHERE id = ?1").bind(id).run();
              return {ok:true,pending:true,uncertain:true,operationId:id};
            }
            await stage("ready");
            throw error;
          }
          await stage("replacement_created",replacement);
        } else await stage("replacement_created");
      }
      const replacement = operation.replacement ? JSON.parse(operation.replacement) : null;
      if (operation.stage === "replacement_created") {
        if (replacement && source.channel!=='whatsapp_audio') {
          const newEvent = await scheduler.event(env,replacement.booking.event_id,replacement.calendarId);
          const newZoom = zoomMeetingId(replacement.booking,newEvent);
          if (!newZoom || newZoom === source.zoom_id) fail("zoom_room_not_unique",503);
          replacement.zoomId = newZoom;
          await stage("replacement_created",replacement);
        }
        if (source.status === "active" && source.channel!=='whatsapp_audio') await zoom.remove(env,source.zoom_id);
        await stage("zoom_removed");
      }
      if (operation.stage === "zoom_removed") {
        if (source.status === "active") await scheduler.cancel(env,source.booking_id,operation.reason,source.event_id,source.calendar_id);
        await stage("old_removed");
      }
      if (operation.stage === "old_removed") {
        const links = await tokens(source.origin,undefined,undefined,source.language);
        const version = source.version + 1;
        const cancelled = operation.kind === "cancel";
        const status = cancelled ? operation.invite ? "cancelled_invited" : "cancelled_closed" : "active";
        const start = cancelled ? source.start_seconds : operation.desired_start;
        const end = start + BOOKING_MINUTES * 60;
        const zone = cancelled ? source.time_zone : operation.desired_zone;
        const next = { ...source, status, version, start_seconds:start, end_seconds:end, time_zone:zone,
          booking_id: replacement?.booking.booking_id || source.booking_id, event_id: replacement?.booking.event_id || source.event_id,
          calendar_id: replacement?.calendarId || source.calendar_id, zoom_id: replacement?.zoomId || null };
        const jobs = createJobs(env,{operation,source,next,replacement,links,cancelled});
        const response = {ok:true,bookingUid:next.booking_id,start:new Date(start*1000).toISOString(),timeZone:zone,contactMethod:source.channel||'video',confirmationEmailPending:true,cancelled};
        const statements = [db.prepare('INSERT INTO managed_booking_languages(managed_id,language) VALUES (?1,?2) ON CONFLICT(managed_id) DO UPDATE SET language=excluded.language').bind(source.id,normalizeLanguage(source.language)),db.prepare("UPDATE managed_bookings SET booking_id=?1,event_id=?2,calendar_id=?3,start_seconds=?4,end_seconds=?5,time_zone=?6,zoom_id=?7,status=?8,guest_token_hash=?9,owner_token_hash=?10,version=?11,operation_id=NULL,expires_at=?12 WHERE id=?13 AND operation_id=?14").bind(next.booking_id,next.event_id,next.calendar_id,start,end,zone,next.zoom_id,status,cancelled && !operation.invite ? source.guest_token_hash : links.guestHash,links.ownerHash,version,cancelled ? now()+30*DAY : end*1000,source.id,id)];
        if (cancelled && operation.invite) statements.push(db.prepare("UPDATE booking_reschedule_counts SET reschedules=0 WHERE email_hash=?1").bind(source.email_hash));
        else if (!cancelled && source.status === "active") statements.push(db.prepare("UPDATE booking_reschedule_counts SET reschedules=reschedules+1 WHERE email_hash=?1").bind(source.email_hash));
        statements.push(db.prepare("UPDATE booking_change_operations SET status='complete',result=?1,notifications=?2,updated_at=?3 WHERE id=?4 AND lease_id=?5").bind(JSON.stringify(response),JSON.stringify(jobs),now(),id,lease));
        await db.batch(statements);
        if(env.ONBOARDING_DB)try{
          const meetingUrl=cancelled?'':replacement?.booking.conferencing?.details?.url||replacement?.booking.location||'';
          await env.ONBOARDING_DB.prepare('UPDATE coaching_applicants SET appointment_at=?1,booking_state=?2,booking_reference=?3,meeting_url=?4,contact_outcome=\'\',updated_at=?5,time_zone=?7 WHERE managed_id=?6 AND deleted_at IS NULL').bind(start*1000,cancelled?'cancelled':'confirmed',next.booking_id,source.channel==='whatsapp_audio'?'':meetingUrl,now(),source.id,zone).run();
        }catch{console.error('Applicant call status update deferred');}
        if (cancelled) await guard.confirm({booking:{event_id:null},calendarId:source.calendar_id},0);
        else await guard.confirm(replacement,end);
        operation = await loadOperation(env,id);
        return result(env,operation);
      }
    } catch (error) {

      if (operation.stage === "ready") {
        await db.batch([
          db.prepare("UPDATE booking_change_operations SET status='failed',error_code=?1,updated_at=?2 WHERE id=?3").bind(error.code || "service_unavailable",now(),id),
          db.prepare("UPDATE managed_bookings SET operation_id=NULL WHERE id=?1 AND operation_id=?2").bind(source.id,id)
        ]);
        throw error;
      }
      console.error("Booking change cleanup deferred", operation.stage);
      return {ok:true,pending:true,operationId:id};
    } finally {
      if (guard) await guard.release(null,0);
      await db.prepare("UPDATE booking_change_operations SET lease_id=NULL,lease_until=0,updated_at=?1 WHERE id=?2 AND lease_id=?3").bind(now(),id,lease).run();
    }
  }
  async function change(env, token, role, body, requestId,adminRow=null) {
    if (!adminRow&&!tokenValid(token)) fail("invalid_booking_link",404);
    const db = await database(env);
    const tokenHash = adminRow?await digest("admin:"+adminRow.id):await digest(token);
    const requestKey = await digest(`${role}\n${tokenHash}\n${requestId}`);
    const inputHash = await digest(JSON.stringify({kind:role === "owner" ? "cancel" : "reschedule",start:body.start || "",timeZone:body.timeZone || "",reason:body.reason || "",invite:body.inviteToReschedule}));
    const previous = await db.prepare("SELECT * FROM booking_change_operations WHERE request_key=?1").bind(requestKey).first();
    if (previous) {
      if (previous.input_hash !== inputHash) fail("request_conflict",409);
      return previous.status === "pending" ? process(env,previous.id) : result(env,previous);
    }
    const row = adminRow||await authenticate(env,token,role);
    if(role==='guest'){row.language=normalizeLanguage(body.language,row.language);if(body.availabilityRange)row.availabilityRange=body.availabilityRange;}
    if (row.operation_id) fail("booking_in_progress",409);
    if (row.status === "cancelled_closed" || role === "owner" && row.status !== "active") fail("booking_closed",409);
    const counter = await db.prepare("SELECT reschedules FROM booking_reschedule_counts WHERE email_hash=?1").bind(row.email_hash).first();
    if (role === "guest" && (counter?.reschedules || 0) >= MAX_RESCHEDULES) fail("reschedule_limit",409);
    const invite = role === "owner" && typeof body.inviteToReschedule !== "undefined" ? body.inviteToReschedule : true;
    if (typeof invite !== "boolean") fail("invalid_request",400);
    if (role === "owner" && (typeof body.reason !== "undefined" && typeof body.reason !== "string" || (body.reason?.length || 0) > 2000)) fail("invalid_request",400);
    const reason = role === "owner" ? callCancellationMessage(body.reason) : "The guest selected a new time.";
    const desired = role === "guest" ? Date.parse(body.start) / 1000 : null;
    if (role === "guest" && (desired === row.start_seconds && row.status === "active")) fail("same_booking_time",409);
    const id = crypto.randomUUID();
    const inserted = await db.batch([
      db.prepare("INSERT INTO booking_change_operations (id,managed_id,email_hash,request_key,input_hash,token_hash,role,kind,source,desired_start,desired_zone,reason,invite,created_at,updated_at) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?14 FROM managed_bookings WHERE id=?2 AND operation_id IS NULL RETURNING id").bind(id,row.id,row.email_hash,requestKey,inputHash,tokenHash,role,role === "owner" ? "cancel" : "reschedule",JSON.stringify(row),desired,role === "guest" ? body.timeZone : null,reason,invite ? 1:0,now()),
      db.prepare("UPDATE managed_bookings SET operation_id=?1 WHERE id=?2 AND operation_id IS NULL AND EXISTS (SELECT 1 FROM booking_change_operations WHERE id=?1)").bind(id,row.id)
    ]);
    if (!inserted[0]?.results?.length) fail("booking_in_progress",409);
    return process(env,id);
  }
  async function poll(env, token, role, id) {
    if (!tokenValid(token) || typeof id !== "string" || id.length > 100) fail("invalid_booking_link",404);
    await database(env);
    const operation = await loadOperation(env,id);
    if (!operation || operation.role !== role || operation.token_hash !== await digest(token)) fail("invalid_booking_link",404);
    return operation.status === "pending" ? process(env,id) : result(env,operation);
  }
  async function retry(env) {
    const db = await database(env);
    const {results} = await db.prepare("SELECT id FROM booking_change_operations WHERE (status IN ('pending','uncertain') AND lease_until<=?1) OR (status='complete' AND notifications IS NOT NULL) ORDER BY updated_at LIMIT 2").bind(now()).all();
    for (const row of results) {
      const operation = await loadOperation(env,row.id);
      try { if (operation.status === "complete") await flush(env,operation); else if(operation.status==='uncertain'){await recoverUncertain(env,row.id,{automatic:true});await db.prepare("UPDATE booking_change_operations SET updated_at=?1 WHERE id=?2 AND status='uncertain'").bind(now(),row.id).run();}else await process(env,row.id); }
      catch { console.error("Booking change retry deferred"); }
    }
    await db.batch([
      db.prepare("DELETE FROM booking_change_operations WHERE status IN ('complete','failed') AND notifications IS NULL AND updated_at<?1").bind(now()-7*DAY),
      db.prepare("DELETE FROM managed_bookings WHERE expires_at<?1 AND operation_id IS NULL").bind(now()-30*DAY)
    ]);
    await db.batch([db.prepare('DELETE FROM managed_booking_contacts WHERE managed_id NOT IN (SELECT id FROM managed_bookings)'),db.prepare('DELETE FROM managed_booking_languages WHERE managed_id NOT IN (SELECT id FROM managed_bookings)')]);
  }
  async function adminCancel(env,body,owner){
   if(!owner)fail('unauthorised',401);if(typeof body.attempt!=='string'||!/^[a-f0-9-]{32,64}$/i.test(body.attempt))fail('invalid_request',400);
   const db=await database(env),row=await db.prepare('SELECT b.*,c.channel,c.phone FROM managed_bookings b LEFT JOIN managed_booking_contacts c ON c.managed_id=b.id WHERE b.id=?1').bind(body.managedId).first();
   if(!row)fail('booking_closed',404);const locale=await db.prepare('SELECT language FROM managed_booking_languages WHERE managed_id=?1').bind(row.id).first();row.language=normalizeLanguage(locale?.language);return change(env,'','owner',body,body.attempt,row);
  }
  return {adminCancel,register,view,languageForBooking,current,rememberZoom,assertCanBook,change,poll,retry,resolveUncertain,hasChange};
}
