import {normalizeLanguage} from '../assets/i18n/core.js';
import {EMAIL_TEMPLATES as LEGACY_TEMPLATE_IDS} from './email-templates.js';
import {formatMeetingTime} from './email-copy-data.js';
import {MAIL_COPY_VERSION} from './email-copy.js';
import {runClientNotifications} from './notification-scheduler.js';
import {verifyTurnstile,turnstileSettings} from './turnstile.js';
import "../assets/vendor/libphonenumber-max.js";

import "../assets/validation.js";

import { countRequest, pageRequestMetric } from "./analytics.js";

import { BOOKING_MINUTES, createScheduler, nylasConfigured, zoomJoinUrl } from "./nylas.js";

import { reserveBooking } from "./booking-limit.js";

import { createEmailOutbox, EMAIL_RETRY_WINDOW } from "./email-outbox.js";

import { templateMessage } from "./email.js";

import { createNewsletterConfirmations } from "./newsletter-confirmation.js";

import { newsletterConfirmationPage } from "./newsletter-page.js";

import { createBookingManagement } from "./booking-management.js";
import { createZoomCleanup, zoomMeetingId } from "./zoom-cleanup.js";
import { bookingManagementPage } from "./booking-page.js";
import { createOnboarding } from "./onboarding.js";
import { createApplicants } from './applicants.js';
import {createEnquiryInbox} from './enquiry-inbox.js';
import { createPublicPrivacy, rateHash, locallyFiltered } from './public-privacy.js';
import { createBookingFlow, serviceMessage } from './booking-flow.js';
import { bookingVerificationPage } from './booking-verification-page.js';

const V = globalThis.CoachValidation;

const DAY = 864e5;

const PLUNK_SEND_URL = "https://next-api.useplunk.com/v1/send";

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status: status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers
  }
});

class PublicError extends Error {
  constructor(code, status = 400, field) {
    super(code);
    this.code = code;
    this.status = status;
    this.field = field;
  }
}

const fail = (code, status, field) => {
  throw new PublicError(code, status, field);
};

const zoneIsValid = zone => {
  try {
    return typeof zone === "string" && zone.length < 100 && !!new Intl.DateTimeFormat("en", {
      timeZone: zone
    });
  } catch {
    return false;
  }
};

const dateValue = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) ? Date.parse(value) : NaN;

const clean = value => typeof value === "string" ? value.trim() : "";

function capabilities(env) {
  const plunkReady = !!env.PLUNK_API_KEY;
  const mailReady = plunkReady && V.email(env.MAIL_TO);
  return {
    contact: mailReady,
    newsletter: plunkReady && !!env.ANALYTICS_DB,
    calendar: mailReady && nylasConfigured(env) && !!env.ANALYTICS_DB,
    durationMinutes: BOOKING_MINUTES
  };
}

async function readBytes(request, maxBytes) {
  if (Number(request.headers.get("Content-Length")) > maxBytes) fail("invalid_request", 413);
  if (!request.body) fail("invalid_request", 400);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done: done, value: value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      fail("invalid_request", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  chunks.forEach(chunk => {
    bytes.set(chunk, offset);
    offset += chunk.length;
  });
  return bytes;
}

function parseBody(bytes) {
  try {
    const body = JSON.parse((new TextDecoder).decode(bytes));
    if (!body || typeof body !== "object" || Array.isArray(body)) fail("invalid_request", 400);
    return body;
  } catch {
    fail("invalid_request", 400);
  }
}

async function readBody(request) {
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) fail("invalid_request", 415);
  return parseBody(await readBytes(request, 8192));
}

