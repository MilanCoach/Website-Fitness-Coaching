import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bookingFixture,tokenFrom } from "./booking-management-fixture.mjs";
import { EMAIL_TEMPLATES } from "../server/email-templates.js";
import { DEFAULT_CANCELLATION_REASON,DEFAULT_CLOSED_CANCELLATION_REASON } from "../server/booking-management.js";

const guestPath="/api/booking/reschedule",ownerPath="/api/booking/cancel";
const ownerBody=(fixture,token,extra={})=>({token,password:fixture.env.BOOKING_ADMIN_PASSWORD,inviteToReschedule:true,...extra});
const count=f=>f.env.ANALYTICS_DB.sqlite.prepare("SELECT reschedules FROM booking_reschedule_counts").get().reschedules;
const bookingsCreated=f=>f.calls.filter(c=>c.path==="/v3/scheduling/bookings" && c.method==="POST").length;

test("booking management pages are standalone and a GET cannot change a booking",async()=>{
  const f=bookingFixture();
  for(const path of ["/call/reschedule","/call/cancel"]){
    const response=await f.handle(new Request(`https://coaching.example${path}`),f.env);
    assert.equal(response.status,200);assert.equal(response.headers.get("Referrer-Policy"),"no-referrer");
    assert.match(response.headers.get("Content-Security-Policy"),/frame-ancestors 'none'/);
    const html=await response.text();assert.doesNotMatch(html,/<header|<footer|assets\/site\.js/);assert.match(html,/confirmation-tick/);
    assert.equal((await f.handle(new Request(`https://coaching.example${path}`,{method:"HEAD"}),f.env)).status,200);
  }
  assert.equal((await f.handle(new Request("https://coaching.example/api/booking/cancel"),f.env)).status,405);
  assert.equal(f.calls.length,0);
});

test("confirmed bookings receive distinct strong management links with only hashes in booking storage",async()=>{
  const f=bookingFixture(),seed=await f.book();
  assert.match(seed.guestToken,/^[a-f0-9]{64}$/);assert.notEqual(seed.guestToken,seed.ownerToken);
  const row=f.env.ANALYTICS_DB.sqlite.prepare("SELECT * FROM managed_bookings").get();
  assert.notEqual(row.guest_token_hash,seed.guestToken);assert.notEqual(row.owner_token_hash,seed.ownerToken);
  assert.doesNotMatch(JSON.stringify(row),new RegExp(seed.guestToken));
  const guest=f.emails.find(e=>e.template===EMAIL_TEMPLATES.bookingConfirmation);
  assert.equal(guest.data.cancelUrl,undefined);assert.equal(guest.data.rescheduleUrl.persistent,false);
  assert.equal(new URL(guest.data.rescheduleUrl.value).origin,"https://coaching.example");
  assert.equal(new URL(guest.data.rescheduleUrl.value).search,"");
});

test("tokens, owner password and same-origin checks prevent unauthorized changes",async()=>{
  const f=bookingFixture(),seed=await f.book();const created=bookingsCreated(f);
  assert.equal((await f.api("/api/booking/manage",{token:"0".repeat(64)})).status,404);
  assert.equal((await f.api("/api/booking/admin",{token:seed.ownerToken,password:"incorrect"})).status,401);
  assert.equal((await f.api("/api/booking/admin",ownerBody(f,seed.guestToken))).status,404);
  assert.equal((await f.api(ownerPath,ownerBody(f,seed.ownerToken),{Origin:"https://attacker.example"})).status,403);
  assert.equal((await f.api(guestPath,{token:seed.ownerToken,...f.future()})).status,404);
  assert.equal(bookingsCreated(f),created);assert.equal(f.rooms.size,1);
});

