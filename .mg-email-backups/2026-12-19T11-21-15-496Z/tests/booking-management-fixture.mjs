import {onboardingDatabase} from './identity-fixture.mjs';
import {verifiedBookingHandler} from './verified-booking-fixture.mjs';
import { createHandler } from "../server/worker.js";
import { EMAIL_TEMPLATES } from "../server/email-templates.js";
import { memoryD1 } from "./d1-helper.mjs";

const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
export const tokenFrom = value => new URLSearchParams(new URL(value).hash.slice(1)).get("token");
export function bookingFixture(initialNow=Date.parse("2026-11-30T12:00:00Z"),origin="https://coaching.example") {
  let time=initialNow, sequence=0, requestSequence=0;
  const events=new Map(),bookings=new Map(),rooms=new Map(),calls=[],emails=[];
  const options={};
  const env={
    PLUNK_API_KEY:"fake-plunk-test-key",MAIL_TO:"owner@example.com",NYLAS_API_KEY:"fake-nylas-test-key",NYLAS_API_REGION:"eu",NYLAS_GRANT_ID:"calendar-grant",NYLAS_CONFIGURATION_ID:"config-test",
    BOOKING_ADMIN_PASSWORD:"test-only-long-password",ZOOM_ACCOUNT_ID:"test-account",ZOOM_CLIENT_ID:"test-client",ZOOM_CLIENT_SECRET:"test-secret",
    ANALYTICS_DB:memoryD1(),ONBOARDING_DB:onboardingDatabase(),REQUEST_LIMITER:{limit:async()=>({success:true})},RECIPIENT_LIMITER:{limit:async()=>({success:true})}
  };
  async function fetch(url,input={}) {
    const parsed=new URL(url),path=parsed.pathname,method=input.method || "GET";
    const payload=input.body && input.headers?.["Content-Type"] === "application/x-www-form-urlencoded" ? Object.fromEntries(new URLSearchParams(input.body)) : input.body ? JSON.parse(input.body) : null;
    calls.push({url,path,method,payload,headers:input.headers});
    if(path==="/v1/send") {
      emails.push(payload);
      if(options.failMail) return json({},503);
      return json({success:true,data:{emails:[{status:"queued"}]}});
    }
    if(path==="/oauth/token") return options.zoomUnavailable ? json({},503) : options.badZoomAccess ? json({},401) : json({access_token:"fake-zoom-token",scope:options.zoomScopes ?? "meeting:read:meeting:admin meeting:delete:meeting:admin"});
    if(parsed.hostname==="api.zoom.us") {
      const id=path.split("/").at(-1);
      if(options.zoomUnknown) return json({code:200},404);
      if(!rooms.has(id)) return json({code:3001},404);
      if(method==="GET") return json(rooms.get(id));
      if(method==="DELETE") {
        if(options.failZoomDelete) return json({},503);
        rooms.delete(id);return new Response(null,{status:204});
      }
    }
    if(path==="/v3/scheduling/sessions") return json({data:{session_id:"fake-private-session"}});
    if(path.includes("/scheduling/configurations/")) return json({data:{
      requires_session_auth:true,
      participants:[{is_organizer:true,booking:{calendar_id:"calendar-test"}}],
      availability:{duration_minutes:25},
      event_booking:{booking_type:"booking",disable_emails:true,notify_participants:false,conferencing:{provider:"Zoom Meeting",autocreate:{conf_grant_id:"zoom-test",conf_settings:{settings:{use_pmi:options.usePmi || false}}}}}
    }});
    if(path==="/v3/scheduling/availability") {
      const start=Number(parsed.searchParams.get("start_time")),end=Number(parsed.searchParams.get("end_time"));
      const starts=[];
      for(let day=1;day<=32;day++) {
        const base=new Date(time);base.setUTCDate(base.getUTCDate()+day);base.setUTCHours(10,0,0,0);
        for(const hour of [0,2,4]) {
          const value=base.getTime()/1000+hour*3600;
          if(value>=start && value+1500<=end && ![...events.values()].some(e=>e.when.start_time===value)) starts.push({start_time:value,end_time:value+1500});
        }
      }
      return json({data:{time_slots:starts}});
    }
    if(path==="/v3/scheduling/bookings" && method==="POST") {
      options.onCreate?.();
      if(options.createGate) await options.createGate;
      if(options.failCreate || [...events.values()].some(e=>e.when.start_time===payload.start_time)) return json({},409);
      const n=++sequence,bookingId=`booking-${n}`,eventId=`event-${n}`,roomId=String(90000000000+n);
      const zoomUrl=`https://zoom.us/j/${roomId}?pwd=fake-test-passcode`;
      const conference={provider:"Zoom Meeting",details:{url:zoomUrl,meeting_code:roomId}};
      const event={id:eventId,status:"confirmed",participants:[{email:payload.guest.email,name:payload.guest.name}],when:{start_time:payload.start_time,end_time:payload.end_time},conferencing:conference};
      const booking={booking_id:bookingId,event_id:eventId,status:"booked",conferencing:conference,location:zoomUrl};
      events.set(eventId,event);bookings.set(bookingId,booking);rooms.set(roomId,{id:Number(roomId),type:2,settings:{use_pmi:false}});
      return options.uncertainCreate ? json({},503) : json({data:booking});
    }
    if(path.startsWith("/v3/scheduling/bookings/") && method==="DELETE") {
      if(options.failCalendarDelete) return json({},503);
      const id=path.split("/").at(-1),booking=bookings.get(id);
      if(!booking) return json({},404);
      events.delete(booking.event_id);bookings.delete(id);
      return options.lostCalendarDelete ? json({},503) : json({request_id:"test-request"});
    }
    if(path==="/v3/grants/calendar-grant/events") {
      if(method==='POST'){
        if(options.failCreate||[...events.values()].some(e=>e.when.start_time===payload.when.start_time))return json({},409);
        const event={...payload,id:'audio-event-'+(++sequence),status:'confirmed'};events.set(event.id,event);
        return options.uncertainCreate?json({},503):json({data:event});
      }
      const email=parsed.searchParams.get("attendees"),start=Number(parsed.searchParams.get("start")),end=Number(parsed.searchParams.get("end"));
      return json({data:[...events.values()].filter(e=>e.when.end_time>start && e.when.start_time<end && e.participants.some(p=>p.email.toLowerCase()===email))});
    }
    if(path.startsWith("/v3/grants/calendar-grant/events/")) {
      const id=path.split('/').at(-1);
      if(method==='DELETE'){if(options.failCalendarDelete)return json({},503);events.delete(id);return new Response(null,{status:204});}
      return events.has(id) ? json({data:events.get(id)}) : json({},404);
    }
    throw new Error(`Unexpected mock request ${method} ${url}`);
  }
  let handle=verifiedBookingHandler(createHandler({turnstileVerify:async()=>true,fetch,now:()=>time}),()=>time);
  function request(path,body,headers={}) {
    return new Request(`${origin}${path}`,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":`test-request-${++requestSequence}`,...headers},body:JSON.stringify(body)});
  }
  async function api(path,body,headers,context) {
    const response=await handle(request(path,body,headers),env,context);
    return {status:response.status,body:await response.json()};
  }
  async function book(email="client@example.com",days=1) {
    const start=new Date(time+days*86400000).toISOString();
    const result=await api("/api/book",{name:"Test Guest",email,message:"Test booking",website:"",start,timeZone:"Europe/Berlin"});
    if(result.status!==201) throw new Error(`Mock booking failed: ${JSON.stringify(result)}`);
    const guest=emails.findLast(e=>e.template===EMAIL_TEMPLATES.bookingConfirmation);
    const owner=emails.findLast(e=>e.template===EMAIL_TEMPLATES.bookingOwner);
    return {guestToken:tokenFrom(guest.data.rescheduleUrl.value),ownerToken:tokenFrom(owner.data.cancelUrl.value),start,result};
  }
  function newestLinks() {
    const guest=emails.findLast(e=>[EMAIL_TEMPLATES.bookingRescheduledGuest,EMAIL_TEMPLATES.bookingCancelledGuest].includes(e.template));
    const owner=emails.findLast(e=>e.template===EMAIL_TEMPLATES.bookingRescheduledOwner);
    return {guestToken:guest?.data.rescheduleUrl.value ? tokenFrom(guest.data.rescheduleUrl.value) : null,ownerToken:owner?.data.cancelUrl.value ? tokenFrom(owner.data.cancelUrl.value) : null};
  }
  return {env,fetch,options,events,bookings,rooms,calls,emails,request,api,book,newestLinks,get handle(){return handle;},get now(){return time;},setNow(value){time=value;},fresh(){handle=verifiedBookingHandler(createHandler({turnstileVerify:async()=>true,fetch,now:()=>time}),()=>time);},future(days=2){return {start:new Date(time+days*86400000).toISOString(),timeZone:"Europe/Berlin"};}};
}