async function digest(value) {
  return [ ...new Uint8Array(await crypto.subtle.digest("SHA-256", (new TextEncoder).encode(value))) ].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function appointmentTime(start,timeZone,language='en'){return formatMeetingTime(new Date(start).toISOString(),timeZone,'',language);}

function enquiryVariables(body) {
  return {
    name: clean(body.name),
    applicantEmail: clean(body.email),
    hasSalutation: !!clean(body.salutation),
    salutation: clean(body.salutation),
    hasMessage: !!clean(body.message),
    message: clean(body.message)
  };
}

export function createHandler({fetch: providerFetch = globalThis.fetch, now: now = () => Date.now(),turnstileVerify=verifyTurnstile,stripeFactory} = {}) {
  const onboarding = createOnboarding({fetch: providerFetch, now,turnstileVerify,stripeFactory,cancelCall:async(...args)=>{const result=await management.adminCancel(...args);await outbox.drain(args[0]).catch(()=>console.error("Call cancellation email deferred"));return result;}});
  const applicants = createApplicants({now}),enquiries=createEnquiryInbox({now,fail});
  const privacy = createPublicPrivacy({now, fail});
  async function rate(env, binding, key) {
    if (!env[binding]?.limit) fail("service_unavailable", 503);
    const result = await env[binding].limit({
      key: await rateHash(env, binding, key, now())
    });
    if (!result.success) fail("rate_limited", 429);
  }
  async function provider(url, options, timeout = 12e3) {
    try {
      const response = await providerFetch(url, {
        ...options,
        redirect: "manual",
        signal: AbortSignal.timeout(timeout)
      });
      let data;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      return {
        response: response,
        data: data
      };
    } catch (error) {
      const message = typeof error?.message === "string" ? error.message : "";
      let code = "provider_fetch_failed";
      if (error?.name === "TimeoutError" || error?.name === "AbortError") {
        code = "provider_timeout";
      } else if (/header|ByteString|ISO-8859|invalid character/i.test(message)) {
        code = "provider_invalid_headers";
      } else if (/illegal invocation|incorrect.*this/i.test(message)) {
        code = "provider_invalid_receiver";
      } else if (/AbortSignal|timeout.*not a function/i.test(message)) {
        code = "provider_timeout_setup_failed";
      } else if (/redirect/i.test(message)) {
        code = "provider_redirect_blocked";
      } else if (/dns|resolve|resolution|ENOTFOUND|EAI_AGAIN/i.test(message)) {
        code = "provider_dns_failed";
      } else if (/ssl|tls|certificate/i.test(message)) {
        code = "provider_tls_failed";
      } else if (/different request|outside.*request|request context/i.test(message)) {
        code = "provider_request_context_failed";
      }
      fail(code, 503);
    }
  }
  const newsletter = createNewsletterConfirmations({ provider, fail, now });
  const zoomCleanup = createZoomCleanup({ provider, fail });
  let management;
  const scheduler = createScheduler(async (...args) => {
    const path = new URL(args[0]).pathname;
    const stage = path === "/v3/scheduling/sessions" ? "session" : path === "/v3/scheduling/availability" ? "availability" : null;
    if (!stage) return provider(...args);
    let result;
    try {
      result = await provider(...args);
    } catch (error) {
      if (error instanceof PublicError) throw error;
      fail(`calendar_${stage}_connection_failed`, 503);
    }
    if (!result.response.ok) {
      fail(`calendar_${stage}_http_${result.response.status}`, 503);
    }
    if (stage === "session" && (typeof result.data?.data?.session_id !== "string" || !result.data.data.session_id)) {
      fail("calendar_session_invalid_response", 503);
    }
    const slots = result.data?.data?.time_slots;
    if (stage === "availability" && slots !== null && !Array.isArray(slots)) {
      fail("calendar_availability_invalid_response", 503);
    }
    return result;
  }, fail);
  async function preparePlunk(_env, message, requestId, purpose) {

    if(!message)return{suppressed:true,copyVersion:MAIL_COPY_VERSION};
    const body = JSON.stringify({...message,from:{email:_env.MAIL_FROM||'milan@milangrubor.com',name:_env.MAIL_FROM_NAME||'Milan Grubor'}});
    const stableBookingKey = purpose === "booking-confirmation" || purpose === "booking-owner";
    const key = `${purpose}-${requestId}${stableBookingKey ? "" : "-" + await digest(body)}`;
    return {
      body: body,
      copyVersion:MAIL_COPY_VERSION,
      key: key
    };
  }
  async function sendPreparedPlunk(env, {body: body, key: key,suppressed,copyVersion}, timeout, allowConfirmedDuplicate = false) {
    if(suppressed)return;
    if(copyVersion!==MAIL_COPY_VERSION){
      const legacy=JSON.parse(body),kind=Object.keys(LEGACY_TEMPLATE_IDS).find(k=>LEGACY_TEMPLATE_IDS[k]===legacy.template);
      if(kind){const decode=value=>typeof value==='string'?value.replace(/<br\s*\/?>/g,'\n').replace(/&(amp|lt|gt|quot|#39|#123|#125);/g,(_,name)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'",'#123':'{','#125':'}'}[name])):value;
       const data=Object.fromEntries(Object.entries(legacy.data||{}).map(([k,v])=>[k,decode(v&&typeof v==='object'&&'value'in v?v.value:v)])),reviewed=templateMessage(kind,{to:legacy.to,data},env);if(!reviewed)return;body=JSON.stringify({...reviewed,from:{email:env.MAIL_FROM||'milan@milangrubor.com',name:env.MAIL_FROM_NAME||'Milan Grubor'}});
      }else if(legacy.to===env.MAIL_TO){if(key.includes('cancelled')||key.includes('Cancelled'))return;body=JSON.stringify({...templateMessage(key.includes('enquiry')?'enquiryOwner':'bookingRescheduledOwner',{to:env.MAIL_TO,data:{}},env),from:{email:env.MAIL_FROM||'milan@milangrubor.com',name:env.MAIL_FROM_NAME||'Milan Grubor'}});}
    }
    const {response: response, data: data} = await provider(PLUNK_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.PLUNK_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key
      },
      body: body
    }, timeout);
    if (response.status === 409 && data?.error?.code === "IDEMPOTENCY_KEY_REUSED") {
      const previous = data.error.details?.originalStatusCode;
      if (allowConfirmedDuplicate && Number.isInteger(previous) && previous >= 200 && previous < 300) return;
      fail("delivery_uncertain", 409);
    }
    const delivery = data?.data?.emails?.[0];
    if (!response.ok || data?.success !== true || ![ "queued", "sent", "scheduled" ].includes(delivery?.status)) {
      fail("service_unavailable", 503);
    }
  }
  async function sendPlunk(env, message, requestId, purpose, timeout) {
    return sendPreparedPlunk(env, await preparePlunk(env, message, requestId, purpose), timeout, purpose.startsWith("booking-"));
  }
  async function mail(env, body, kind, requestId) {
    const isContact = kind === "contact";
    const email = clean(body.email);
    await sendPlunk(env, templateMessage("enquiryOwner", {
      to: env.MAIL_TO,
      reply: email,
      data: {
        ...enquiryVariables(body),
        applicationId:isContact?'':body.applicationId,
        enquiryId:isContact?body.enquiryId:'',
        isWhatsapp: !isContact,
        phone: isContact ? "" : V.phone(body.phone),
        hasGoals: !isContact && !!clean(body.goals),
        goals: isContact ? "" : clean(body.goals),
        hasObstacles: !isContact && !!clean(body.obstacles),
        obstacles: isContact ? "" : clean(body.obstacles)
      }
    },env), requestId, `${kind}-enquiry`);
    try {
      await sendPlunk(env, templateMessage("enquiryReceipt", {
        to: email,
        data: { language:normalizeLanguage(body.language),recipientName: clean(body.name),salutation:clean(body.salutation), isWhatsapp: !isContact }
      },env), requestId, `${kind}-receipt`);
      return true;
    } catch {
      return false;
    }
  }
  function videoMessage(_env, {email: email, name: name, start: start, timeZone: timeZone, zoomUrl: zoomUrl, language="en",salutation="",clientCancelUrl = "",rescheduleUrl = ""}, reminder = false) {
    return templateMessage(reminder ? "bookingReminder" : "bookingConfirmation", {
      to: email,
      data: {
        language:normalizeLanguage(language),recipientName: name,salutation,hasClientCancelUrl:!!clientCancelUrl,clientCancelUrl,hasDayBeforeReminder:!reminder,
        meetingTime: appointmentTime(start, timeZone,language),
        durationMinutes: BOOKING_MINUTES,
        hasZoomUrl: !!zoomUrl,
        zoomUrl: zoomUrl || "",
        hasRescheduleUrl: !!rescheduleUrl,
        rescheduleUrl
      }
    },_env);
  }
  async function videoEmail(env, guest, bookingId, reminder = false) {
    const key = reminder ? `${bookingId}-${guest.start}` : bookingId;
    await sendPlunk(env, videoMessage(env, guest, reminder), key, reminder ? "booking-reminder" : "booking-confirmation", reminder ? 5e3 : undefined);
  }
  function ownerMessage(env, body, start, booking, zoomUrl, cancelUrl = "") {
    return templateMessage("bookingOwner", {
      to: env.MAIL_TO,
      reply: clean(body.email),
      data: {
        ...enquiryVariables(body),
        applicationId:body.applicationId,
        meetingTime: appointmentTime(start, body.timeZone),
        bookingReference: booking.booking_id,
        hasZoomUrl: !!zoomUrl,
        zoomUrl: zoomUrl || "",
        hasCancelUrl: !!cancelUrl,
        cancelUrl
      }
    },env);
  }
  const outbox = createEmailOutbox({
    now: now,
    async deliver(env, job, save) {
      let payload = job.payload;
      if(job.id.startsWith('booking-verify:')){
        const hold=await env.ANALYTICS_DB.prepare('SELECT state,expires_at FROM public_slot_holds WHERE id=?1').bind(job.id.slice('booking-verify:'.length)).first();
        if(!hold||hold.state!=='awaiting_email'||hold.expires_at<=now())return 'discarded';
      }
      if(job.id.startsWith('booking-expired:')&&payload.applicationKey&&env.ONBOARDING_DB){
        const applicant=await env.ONBOARDING_DB.prepare('SELECT booking_state FROM coaching_applicants WHERE request_hash=?1').bind(await digest('applicant:'+payload.applicationKey)).first();
        if(!applicant||applicant.booking_state!=='expired')return 'discarded';
      }
      if (payload.managed && !await management.current(env, payload.managed)) return "discarded";
      const reference = payload.event;
      let event;
      if (reference?.id && (payload.kind === "reminder" || now() - job.created_at >= 6e4)) {
        event = await scheduler.event(env, reference.id, reference.calendarId);
        if (!event || event.status === "cancelled" || event.when?.start_time !== reference.startSeconds) return "discarded";
      }
      if (payload.serviceMessage) {
        if(!payload.wire){payload.wire=await preparePlunk(env,serviceMessage(env,payload.serviceMessage),job.id,'booking-service');await save(payload);}
        await sendPreparedPlunk(env,payload.wire,12000,true);
        return;
      }
      if (!payload.wire) {
        if (payload.message) {
          const definition = payload.message;
          if (definition.data.hasZoomUrl === false && reference?.id) {
            const meeting = await scheduler.event(env, reference.id, reference.calendarId);
            const url = zoomJoinUrl(meeting?.conferencing?.details?.url, meeting?.location, meeting?.description);
            definition.data.zoomUrl = url;
            definition.data.hasZoomUrl = !!url;
          }
          const wire = await preparePlunk(env, templateMessage(definition.template, definition,env), payload.operationId, payload.purpose);
          payload = { kind: payload.kind, wire, event: reference, managed: payload.managed };
          await save(payload);
        } else {
        const {details: details, start: start, booking: booking, kind: kind} = payload;
        let zoomUrl = zoomJoinUrl(booking.conferencing?.details?.url, booking.location, booking.description);
        if (!zoomUrl) {
          try {
            event ||= await scheduler.event(env, reference?.id, reference?.calendarId);
            zoomUrl = zoomJoinUrl(event?.conferencing?.details?.url, event?.location, event?.description);
          } catch {}
        }
        if (kind === "reminder" && !zoomUrl) fail("service_unavailable", 503);
        await management.rememberZoom(env, payload.managed, zoomMeetingId(booking,event));
        if(zoomUrl&&env.ONBOARDING_DB)try{await env.ONBOARDING_DB.prepare('UPDATE coaching_applicants SET meeting_url=?1 WHERE booking_reference=?2').bind(zoomUrl,booking.booking_id).run();}catch{}
        const message = kind === "confirmation" || kind === "reminder" ? videoMessage(env, {
          language:normalizeLanguage(details.language),
          email: details.email,
          name: details.name,salutation:details.salutation||"",
          start: start,
          timeZone: details.timeZone,
          zoomUrl: zoomUrl,
          clientCancelUrl: payload.managementLinks?.clientCancelUrl || "",
          rescheduleUrl: payload.managementLinks?.rescheduleUrl || ""
        }, kind === "reminder") : ownerMessage(env, details, start, booking, zoomUrl, payload.managementLinks?.cancelUrl || "");
        const wire = await preparePlunk(env, message, kind === "reminder" ? `${booking.booking_id}-${start}` : booking.booking_id, kind === "reminder" ? "booking-reminder" : kind === "confirmation" ? "booking-confirmation" : "booking-owner");
        payload = {
          kind: kind,
          wire: wire,
          event: reference,
          managed: payload.managed,
          zoomUrl: zoomUrl
        };
        await save(payload);
        }
      }
      await sendPreparedPlunk(env, payload.wire, payload.kind === "reminder" ? 5e3 : undefined, true);
    }
  });
  management = createBookingManagement({ scheduler, zoom: zoomCleanup, outbox, createJobs: changeEmailJobs, digest, fail, now });
  function changeEmailJobs(env, {operation, source, next, replacement, links, cancelled}) {
    if(source.channel==='whatsapp_audio'){
      return ['guest','owner'].map(role=>({id:'booking-change:'+operation.id+':'+role,expiresAt:cancelled?now()+EMAIL_RETRY_WINDOW:Math.min(now()+EMAIL_RETRY_WINDOW,next.end_seconds*1000),payload:{kind:'service',managed:{id:source.id,version:next.version,cancelled},serviceMessage:{templateKey:'audio'+(cancelled?'Cancelled':'Rescheduled')+(role==='guest'?'Guest':'Owner'),data:{language:normalizeLanguage(source.language),guestName:source.name,applicantEmail:source.email,bookingTime:appointmentTime(next.start_seconds*1000,next.time_zone,source.language),phone:source.phone||'',reason:operation.reason||'',hasReason:!!operation.reason},to:role==='guest'?source.email:env.MAIL_TO,subject:cancelled?'WhatsApp audio call cancelled':'WhatsApp audio call rescheduled',text:source.name+' · '+appointmentTime(next.start_seconds*1000,next.time_zone)+'\n'+(cancelled?operation.reason:'Milan will call '+source.phone+' on WhatsApp.'),url:role==='guest'?(!cancelled||operation.invite?links.rescheduleUrl:''):!cancelled?links.cancelUrl:'',action:role==='guest'?'Choose another time':'Manage this call'}}}));
    }
    const zoomUrl = zoomJoinUrl(replacement?.booking.conferencing?.details?.url, replacement?.booking.location, replacement?.booking.description);
    const data = {
      language:normalizeLanguage(source.language),recipientName: source.name, applicantEmail: source.email,
      meetingTime: appointmentTime(next.start_seconds * 1000, next.time_zone,source.language),
      previousMeetingTime: appointmentTime(source.start_seconds * 1000, source.time_zone,source.language),
      durationMinutes: BOOKING_MINUTES, bookingReference: next.booking_id,
      hasZoomUrl: !!zoomUrl, zoomUrl,
      reason: operation.reason, inviteToReschedule: !!operation.invite,
      hasRescheduleUrl: !cancelled || !!operation.invite,
      rescheduleUrl: !cancelled || operation.invite ? links.rescheduleUrl : "",
      hasCancelUrl: !cancelled, cancelUrl: cancelled ? "" : links.cancelUrl
    };
    const event = cancelled ? null : {id:next.event_id,calendarId:next.calendar_id,startSeconds:next.start_seconds};
    const jobs = ["guest", "owner"].map(role => ({
      id: `booking-change:${operation.id}:${role}`,
      expiresAt: cancelled ? now() + EMAIL_RETRY_WINDOW : Math.min(now() + EMAIL_RETRY_WINDOW, next.end_seconds * 1000),
      payload: {
        kind: "change", event, managed: {id:source.id,version:next.version,cancelled}, operationId:operation.id,
        purpose: `booking-${cancelled ? "cancelled" : "rescheduled"}-${role}`,
        message: {template:cancelled ? role === "guest" ? "bookingCancelledGuest" : "bookingCancelledOwner" : role === "guest" ? "bookingRescheduledGuest" : "bookingRescheduledOwner", to:role === "guest" ? source.email : env.MAIL_TO, ...(role === "owner" ? {reply:source.email} : {}), data: {...data,...(role === "guest" ? {hasCancelUrl:false,cancelUrl:""} : {})}}
      }
    }));
    if (!cancelled) jobs.push(...privateReminderJobs({name:source.name,email:source.email,timeZone:next.time_zone,language:source.language}, next.start_seconds * 1000, {booking:replacement.booking,calendarId:next.calendar_id}, {id:source.id,version:next.version,...links}));
    return jobs;
  }
  function resumeEmails(env, context) {
    if (env.ANALYTICS_DB && typeof context?.waitUntil === "function") {
      context.waitUntil(outbox.drain(env).catch(() => console.error("Booking email retries could not be processed")));
    }
  }
  async function finalizeBooking(env, body, origin, requestId, context,checkpoint={}) {
    const start=Date.parse(body.start),nowSeconds=Math.floor(now()/1000),end=start/1000+BOOKING_MINUTES*60;
    const guest={name:clean(body.name),email:clean(body.email),timezone:body.timeZone};
    const guard=checkpoint.created?null:await reserveBooking(env,guest.email,nowSeconds,{digest,fail});
    let result=checkpoint.created;
    if(!result)try{
      result=await scheduler.book(env,start/1000,guest,{channel:body.contactMethod,phone:body.phone,availabilityRange:body.availabilityRange,beforeCreate:async config=>{await management.assertCanBook(env,guest.email);await guard.check(scheduler,config);}});
      await guard.confirm(result,end);
      if(checkpoint.saveCreated)await checkpoint.saveCreated(result);
    }catch(error){await guard.release(error,end);throw error;}
    countRequest(env,context,'bookings_confirmed',now());
    let managed;try{managed=await management.register(env,body,start,result,origin);}catch{console.error('Booking management links could not be saved');}
    const meetingUrl=body.contactMethod==='whatsapp_audio'?'':zoomJoinUrl(result.booking.conferencing?.details?.url,result.booking.location,result.booking.description);
    let applicant;try{applicant=await applicants.booked(env,requestId,{...body,meetingUrl},{...result,managedId:managed?.id});}catch{console.error('Applicant booking details need reconciliation');}
    let jobs;
    if(body.contactMethod==='whatsapp_audio'){
      const time=appointmentTime(start,body.timeZone,body.language),phone=V.phone(body.phone);
      jobs=[
        {id:'booking-confirmation:'+result.booking.booking_id,expiresAt:start+BOOKING_MINUTES*60000,payload:{kind:'service',serviceMessage:{templateKey:'whatsappAudioGuest',data:{language:normalizeLanguage(body.language),guestName:guest.name,bookingTime:time,phone},to:guest.email,subject:'Your WhatsApp audio call is booked',text:'Hello '+guest.name+',\nYour 25-minute call is confirmed for '+time+'. Milan will call you on WhatsApp at '+phone+'.',url:managed?.rescheduleUrl,action:'Reschedule my call'}}},
        {id:'booking-owner:'+result.booking.booking_id,expiresAt:start+BOOKING_MINUTES*60000,payload:{kind:'service',serviceMessage:{templateKey:'whatsappAudioOwner',data:{applicationId:applicant?.deleted_at?null:applicant?.id,guestName:guest.name,applicantEmail:guest.email,bookingTime:time,phone,message:body.message||'',hasMessage:!!body.message},to:env.MAIL_TO,subject:'WhatsApp audio call booked',text:guest.name+' ('+guest.email+')\n'+time+'\nCall them on WhatsApp: '+phone+(body.message?'\n'+body.message:''),url:managed?.cancelUrl,action:'Manage this call'}}}
      ];
    }else jobs=[...bookingEmailJobs({...body,applicationId:applicant?.deleted_at?null:applicant?.id},start,result,managed),...privateReminderJobs(body,start,result,managed)];
    if(body.contactMethod==='whatsapp_audio'&&managed)jobs=jobs.map(job=>({...job,payload:{...job.payload,managed:{id:managed.id,version:managed.version},event:{id:result.booking.event_id,calendarId:result.calendarId,startSeconds:start/1000}}}));
    try{
      if(checkpoint.saveNotifications)await checkpoint.saveNotifications(jobs);
      await outbox.enqueue(env,jobs);
      if(checkpoint.saveNotifications)await checkpoint.saveNotifications(null);
    }catch{
      console.error('Booking email storage deferred; attempting direct delivery');
      if(body.contactMethod==='whatsapp_audio')await Promise.allSettled(jobs.map(job=>sendPlunk(env,serviceMessage(env,job.payload.serviceMessage),job.id,'booking-service')));
      else await bookingEmails(env,body,start,result,managed);
      return {ok:true,bookingUid:result.booking.booking_id,start:body.start,timeZone:body.timeZone,contactMethod:body.contactMethod||'video',confirmationEmailPending:true};
    }
    const work=outbox.drain(env,{only:jobs.map(job=>job.id)}).catch(()=>console.error('Booking email work deferred'));
    if(context?.waitUntil)context.waitUntil(work);else await work;
    const response={ok:true,bookingUid:result.booking.booking_id,start:body.start,timeZone:body.timeZone,contactMethod:body.contactMethod||'video'};
    if(context?.waitUntil)return {...response,confirmationEmailPending:true};
    const status=await outbox.status(env,jobs[0].id),confirmationEmail=status?.status==='accepted';
    let saved;try{saved=JSON.parse(status?.payload||'null');}catch{}
    return {...response,confirmationEmail,...(!confirmationEmail?{contactEmail:env.MAIL_TO,zoomUrl:saved?.zoomUrl||''}:{})};
  }
  const bookingFlow=createBookingFlow({now,fail,scheduler,finalize:finalizeBooking,enqueue:(env,jobs)=>outbox.enqueue(env,jobs),applicants});
  function bookingEmailJobs(body, start, {booking: booking, calendarId: calendarId}, managed) {
    const event = {
      id: booking.event_id,
      calendarId: calendarId,
      startSeconds: start / 1e3
    };
    const base = {
      start: start,
      booking: {
        booking_id: booking.booking_id,
        location: zoomJoinUrl(booking.location, booking.description)
      },
      event: event
    };
    if (managed) {
      base.managed = {id:managed.id,version:managed.version};
      base.managementLinks = {rescheduleUrl:managed.rescheduleUrl,cancelUrl:managed.cancelUrl};
    }
    const details = {
      language:normalizeLanguage(body.language),
      name: clean(body.name),
      email: clean(body.email),
      timeZone: body.timeZone
    };
    const expiresAt = Math.min(now() + EMAIL_RETRY_WINDOW, start + BOOKING_MINUTES * 6e4);
    return [ {
      id: `booking-confirmation:${booking.booking_id}`,
      expiresAt: expiresAt,
      payload: {
        ...base,
        kind: "confirmation",
        details: details
      }
    }, {
      id: `booking-owner:${booking.booking_id}`,
      expiresAt: expiresAt,
      payload: {
        ...base,
        kind: "owner",
        details: {
          ...details,
          applicationId:body.applicationId,
          salutation: clean(body.salutation),
          message: clean(body.message)
        }
      }
    } ];
  }
  function privateReminderJobs(body, start, result, managed) {
    const notBefore = start - 24 * 60 * 60 * 1000;
    if (!result.booking.booking_id.startsWith("call_") || notBefore <= now()) return [];
    const confirmation = bookingEmailJobs(body, start, result, managed)[0];
    return [{
      ...confirmation,
      id: `booking-reminder:${result.booking.booking_id}-${start}`,
      notBefore,
      expiresAt: start,
      payload: {...confirmation.payload, kind: "reminder"}
    }];
  }
  async function bookingEmails(env, body, start, {booking: booking, calendarId: calendarId}, managed) {
    let zoomUrl = zoomJoinUrl(booking.location, booking.description);
    if (!zoomUrl) {
      try {
        const event = await scheduler.event(env, booking.event_id, calendarId);
        zoomUrl = zoomJoinUrl(event?.conferencing?.details?.url, event?.location, event?.description);
      } catch {}
    }
    const guest = {
      language:normalizeLanguage(body.language),
      email: clean(body.email),
      name: clean(body.name),
      start: start,
      timeZone: body.timeZone,
      zoomUrl: zoomUrl,
      rescheduleUrl: managed?.rescheduleUrl || ""
    };
    const [confirmation, owner] = await Promise.allSettled([ videoEmail(env, guest, booking.booking_id), sendPlunk(env, ownerMessage(env, body, start, booking, zoomUrl, managed?.cancelUrl || ""), booking.booking_id, "booking-owner") ]);
    if (confirmation.status === "rejected") console.error("Booking confirmation email could not be queued");
    if (owner.status === "rejected") console.error("Booking owner email could not be queued");
    const confirmationEmail = confirmation.status === "fulfilled";
    return {
      confirmationEmail: confirmationEmail,
      ...!confirmationEmail ? {
        contactEmail: env.MAIL_TO,
        zoomUrl: zoomUrl
      } : {}
    };
  }
  async function bookingReminder(request, env, context) {
    if (request.method === "GET") {
      const challenge = new URL(request.url).searchParams.get("challenge");
      if (!challenge || challenge.length > 512 || /[\x00-\x1F\x7F]/.test(challenge)) fail("invalid_request", 400);
      return new Response(challenge, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    if (request.method !== "POST") fail("invalid_request", 405);
    if (!env.NYLAS_WEBHOOK_SECRET || !capabilities(env).calendar) fail("service_unavailable", 503);
    const signature = request.headers.get("x-nylas-signature");
    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) fail("invalid_request", 401);
    const bytes = await readBytes(request, 65536);
    const key = await crypto.subtle.importKey("raw", (new TextEncoder).encode(env.NYLAS_WEBHOOK_SECRET), {
      name: "HMAC",
      hash: "SHA-256"
    }, false, [ "verify" ]);
    const signatureBytes = Uint8Array.from(signature.match(/../g), byte => parseInt(byte, 16));
    if (!await crypto.subtle.verify("HMAC", key, signatureBytes, bytes)) fail("invalid_request", 401);
    const notification = parseBody(bytes);
    const payload = notification.data?.object;
    const info = payload?.booking_info;
    if (notification.type !== "booking.reminder" || notification.data?.grant_id !== env.NYLAS_GRANT_ID || payload?.configuration_id !== env.NYLAS_CONFIGURATION_ID || info?.is_group_event === true) return json({
      ok: true
    });
    const start = info?.start_time * 1e3;
    if (!Number.isSafeInteger(start) || start <= now()) return json({
      ok: true
    });
    const guestList = info.participants?.filter(person => V.email(person.email) && person.email.toLowerCase() !== info.organizer_email?.toLowerCase());
    if (!V.email(info.organizer_email) || guestList?.length !== 1 || typeof payload.booking_id !== "string") fail("invalid_request", 400);
    const [guest] = guestList;
    const event = await scheduler.event(env, info.event_id, info.organizer_calendar_id, 4e3);
    if (!event || event.status === "cancelled" || event.when?.start_time !== info.start_time) return json({
      ok: true
    });
    const zoomUrl = zoomJoinUrl(event.conferencing?.details?.url, event.location, event.description, info.location);
    if (!zoomUrl) fail("service_unavailable", 503);
    const timeZone = zoneIsValid(info.guest_timezone) ? info.guest_timezone : "Europe/Berlin";
    const reminderId = `booking-reminder:${payload.booking_id}-${start}`;
    const wire = await preparePlunk(env, videoMessage(env, {
      language:await management.languageForBooking(env,payload.booking_id),
      email: guest.email,
      name: clean(guest.name),
      start: start,
      timeZone: timeZone,
      zoomUrl: zoomUrl
    }, true), `${payload.booking_id}-${start}`, "booking-reminder");
    await outbox.enqueue(env, [ {
      id: reminderId,
      expiresAt: Math.min(now() + EMAIL_RETRY_WINDOW, start),
      payload: {
        kind: "reminder",
        wire: wire,
        event: {
          id: info.event_id,
          calendarId: info.organizer_calendar_id,
          startSeconds: info.start_time
        },
        zoomUrl: zoomUrl
      }
    } ]);
    const work = outbox.drain(env, {
      only: [ reminderId ]
    });
    if (typeof context?.waitUntil === "function") context.waitUntil(work.catch(() => console.error("Booking reminder submission deferred"))); else await work;
    return json({
      ok: true
    });
  }
  async function verifyOwnerPassword(request, env, password) {
    if (typeof env.BOOKING_ADMIN_PASSWORD !== "string" || env.BOOKING_ADMIN_PASSWORD.length < 16) fail("admin_setup_required",503);
    const supplied = typeof password === "string" && password.length <= 256 ? password : "";
    const a = await digest(supplied), b = await digest(env.BOOKING_ADMIN_PASSWORD);
    let difference = 0;
    for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
    if (difference) {
      await rate(env,"RECIPIENT_LIMITER",`booking-admin:${request.headers.get("CF-Connecting-IP") || "local"}`);
      fail("incorrect_password",401);
    }
  }
  async function manageRequest(request, env, path, body, context) {
    if (!capabilities(env).calendar) fail("service_unavailable",503);
    const role = path === "/api/booking/admin" || path === "/api/booking/cancel" || path === "/api/booking/change-status" && body.role === "owner" ? "owner" : "guest";
    if (role === "owner") await verifyOwnerPassword(request,env,body.password);
    if(path==='/api/booking/admin'&&body.recoveryResolution===true)return json(await management.resolveUncertain(env,body.token,body));
    if (["/api/booking/manage","/api/booking/admin"].includes(path)) return json(await management.view(env,body.token,role));
    if (path === "/api/booking/change-status") {
      const progress = await management.poll(env,body.token,role,body.operationId);
      if (!progress.pending) {
        const emails = outbox.drain(env);
        if (typeof context?.waitUntil === "function") context.waitUntil(emails.catch(() => console.error("Booking change email submission deferred")));
        else await emails;
      }
      return json(progress,progress.pending ? 202 : 200);
    }
    const requestId = request.headers.get("Idempotency-Key");
    if (!requestId || !/^[A-Za-z0-9-]{8,100}$/.test(requestId)) fail("invalid_request",400);
    if (role === "guest") {
      const start = dateValue(body.start);
      if (!Number.isFinite(start) || start % 1000 !== 0 || start <= now() || start > now()+366*DAY || !zoneIsValid(body.timeZone)) fail("invalid_request",400);
    }
    const response = role==='guest'&&!await management.hasChange(env,body.token,role,requestId)?await bookingFlow.change(env,body,()=>management.change(env,body.token,role,body,requestId)):await management.change(env,body.token,role,body,requestId);
    if (!response.pending) {
      const emails = outbox.drain(env);
      if (typeof context?.waitUntil === "function") context.waitUntil(emails.catch(() => console.error("Booking change email submission deferred")));
      else await emails;
    }
    return json(response,response.pending ? 202 : 200);
  }
  const handle = async function handle(request, env = {}, context) {
    const url = new URL(request.url);
    if(url.pathname==='/api/security-config'&&request.method==='GET')return json(turnstileSettings(env,url.origin));
    if (url.pathname.startsWith("/assets/onboarding/templates/")) return new Response("Not found", {status:404});
    if (['/client','/client/','/admin','/admin/','/check-in','/check-in/','/billing','/billing/','/cancel','/cancel/','/terms','/terms/'].includes(url.pathname) || url.pathname.startsWith('/onboarding') || url.pathname.startsWith('/api/onboarding')) return onboarding.route(request, env, context);
    if (["/newsletter/confirm", "/newsletter/confirm/"].includes(url.pathname)) {
      if (!["GET", "HEAD"].includes(request.method)) return json({ code: "invalid_request" }, 405);
      return newsletterConfirmationPage(request.method);
    }
    if(['/call/verify','/call/verify/'].includes(url.pathname)){
      if(!['GET','HEAD'].includes(request.method))return json({code:'invalid_request'},405);
      return bookingVerificationPage(request.method);
    }
    if (["/call/reschedule","/call/reschedule/","/call/cancel","/call/cancel/"].includes(url.pathname)) {
      if (!["GET","HEAD"].includes(request.method)) return json({code:"invalid_request"},405);
      return bookingManagementPage(url.pathname.startsWith("/call/cancel") ? "owner" : "guest",request.method);
    }
    const count = metric => countRequest(env, context, metric, now());
    if (!url.pathname.startsWith("/api/")) {
      let response = env.ASSETS ? await env.ASSETS.fetch(request) : new Response("Not found", {
        status: 404
      });
      if (request.method === "GET" && response.ok && /^\/legal-notice(?:\.html|\/)?$/.test(url.pathname) && response.headers.get("Content-Type")?.includes("text/html")) {
        const escape = value => String(value || "").replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
        const address = [env.COACH_STREET, env.COACH_POSTCODE_CITY].filter(Boolean).map(escape).join("<br>");
        const html = (await response.text()).replace('<span data-business-address></span>', address ? '<span data-business-address>' + address + '</span>' : '');
        const headers = new Headers(response.headers);
        headers.delete("Content-Length");
        headers.delete("ETag");
        headers.set("Cache-Control", "no-store");
        response = new Response(html, {status: response.status, headers});
      }
      const metric = pageRequestMetric(request, response);
      count(metric);
      if (metric) resumeEmails(env, context);
      return response;
    }
    try {
      const path = url.pathname;
      if (path === "/api/status" && request.method === "GET") {
        resumeEmails(env, context);
        const validId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(value);
        return json({
          ...capabilities(env),
          checks: {
            NYLAS_API_KEY: !!env.NYLAS_API_KEY,
            NYLAS_API_REGION: [ "eu", "us" ].includes(env.NYLAS_API_REGION),
            NYLAS_GRANT_ID: validId(env.NYLAS_GRANT_ID),
            NYLAS_CONFIGURATION_ID: validId(env.NYLAS_CONFIGURATION_ID)
          }
        });
      }
      if (path === "/api/nylas/reminders") return await bookingReminder(request, env, context);
      const isAvailability = path === "/api/availability";
      const isFlow = ['/api/booking/hold','/api/booking/release-hold','/api/booking/verify','/api/booking/preview','/api/booking/retry'].includes(path);
      const isManagement = ["/api/booking/manage","/api/booking/admin","/api/booking/reschedule","/api/booking/cancel","/api/booking/change-status"].includes(path);
      if (!isAvailability && !isManagement && !isFlow && ![ "/api/contact", "/api/application", "/api/newsletter", "/api/newsletter/confirm", "/api/book" ].includes(path)) fail("not_found", 404);
      if (request.method !== (isAvailability ? "GET" : "POST")) fail("invalid_request", 405);
      if (!isAvailability && request.headers.get("Origin") !== url.origin) fail("invalid_request", 403);
      await rate(env, "REQUEST_LIMITER", `${path}:${request.headers.get("CF-Connecting-IP") || "local"}`);
      const status = capabilities(env);
      if (isAvailability) {
        if (!status.calendar) fail("service_unavailable", 503);
        const start = url.searchParams.get("start"), end = url.searchParams.get("end"), timeZone = url.searchParams.get("timeZone");
        const a = dateValue(start), b = dateValue(end);
        if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a || b - a > 35 * DAY || a < now() - 32 * DAY || b > now() + 370 * DAY || !zoneIsValid(timeZone)) fail("invalid_request", 400);
        count("calendar_availability_requests");
        const rangeStart=Math.max(Math.ceil(a/1000),Math.ceil(now()/1000)),rangeEnd=Math.floor(b/1000);
        const starts = await scheduler.availability(env,rangeStart,rangeEnd);
        const slots = (await bookingFlow.visible(env,starts,url.searchParams.get('holdToken'))).map(start => new Date(start * 1e3).toISOString());
        return json({
          slots: slots,
          timeZone: timeZone,
          durationMinutes: status.durationMinutes,
          windowStart:new Date(rangeStart*1000).toISOString(),windowEnd:new Date(rangeEnd*1000).toISOString()
        });
      }
      const body = await readBody(request);
      if(body.language!==undefined){if(typeof body.language!=='string')fail('invalid_request',400,'language');body.language=normalizeLanguage(body.language);}
      if(isFlow){
        if(!status.calendar)fail('service_unavailable',503);
        if(path==='/api/booking/hold'){
          try{await turnstileVerify(request,env,body.turnstileToken,'booking',providerFetch);}catch(error){fail(error.code||'turnstile_verification_failed',error.status||400);}
          return json(await bookingFlow.hold(env,body));
        }
        if(path==='/api/booking/release-hold')return json(await bookingFlow.release(env,body));
        if(path==='/api/booking/retry')return json(await bookingFlow.retry(env,body.token));
        if(path==='/api/booking/preview')return json(await bookingFlow.preview(env,body.token));
        const began=performance.now(),verified=await bookingFlow.verify(env,body.token,url.origin,context);
        return json(verified,201,{'Server-Timing':'booking_total;dur='+(performance.now()-began).toFixed(1)});
      }
      if(isManagement&&path==="/api/booking/reschedule"){try{await turnstileVerify(request,env,body.turnstileToken,"booking",providerFetch);}catch(error){fail(error.code||"turnstile_verification_failed",error.status||400);}}
      if (isManagement) return await manageRequest(request,env,path,body,context);
      if (path === "/api/newsletter/confirm") {
        if (!status.newsletter) fail("service_unavailable", 503);
        await newsletter.confirm(env, body.token);
        return json({ ok: true });
      }
      if (typeof body.website !== "undefined" && typeof body.website !== "string") fail("invalid_request", 400);
      if (body.website) return json({
        ok: true
      }, 202);
      if (!V.email(body.email)) fail("invalid_email", 400, "email");
      if(V.blockedEmail(body.email))fail('sneaky',400,'email');
      await rate(env, "RECIPIENT_LIMITER", `${path}:${body.email.trim().toLowerCase()}`);
      const requestId = request.headers.get("Idempotency-Key");
      if (!requestId || !/^[A-Za-z0-9-]{8,100}$/.test(requestId)) fail("invalid_request", 400);
      if (path === "/api/newsletter") {
        if (!status.newsletter) fail("service_unavailable", 503);
        const confirmation = await newsletter.issue(env, clean(body.email), url.origin, requestId);
        if (confirmation) {
          await sendPlunk(env, templateMessage("newsletterConfirmation", {
            to: clean(body.email), data: { language:normalizeLanguage(body.language),confirmationUrl: confirmation.confirmationUrl }
          }), requestId, "newsletter-confirmation");
          try { await newsletter.markSent(env, confirmation.tokenHash); }
          catch { console.error("Newsletter confirmation delivery state could not be saved"); }
        }
        return json({
          ok: true
        }, 202);
      }
      const validation = V.validateDetails(body, path === "/api/contact" ? "contact" : path === "/api/application" ? "whatsapp" : "application");
      if (validation) fail(validation.code, 400, validation.field);
      if(locallyFiltered(body))fail('message_filtered',400);
      if(path==="/api/book"||path==="/api/application"){try{await turnstileVerify(request,env,body.turnstileToken,"booking",providerFetch);}catch(error){fail(error.code||"turnstile_verification_failed",error.status||400);}}
      if (path !== "/api/book") {
        if (!status.contact) fail("service_unavailable", 503);
        const claim=await privacy.claim(env,path,body,requestId);
        if(claim.result)return json(claim.result,202);
        let confirmationEmail;
        try{
          if(path==='/api/application'){
            body.phone=V.phone(body.phone);body.contactMethod='whatsapp_messaging';
            const applicant=await applicants.receive(env,body,requestId);body.applicationId=applicant.deleted_at?null:applicant.id;
          }
          if(path==='/api/contact'){const enquiry=await enquiries.receive(env,body,requestId);if(enquiry.deleted_at){const result={ok:true,confirmationEmail:false};await claim.complete(result);return json(result,202);}body.enquiryId=enquiry.id;}
          confirmationEmail=await mail(env, body, path === "/api/contact" ? "contact" : "whatsapp", requestId);
        }catch(error){await claim.release();throw error;}
        if (path === "/api/application") count("whatsapp_requests_successful");
        const result={
          ok: true,
          confirmationEmail: confirmationEmail
        };
        await claim.complete(result);
        return json(result,202);
      }
      if (!status.calendar) fail("service_unavailable", 503);
      const start = dateValue(body.start);
      if (!Number.isFinite(start) || start % 1e3 !== 0 || start <= now() || start > now() + 366 * DAY || !zoneIsValid(body.timeZone)) fail("invalid_request", 400);
      if(body.contactMethod!==undefined&&!['video','whatsapp_audio'].includes(body.contactMethod))fail('invalid_request',400);
      if(body.contactMethod==='whatsapp_audio'&&!V.phone(body.phone))fail('invalid_phone',400,'phone');
      body.phone=body.phone?V.phone(body.phone):null;
      count("booking_attempts_valid");
      const pending=await bookingFlow.pending(env,body,requestId,url.origin);
      resumeEmails(env,context);
      if(!context?.waitUntil)await outbox.drain(env);
      return json(pending,202);
    } catch (error) {
      return json({
        code: error instanceof PublicError ? error.code : "service_unavailable",
        ...error instanceof PublicError && error.field ? {
          field: error.field
        } : {}
      }, error instanceof PublicError ? error.status : 503);
    }
  };
  handle.retryEmails = env => outbox.drain(env, {
    rounds: 2
  });
  handle.expireNewsletterConfirmations = env => newsletter.cleanup(env);
  handle.retryBookingChanges = env => management.retry(env);
  handle.cleanupOnboarding = env => onboarding.cleanup(env);
  handle.expirePendingBookings = env => bookingFlow.expire(env,env.ONBOARDING_ORIGIN);
  handle.cleanupPublicPrivacy = env => privacy.cleanup(env);
  return handle;
}

const handler = createHandler();

export default {
  fetch: handler,
  async scheduled(_controller, env) {
    await runClientNotifications(env).catch(error=>console.error('client_notifications_failed',error.code||error.name));
    await handler.expirePendingBookings(env);
    await handler.cleanupPublicPrivacy(env);
    await handler.cleanupOnboarding(env);
    await handler.retryBookingChanges(env);
    await handler.retryEmails(env);
    await handler.expireNewsletterConfirmations(env);
  }
};