test("rescheduling secures a replacement then deletes and verifies the old Zoom room and calendar event",async()=>{
  const f=bookingFixture(),seed=await f.book();
  const result=await f.api(guestPath,{token:seed.guestToken,...f.future(),email:"attacker@example.com"},{"Idempotency-Key":"reschedule-request-1"});
  assert.equal(result.status,200);assert.equal(result.body.pending,undefined);assert.equal(count(f),1);
  assert.equal(f.events.size,1);assert.equal(f.rooms.size,1);assert.equal(f.events.has("event-1"),false);assert.equal(f.rooms.has("90000000001"),false);
  assert.equal(f.events.get("event-2").participants[0].email,"client@example.com");
  const creates=f.calls.map((c,i)=>[c,i]).filter(([c])=>c.path==="/v3/scheduling/bookings" && c.method==="POST");
  const zoomDelete=f.calls.findIndex(c=>c.method==="DELETE" && c.path==="/v2/meetings/90000000001");
  const calendarDelete=f.calls.findIndex(c=>c.method==="DELETE" && c.path==="/v3/scheduling/bookings/booking-1");
  assert.ok(creates[1][1]<zoomDelete && zoomDelete<calendarDelete);
  const guest=f.emails.find(e=>e.template===EMAIL_TEMPLATES.bookingRescheduledGuest);
  assert.equal(guest.to,"client@example.com");assert.equal(guest.data.cancelUrl.value,"");assert.equal(guest.data.hasCancelUrl.value,false);
  assert.equal((await f.api("/api/booking/manage",{token:seed.guestToken})).status,404);
  assert.equal((await f.api("/api/booking/manage",{token:f.newestLinks().guestToken})).body.remaining,2);
  const replay=await f.api(guestPath,{token:seed.guestToken,...f.future(),email:"attacker@example.com"},{"Idempotency-Key":"reschedule-request-1"});
  assert.equal(replay.status,200);assert.equal(bookingsCreated(f),2);assert.equal(count(f),1);
  assert.equal((await f.api(guestPath,{token:seed.guestToken,...f.future(4)},{"Idempotency-Key":"reschedule-request-1"})).body.code,"request_conflict");
});

test("an unavailable replacement leaves the original booking and room intact and does not use a reschedule",async()=>{
  const f=bookingFixture(),seed=await f.book();f.options.failCreate=true;
  const result=await f.api(guestPath,{token:seed.guestToken,...f.future()});
  assert.equal(result.status,409);assert.equal(result.body.code,"slot_unavailable");assert.equal(count(f),0);assert.equal(f.events.has("event-1"),true);assert.equal(f.rooms.has("90000000001"),true);
  assert.equal((await f.api("/api/booking/manage",{token:seed.guestToken})).body.state,"active");
});

test("three successful changes exhaust the allowance and further requests cannot create meetings",async()=>{
  const f=bookingFixture(),seed=await f.book();let token=seed.guestToken;
  for(let index=0;index<3;index++){
    assert.equal((await f.api(guestPath,{token,...f.future(index+2)})).status,200);
    token=f.newestLinks().guestToken;
  }
  const view=await f.api("/api/booking/manage",{token});assert.equal(view.body.state,"limited");assert.equal(view.body.remaining,0);
  const calls=bookingsCreated(f);assert.equal((await f.api(guestPath,{token,...f.future(8)})).body.code,"reschedule_limit");assert.equal(bookingsCreated(f),calls);
  assert.equal(count(f),3);
});

test("owner cancellation resets the allowance and offers the same calendar flow without taking another reschedule",async()=>{
  const f=bookingFixture(),seed=await f.book();await f.api(guestPath,{token:seed.guestToken,...f.future()});
  const latest=f.newestLinks();assert.equal(count(f),1);
  const cancelled=await f.api(ownerPath,ownerBody(f,latest.ownerToken,{reason:""}));assert.equal(cancelled.status,200);assert.equal(f.events.size,0);assert.equal(f.rooms.size,0);assert.equal(count(f),0);
  const email=f.emails.findLast(e=>e.template===EMAIL_TEMPLATES.bookingCancelledGuest);assert.equal(email.data.reason.value,DEFAULT_CANCELLATION_REASON);assert.equal(email.data.inviteToReschedule.value,true);
  const invitedToken=tokenFrom(email.data.rescheduleUrl.value);assert.equal((await f.api("/api/booking/manage",{token:invitedToken})).body.state,"cancelled_invited");
  assert.equal((await f.api(guestPath,{token:invitedToken,...f.future(5)})).status,200);assert.equal(f.events.size,1);assert.equal(count(f),0);
});

test("cancellation without an invitation revokes the existing guest link and chooses a non-inviting default reason",async()=>{
  const f=bookingFixture(),seed=await f.book();
  assert.equal((await f.api(ownerPath,ownerBody(f,seed.ownerToken,{inviteToReschedule:false,reason:" "}))).status,200);
  const email=f.emails.findLast(e=>e.template===EMAIL_TEMPLATES.bookingCancelledGuest);
  assert.equal(email.data.inviteToReschedule.value,false);assert.equal(email.data.rescheduleUrl.value,"");assert.equal(email.data.reason.value,DEFAULT_CLOSED_CANCELLATION_REASON);
  assert.equal((await f.api("/api/booking/manage",{token:seed.guestToken})).body.state,"closed");
  assert.equal((await f.api(guestPath,{token:seed.guestToken,...f.future()})).body.code,"booking_closed");assert.equal(bookingsCreated(f),1);
});

test("the server defaults an omitted invitation choice to yes",async()=>{
  const f=bookingFixture(),seed=await f.book();
  const result=await f.api(ownerPath,{token:seed.ownerToken,password:f.env.BOOKING_ADMIN_PASSWORD});
  assert.equal(result.status,200);
  const email=f.emails.findLast(e=>e.template===EMAIL_TEMPLATES.bookingCancelledGuest);
  assert.equal(email.data.inviteToReschedule.value,true);
  assert.equal(email.data.reason.value,DEFAULT_CANCELLATION_REASON);
});

test("using a fresh booking and different email casing does not reset the three-change limit",async()=>{
  const f=bookingFixture(),seed=await f.book();let token=seed.guestToken;
  for(let index=0;index<3;index++) {
    assert.equal((await f.api(guestPath,{token,...f.future(index+2)})).status,200);
    token=f.newestLinks().guestToken;
  }
  f.setNow(f.now+8*86400000);f.fresh();
  const next=await f.book("CLIENT@example.com");
  assert.equal((await f.api("/api/booking/manage",{token:next.guestToken})).body.state,"limited");
  const before=bookingsCreated(f);
  assert.equal((await f.api(guestPath,{token:next.guestToken,...f.future(3)})).body.code,"reschedule_limit");
  assert.equal(bookingsCreated(f),before);
});

test("custom cancellation text is escaped and only the owner password can authorize cancellation",async()=>{
  const f=bookingFixture(),seed=await f.book();
  const value='<b>Unavailable & sorry</b>\n{{cancelUrl}}';
  assert.equal((await f.api(ownerPath,ownerBody(f,seed.ownerToken,{reason:value}))).status,200);
  const email=f.emails.findLast(e=>e.template===EMAIL_TEMPLATES.bookingCancelledGuest);
  assert.equal(email.data.reason.value,'&lt;b&gt;Unavailable &amp; sorry&lt;/b&gt;<br>&#123;&#123;cancelUrl&#125;&#125;');assert.equal(email.data.reason.persistent,false);
  assert.equal(JSON.stringify(email).includes(f.env.BOOKING_ADMIN_PASSWORD),false);
});

test("Zoom deletion failures keep progress durable and retry without creating or counting another meeting",async()=>{
  const f=bookingFixture(),seed=await f.book();f.options.failZoomDelete=true;
  const result=await f.api(guestPath,{token:seed.guestToken,...f.future()});assert.equal(result.status,202);assert.equal(result.body.pending,true);assert.equal(count(f),0);
  assert.equal(f.events.size,2);assert.equal(f.rooms.size,2);assert.equal(f.emails.some(e=>e.template===EMAIL_TEMPLATES.bookingRescheduledGuest),false);
  f.options.failZoomDelete=false;f.fresh();await f.handle.retryBookingChanges(f.env);await f.handle.retryEmails(f.env);
  assert.equal(f.events.size,1);assert.equal(f.rooms.size,1);assert.equal(bookingsCreated(f),2);assert.equal(count(f),1);
  assert.equal((await f.api("/api/booking/change-status",{token:seed.guestToken,role:"guest",operationId:result.body.operationId})).body.pending,undefined);
});

test("calendar cleanup is retried after Zoom deletion and a lost cancellation acknowledgement is verified",async()=>{
  const f=bookingFixture(),seed=await f.book();f.options.failCalendarDelete=true;
  const result=await f.api(guestPath,{token:seed.guestToken,...f.future()});assert.equal(result.status,202);assert.equal(f.rooms.size,1);assert.equal(f.events.size,2);
  f.options.failCalendarDelete=false;f.options.lostCalendarDelete=true;f.fresh();await f.handle.retryBookingChanges(f.env);
  assert.equal(f.events.size,1);assert.equal(bookingsCreated(f),2);assert.equal(count(f),1);
});

test("an uncertain provider creation never repeats the POST or deletes the old appointment",async()=>{
  const f=bookingFixture(),seed=await f.book();f.options.uncertainCreate=true;
  const id={"Idempotency-Key":"uncertain-request-1"};const payload={token:seed.guestToken,...f.future()};
  const result=await f.api(guestPath,payload,id);assert.equal(result.status,202);assert.equal(result.body.uncertain,true);
  await f.api(guestPath,payload,id);f.fresh();await f.handle.retryBookingChanges(f.env);
  assert.equal(bookingsCreated(f),2);assert.equal(count(f),0);assert.equal(f.events.has("event-1"),true);assert.equal(f.rooms.has("90000000001"),true);
  assert.equal((await f.api("/api/book",{name:"Test Guest",email:"CLIENT@example.com",message:"",website:"",...f.future(6)})).body.code,"booking_in_progress");
});

test('uncertain changes expire only after both dates and a provider check, without replaying creation',async()=>{
 const f=bookingFixture(),seed=await f.book();f.options.uncertainCreate=true;
 const result=await f.api(guestPath,{token:seed.guestToken,...f.future()});assert.equal(result.body.uncertain,true);
 const created=bookingsCreated(f);f.setNow(f.now+40*86400000);
 // A moved appointment still blocks recovery even after the original dates pass.
 f.events.get('event-2').when={start_time:f.now/1000+3600,end_time:f.now/1000+5100};
 await f.handle.retryBookingChanges(f.env);assert.equal((await f.env.ANALYTICS_DB.prepare('SELECT status FROM booking_change_operations').first()).status,'uncertain');
 f.events.clear();f.bookings.clear();f.options.uncertainCreate=false;f.fresh();await f.handle.retryBookingChanges(f.env);
 assert.equal((await f.env.ANALYTICS_DB.prepare('SELECT stage FROM booking_change_operations').first()).stage,'resolved');assert.equal(bookingsCreated(f),created);
 assert.equal((await f.api('/api/book',{name:'Test Guest',email:'client@example.com',message:'',website:'',...f.future(4)})).status,201);
});

test('password-protected owner recovery verifies provider state and preserves its resolution note',async()=>{
 const f=bookingFixture(),seed=await f.book();f.options.uncertainCreate=true;
 const result=await f.api(guestPath,{token:seed.guestToken,...f.future()}),body={token:seed.ownerToken,password:f.env.BOOKING_ADMIN_PASSWORD,recoveryResolution:true,operationId:result.body.operationId,note:'Checked Nylas and removed both meetings and Zoom rooms.'};
 assert.equal((await f.api('/api/booking/admin',{...body,password:'incorrect'})).status,401);
 const view=await f.api('/api/booking/admin',{token:seed.ownerToken,password:f.env.BOOKING_ADMIN_PASSWORD});assert.equal(view.body.recovery.operationId,result.body.operationId);
 assert.equal((await f.api('/api/booking/admin',body)).body.code,'booking_recovery_events_remain');
 f.events.clear();f.bookings.clear();f.rooms.clear();assert.equal((await f.api('/api/booking/admin',body)).body.recovered,true);
 const stored=await f.env.ANALYTICS_DB.prepare('SELECT result FROM booking_change_operations').first();assert.equal(JSON.parse(stored.result).note,body.note);assert.equal(bookingsCreated(f),2);
});

test("missing setup, inadequate Zoom scopes and shared rooms fail before changing either appointment",async()=>{
  for(const configure of [f=>delete f.env.ZOOM_CLIENT_SECRET,f=>f.options.zoomScopes="meeting:read:meeting:admin",f=>f.rooms.get("90000000001").type=3,f=>f.options.zoomUnknown=true]){
    const f=bookingFixture(),seed=await f.book();configure(f);
    assert.equal((await f.api(guestPath,{token:seed.guestToken,...f.future()})).status,503);
    assert.equal(bookingsCreated(f),1);assert.equal(f.events.size,1);assert.equal(f.rooms.size,1);
  }
  const f=bookingFixture(),seed=await f.book();delete f.env.BOOKING_ADMIN_PASSWORD;
  assert.equal((await f.api(ownerPath,{token:seed.ownerToken,password:"anything",inviteToReschedule:true})).body.code,"admin_setup_required");
});

test("Zoom setup failures have distinct safe error codes and never change the original call",async()=>{
  const cases=[
    ["zoom_credentials_missing",f=>delete f.env.ZOOM_CLIENT_SECRET],
    ["zoom_auth_failed",f=>{f.options.badZoomAccess=true;}],
    ["zoom_permissions_missing",f=>{f.options.zoomScopes="meeting:read:meeting:admin";}],
    ["zoom_provider_unavailable",f=>{f.options.zoomUnavailable=true;}]
  ];
  for(const [code,configure] of cases) {
    const f=bookingFixture(),seed=await f.book();configure(f);
    const result=await f.api(guestPath,{token:seed.guestToken,...f.future()});
    assert.equal(result.status,503);assert.deepEqual(result.body,{code});
    assert.equal(bookingsCreated(f),1);assert.equal(count(f),0);
    assert.equal(f.calls.some(call=>call.method==="DELETE"),false);
    assert.equal(f.events.size,1);assert.equal(f.rooms.size,1);
  }
});

test("adding the missing Zoom credentials lets the same email link reschedule successfully",async()=>{
  const f=bookingFixture(),seed=await f.book();const secret=f.env.ZOOM_CLIENT_SECRET;
  delete f.env.ZOOM_CLIENT_SECRET;
  assert.equal((await f.api(guestPath,{token:seed.guestToken,...f.future()})).body.code,"zoom_credentials_missing");
  f.env.ZOOM_CLIENT_SECRET=secret;
  assert.equal((await f.api(guestPath,{token:seed.guestToken,...f.future()})).status,200);
  assert.equal(count(f),1);assert.equal(f.events.size,1);assert.equal(f.rooms.size,1);
});

test("simultaneous changes cannot race the email allowance or create two replacements",async()=>{
  const f=bookingFixture(),seed=await f.book();let release;f.options.createGate=new Promise(resolve=>{release=resolve;});
  const first=f.api(guestPath,{token:seed.guestToken,...f.future()});
  for(let index=0;index<30 && !f.calls.some(c=>c.path==="/oauth/token");index++) await new Promise(resolve=>setImmediate(resolve));
  const second=await f.api(ownerPath,ownerBody(f,seed.ownerToken));assert.equal(second.status,409);assert.equal(second.body.code,"booking_in_progress");
  release();assert.equal((await first).status,200);assert.equal(bookingsCreated(f),2);assert.equal(count(f),1);
});

test("retired management versions discard queued messages immediately, including within the first minute",async()=>{
  const f=bookingFixture();f.options.failMail=true;const seed=await f.book();
  f.options.failMail=false;assert.equal((await f.api(guestPath,{token:seed.guestToken,...f.future()})).status,200);
  await f.handle.retryEmails(f.env);
  const rows=f.env.ANALYTICS_DB.sqlite.prepare("SELECT id,status FROM email_outbox WHERE id LIKE 'booking-confirmation:%'").all();

  f.setNow(f.now+61000);await f.handle.retryEmails(f.env);
  assert.equal(f.env.ANALYTICS_DB.sqlite.prepare("SELECT status FROM email_outbox WHERE id=?").get(rows[0].id).status,"discarded");
});

test("invalid times and password failures cannot bypass server validation or use a reschedule",async()=>{
  const f=bookingFixture(),seed=await f.book();
  for(const extra of [{start:"garbage",timeZone:"UTC"},{start:new Date(f.now-1000).toISOString(),timeZone:"UTC"},{...f.future(),timeZone:"Mars/Fake"}]) assert.equal((await f.api(guestPath,{token:seed.guestToken,...extra})).status,400);
  f.env.RECIPIENT_LIMITER.limit=async()=>({success:false});assert.equal((await f.api(ownerPath,{token:seed.ownerToken,password:"bad",inviteToReschedule:true})).status,429);
  assert.equal(count(f),0);assert.equal(bookingsCreated(f),1);
});

test("phone number uses a telephone link after privacy policy and stays out of the application footer",()=>{
  const site=readFileSync(new URL("../assets/site.js",import.meta.url),"utf8");
  assert.match(site,/Privacy policy<\/a>[\s\S]*?<a class="footer-phone" href="tel:\+4915204380224">\+49 1520 4380224<\/a>/);
  assert.doesNotMatch(site.match(/footer.innerHTML = `<nav class="application-footer-nav"[^`]+/)[0],/footer-phone|04380224/);
  assert.match(readFileSync(new URL("../legal-notice.html",import.meta.url),"utf8"),/Phone: <a href="tel:\+4915204380224">\+49 1520 4380224/);
});
