import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../server/worker.js';
import {createApplicants} from '../server/applicants.js';
import {createPlannerAuth} from '../server/planner-auth.js';
import {createWhatsAppVerification} from '../server/whatsapp-verification.js';
import {rateHash} from '../server/public-privacy.js';
import {hash,random} from '../server/onboarding-core.js';
import {bookingFixture} from './booking-management-fixture.mjs';
import {intakeFixture} from './onboarding-fixture.mjs';
import {serviceMessage} from '../server/booking-flow.js';

const origin='https://coaching.example',HOUR=3600000;
function fixture(){
  const f=bookingFixture();f.env.ONBOARDING_ORIGIN=origin;f.env.MAIL_FROM='info@milangrubor.com';
  const handle=createHandler({fetch:f.fetch,now:()=>f.now,turnstileVerify:async()=>true});
  const api=async(path,body,headers={})=>{const response=await handle(f.request(path,body,headers),f.env);return {status:response.status,body:await response.json()};};
  const details={name:'Alex Example',email:'alex@example.com',message:'I would like coaching.',website:'',timeZone:'America/New_York',contactMethod:'video'};
  const start=f.future(1).start;
  const hold=async(ownerToken=random(),value=start)=>api('/api/booking/hold',{ownerToken,start:value});
  const submit=async(held,body={},id=crypto.randomUUID())=>api('/api/book',{...details,start,...body,holdToken:held.body.holdToken},{'Idempotency-Key':id});
  const verifyToken=()=>f.emails.findLast(mail=>mail.subject==='Confirm your booking')?.body.match(/#token=([a-f0-9]{64})/)[1];
  return {...f,handle,api,details,start,hold,submit,verifyToken,get now(){return f.now;}};
}
test('a calendar click holds a slot immediately, excludes competitors, and expires after fifteen minutes',async()=>{
  const f=fixture(),owner=random(),[first,second]=await Promise.all([f.hold(owner),f.hold()]);
  assert.deepEqual([first.status,second.status].sort(),[200,409]);
  assert.equal(f.events.size,0);assert.equal(f.emails.length,0);
  const accepted=first.status===200?first:second;
  assert.equal(accepted.body.expiresAt,f.now+15*60000);
  assert.equal((await f.api('/api/book',{...f.details,start:f.start})).body.code,'slot_hold_required');
  f.setNow(f.now+15*60000+1);assert.equal((await f.hold()).status,200);
});
test('submission can claim the selection before its background hold finishes without creating duplicate holds',async()=>{
  const f=fixture(),ownerToken=random(),holdToken=random(),body={...f.details,start:f.start,ownerToken,holdToken};
  const [submitted,held]=await Promise.all([
    f.api('/api/book',body,{'Idempotency-Key':crypto.randomUUID()}),
    f.api('/api/booking/hold',{start:f.start,ownerToken,holdToken})
  ]);
  assert.equal(submitted.status,202,JSON.stringify(submitted));assert.equal(held.status,200,JSON.stringify(held));
  assert.equal(held.body.holdToken,holdToken);assert.equal(f.events.size,0);
  assert.equal((await f.env.ANALYTICS_DB.prepare('SELECT COUNT(*) AS n FROM public_slot_holds').first()).n,1);
  assert.equal((await f.hold()).status,409);
  assert.equal((await f.api('/api/booking/hold',{start:f.start,ownerToken:random(),holdToken})).status,409);
});
test('the verification summary is private and read-only and remains available after confirmation',async()=>{
  const f=fixture(),held=await f.hold();await f.submit(held,{contactMethod:'whatsapp_audio',phone:'+33612345678'});
  const token=f.verifyToken(),preview=await f.api('/api/booking/preview',{token});
  assert.equal(preview.status,200);assert.equal(preview.body.summary.email,f.details.email);assert.equal(preview.body.summary.phone,'+33612345678');assert.equal(preview.body.summary.timeZone,'America/New_York');assert.equal(preview.body.summary.contactMethod,'whatsapp_audio');
  assert.equal(f.events.size,0);assert.equal(f.emails.length,1);
  assert.equal((await f.api('/api/booking/preview',{token:random()})).status,410);
  const confirmed=await f.api('/api/booking/verify',{token});assert.equal(confirmed.status,201);
  const again=await f.api('/api/booking/preview',{token});assert.equal(again.body.confirmed,true);assert.deepEqual(again.body.summary,preview.body.summary);assert.equal(f.events.size,1);
});
test('the separate email change-time link prefills details and replaces the pending reservation atomically',async()=>{
  const f=fixture(),held=await f.hold();
  await f.submit(held,{salutation:'Mr.',phone:'+33612345678',contactMethod:'whatsapp_audio'});
  const verification=f.emails.find(mail=>mail.subject==='Confirm your booking'),token=f.verifyToken();
  const retry=verification.body.match(/#retry=([a-f0-9]{64})/)[1];assert.match(verification.body,/Choose another time/);
  const restored=await f.api('/api/booking/retry',{token:retry});assert.equal(restored.status,200);assert.equal(restored.body.details.name,f.details.name);assert.equal(restored.body.details.email,f.details.email);assert.equal(restored.body.details.message,f.details.message);assert.equal(restored.body.details.phone,'+33612345678');assert.equal(restored.body.details.salutation,'Mr.');assert.equal(restored.body.details.contactMethod,'whatsapp_audio');
  assert.equal((await f.hold()).status,409,'Reading the retry link keeps the original slot held');
  const next=f.future(2).start,nextHold=await f.hold(random(),next);
  const replaced=await f.submit(nextHold,{...restored.body.details,start:next,retryToken:retry});assert.equal(replaced.status,202,JSON.stringify(replaced));
  assert.equal((await f.api('/api/booking/verify',{token})).status,410);
  assert.equal((await f.api('/api/booking/retry',{token:retry})).status,410);
  assert.equal((await f.hold()).status,200,'The original slot is released after the replacement is secured');
  assert.equal((await f.env.ANALYTICS_DB.prepare("SELECT COUNT(*) AS n FROM public_slot_holds WHERE state='awaiting_email'").first()).n,1);
  assert.equal(f.events.size,0);
});
test('Plunk booking templates leave wording in Plunk and pass private fields only for the current email',()=>{
  const message=serviceMessage({MAIL_FROM:'coach@example.com',BOOKING_PLUNK_TEMPLATES:JSON.stringify({bookingVerification:'verification-template'})},{templateKey:'bookingVerification',to:'alex@example.com',subject:'Fallback subject',text:'Fallback text',url:'https://coaching.example/call/verify#token='+random(),secondaryUrl:'https://coaching.example/application.html#retry='+random(),data:{guestName:'<script>{{name}}</script>',hasMessage:false}});
  assert.equal(message.template,'verification-template');assert.equal(message.subject,undefined);assert.equal(message.body,undefined);
  for(const field of Object.values(message.data))assert.equal(field.persistent,false);
  assert.equal(message.data.hasSecondaryUrl.value,true);assert.equal(message.data.hasMessage.value,false);
  assert.match(message.data.guestName.value,/&lt;script&gt;&#123;/);assert.ok(!message.data.guestName.value.includes('<script>'));
});
test('booking submission reserves one hour, sends verification first, and creates exactly one event after confirmation',async()=>{
  const f=fixture(),held=await f.hold(),id=crypto.randomUUID();f.setNow(f.now+5*60000);
  const pending=await f.submit(held,{},id);assert.equal(pending.status,202);assert.equal(pending.body.emailVerificationRequired,true);assert.equal(pending.body.expiresAt,f.now+HOUR);
  assert.equal(f.events.size,0);assert.equal(f.emails.length,1);
  assert.equal((await f.submit(held,{},id)).status,202);assert.equal(f.emails.length,1);
  const row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_applicants').first();assert.equal(row.name,f.details.name);assert.equal(row.contact_method,'video');assert.equal(row.booking_state,'awaiting_email');
  assert.equal((await f.hold()).status,409);
  assert.equal((await f.api('/api/booking/verify',{token:random()})).status,410);
  const token=f.verifyToken(),confirmed=await f.api('/api/booking/verify',{token});
  assert.equal(confirmed.status,201,JSON.stringify(confirmed));assert.equal(confirmed.body.timeZone,'America/New_York');assert.equal(f.events.size,1);
  assert.equal((await f.api('/api/booking/verify',{token})).status,201);assert.equal(f.events.size,1);
  assert.equal(f.calls.filter(call=>call.path==='/v3/grants/calendar-grant/events'&&call.method==='POST').length,1);
  const applicant=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_applicants').first();assert.equal(applicant.booking_state,'confirmed');assert.ok(applicant.email_verified_at);assert.match(applicant.meeting_url,/zoom\.us/);
  const saved=await f.env.ANALYTICS_DB.prepare('SELECT * FROM public_slot_holds').first();assert.equal(saved.payload,null);assert.notEqual(saved.verify_hash,token);
});
test('an expired confirmation releases the slot, sends a private retry, and purges the prefill after forty-eight hours',async()=>{
  const f=fixture(),held=await f.hold();await f.submit(held);const token=f.verifyToken();
  f.setNow(f.now+HOUR+1);assert.equal((await f.api('/api/booking/verify',{token})).status,410);
  await f.handle.expirePendingBookings(f.env);await f.handle.retryEmails(f.env);
  const email=f.emails.find(mail=>mail.subject==='Your booking was not completed');assert.ok(email);const retry=email.body.match(/#retry=([a-f0-9]{64})/)[1];
  assert.ok(!email.body.includes('alex%40')&&!email.body.includes('name='));
  const prefill=await f.api('/api/booking/retry',{token:retry});assert.equal(prefill.status,200);assert.equal(prefill.body.details.email,f.details.email);
  assert.equal((await f.hold()).status,200);assert.equal(f.events.size,0);
  f.setNow(f.now+48*HOUR);await f.handle.expirePendingBookings(f.env);await createApplicants({now:()=>f.now}).cleanup(f.env);
  assert.equal((await f.api('/api/booking/retry',{token:retry})).status,410);
  assert.equal((await f.env.ANALYTICS_DB.prepare("SELECT COUNT(*) AS n FROM public_slot_holds WHERE payload IS NOT NULL").first()).n,0);
  assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM coaching_applicants').first()).n,0);
});
test('WhatsApp audio creates a calendar event without Zoom and reschedules through the shared availability',async()=>{
  const f=fixture(),held=await f.hold();await f.submit(held,{contactMethod:'whatsapp_audio',phone:'+33612345678'});
  const booked=await f.api('/api/booking/verify',{token:f.verifyToken()});assert.equal(booked.status,201,JSON.stringify(booked));
  assert.equal(f.events.size,1);assert.equal(f.rooms.size,0);
  const created=f.calls.find(call=>call.path==='/v3/grants/calendar-grant/events'&&call.method==='POST');assert.ok(created);assert.equal(created.payload.conferencing,undefined);assert.equal(created.payload.location,'WhatsApp');
  assert.equal(f.calls.filter(call=>call.path==='/v3/scheduling/bookings').length,0);
  const receipt=f.emails.find(mail=>mail.subject==='Your call with Milan is booked');assert.ok(receipt);assert.match(receipt.body,/I'll call you on WhatsApp/);
  const guest=receipt.body.match(/#token=([a-f0-9]{64})/)[1],next=f.future(2).start,nextHold=await f.hold(random(),next);
  const moved=await f.api('/api/booking/reschedule',{token:guest,start:next,timeZone:'Pacific/Auckland',holdToken:nextHold.body.holdToken});assert.equal(moved.status,200,JSON.stringify(moved));
  assert.equal(f.events.size,1);assert.equal(f.rooms.size,0);assert.ok(!f.calls.some(call=>new URL(call.url).hostname==='api.zoom.us'));
  const applicant=await f.env.ONBOARDING_DB.prepare('SELECT * FROM coaching_applicants').first();assert.equal(applicant.contact_method,'whatsapp_audio');assert.equal(applicant.whatsapp_phone,'+33612345678');
});
test('own business email addresses are rejected on every public form before any delivery or applicant entry',async()=>{
  const f=fixture();
  for(const path of ['/api/newsletter','/api/contact','/api/application','/api/book'])for(const email of ['info@milangrubor.com',' MILAN@MILANGRUBOR.COM ']){
    const result=await f.api(path,{...f.details,email,phone:'+33612345678',start:f.start});assert.equal(result.status,400);assert.equal(result.body.code,'sneaky');
  }
  assert.equal(f.emails.length,0);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM coaching_applicants').first()).n,0);
});
test('rate keys are keyed and rotate; honeypots retain nothing; duplicate hashes expire after twenty-four hours',async()=>{
  const f=fixture(),keys=[];f.env.REQUEST_LIMITER.limit=async input=>{keys.push(input.key);return {success:true};};f.env.RECIPIENT_LIMITER.limit=async input=>{keys.push(input.key);return {success:true};};
  const original=await rateHash(f.env,'request','198.51.100.10',f.now),next=await rateHash(f.env,'request','198.51.100.10',f.now+HOUR);assert.notEqual(original,next);assert.notEqual(original,await rateHash({...f.env,PUBLIC_ABUSE_SECRET:'another-secret'},'request','198.51.100.10',f.now));
  const id=crypto.randomUUID();assert.equal((await f.api('/api/contact',{...f.details,website:'bot'},{'CF-Connecting-IP':'198.51.100.10'})).status,202);assert.equal(f.emails.length,0);
  assert.equal((await f.api('/api/contact',f.details,{'Idempotency-Key':id,'CF-Connecting-IP':'198.51.100.10'})).status,202);
  assert.equal((await f.api('/api/contact',f.details,{'Idempotency-Key':id})).status,202);assert.equal(f.emails.length,2);
  assert.equal((await f.api('/api/contact',f.details)).body.code,'duplicate_message');
  const rows=(await f.env.ONBOARDING_DB.prepare('SELECT * FROM public_message_hashes').all()).results;assert.equal(rows.length,1);assert.ok(!JSON.stringify(rows).includes('alex@example.com'));assert.ok(keys.every(key=>/^[a-f0-9]{64}$/.test(key)));
  const before=f.emails.length;assert.equal((await f.api('/api/contact',{...f.details,message:'<script>alert(1)</script>'})).body.code,'message_filtered');assert.equal(f.emails.length,before);
  assert.ok(f.calls.every(call=>['next-api.useplunk.com'].includes(new URL(call.url).hostname)));
  f.setNow(f.now+24*HOUR);await f.handle.cleanupPublicPrivacy(f.env);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM public_message_hashes').first()).n,0);
});
test('signing needs a WhatsApp number; number verification and a separate requested code are mandatory for passkey setup',async()=>{
  const f=intakeFixture(),inv=await f.invite();const missing=f.contract(inv.token);delete missing.identity.phone;assert.equal((await f.api('submit',missing)).status,400);
  assert.equal((await f.api('submit',f.contract(inv.token))).status,201);
  const setup=f.emails.find(mail=>mail.subject==='Set up your coaching portal');assert.ok(setup);const token=setup.body.match(/#setup=([a-f0-9]{64})/)[1];
  const context=await f.api('client/setup-context',{setupToken:token});assert.equal(context.body.whatsappVerified,false);
  assert.equal((await f.api('client/request-setup-code',{setupToken:token})).body.code,'verified_whatsapp_required');
  const delivery=await f.api('admin/verify-whatsapp',{clientId:inv.invite.clientId},true);assert.equal(delivery.status,200);const phoneToken=new URLSearchParams(new URL(delivery.body.url).hash.slice(1)).get('token');
  const before=await f.env.ONBOARDING_DB.prepare('SELECT whatsapp_verified_at FROM coaching_clients WHERE id=?1').bind(inv.invite.clientId).first();assert.equal(before.whatsapp_verified_at,null);
  assert.equal((await f.api('whatsapp-verification-context',{token:phoneToken})).body.verified,false);
  assert.equal((await f.api('whatsapp-verification-confirm',{token:phoneToken})).status,200);
  assert.equal((await f.api('client/request-setup-code',{setupToken:token})).status,200);assert.equal(f.options.whatsapp,undefined);
  const enrolment=await f.env.ONBOARDING_DB.prepare('SELECT * FROM planner_enrolments WHERE client_id=?1').bind(inv.invite.clientId).first(),code=await f.api('admin/manual-setup-code',{id:enrolment.id},true);assert.equal(code.status,200);assert.match(code.body.message,/[A-F0-9]{5}-[A-F0-9]{5}/);
  assert.ok(!setup.body.includes('code is '));assert.equal((await f.api('client/request-setup-code',{setupToken:token})).body.code,'verification_rate_limited');
  const auth=createPlannerAuth({now:()=>f.now,webauthn:{generateRegistrationOptions:async()=>({challenge:'verified-test'})}}),raw=code.body.message.match(/code is ([A-F0-9-]+)/)[1];
  await assert.rejects(auth.registrationOptions(f.env,{setupToken:random(),setupCode:raw},origin),{code:'setup_invitation_unavailable'});
  await assert.rejects(auth.registrationOptions(f.env,{setupToken:token,setupCode:'00000-00000'},origin),{code:'setup_code_invalid'});
  assert.ok((await auth.registrationOptions(f.env,{setupToken:token,setupCode:raw},origin)).challengeId);
  await f.env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET whatsapp_phone=?1 WHERE id=?2').bind('+33622345678',inv.invite.clientId).run();
  await assert.rejects(auth.registrationOptions(f.env,{setupToken:token,setupCode:raw},origin),{code:'verified_whatsapp_required'});
});
test('applicants require reviewed contact details and an outcome; invitation may omit an unverified number',async()=>{
  const f=intakeFixture(),applicants=createApplicants({now:()=>f.now}),applicant=await applicants.receive(f.env,{name:'Alex Example',email:'alex@example.com',phone:'+33612345678',contactMethod:'whatsapp_messaging'},crypto.randomUUID());
  const invitation={applicantId:applicant.id,name:applicant.name,email:applicant.email,approve:true,startDate:'2026-12-25'};
  assert.equal((await f.api('admin/invite',invitation,true)).body.code,'applicant_checks_required');
  const review={id:applicant.id,name:applicant.name,email:applicant.email,phone:applicant.whatsapp_phone,contactMethod:'other',contactOther:'',appointmentAt:null,meetingUrl:'',nameChecked:true,emailChecked:true,contactOutcome:'happened',whatsappChecked:false};
  assert.equal((await f.api('admin/applicant-review',review,true)).body.code,'contact_other_required');review.contactOther='Telephone';assert.equal((await f.api('admin/applicant-review',review,true)).status,200);
  assert.equal((await f.api('admin/invite',{...invitation,phone:applicant.whatsapp_phone},true)).body.code,'verified_whatsapp_required');
  const sent=await f.api('admin/invite',invitation,true);assert.equal(sent.status,201);assert.equal(sent.body.clientId,applicant.client_id);
  assert.equal((await f.api('admin/applicant-review',review)).status,401);
});
test('an old or expired WhatsApp verification link cannot verify a changed phone number',async()=>{
  const f=intakeFixture(),applicants=createApplicants({now:()=>f.now}),row=await applicants.receive(f.env,{name:'Alex',email:'alex@example.com',phone:'+33612345678',contactMethod:'whatsapp_audio'},'application-number-check'),verify=createWhatsAppVerification({now:()=>f.now});
  const first=await verify.issue(f.env,row.client_id,origin),token=new URLSearchParams(new URL(first.url).hash.slice(1)).get('token');
  await f.env.ONBOARDING_DB.prepare('UPDATE coaching_applicants SET whatsapp_phone=?1 WHERE id=?2').bind('+33622345678',row.id).run();
  await assert.rejects(verify.confirm(f.env,token),{code:'verification_link_unavailable'});
  const second=await verify.issue(f.env,row.client_id,origin),next=new URLSearchParams(new URL(second.url).hash.slice(1)).get('token');f.setNow(f.now+24*HOUR);
  await assert.rejects(verify.confirm(f.env,next),{code:'verification_link_unavailable'});
  assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT whatsapp_verified_at FROM coaching_applicants WHERE id=?1').bind(row.id).first()).whatsapp_verified_at,null);
});
test('one email cannot submit two pending slots concurrently',async()=>{
  const f=fixture(),a=await f.hold(),b=await f.hold(random(),f.future(2).start);
  const results=await Promise.all([f.submit(a),f.submit(b,{start:f.future(2).start})]);
  assert.deepEqual(results.map(row=>row.status).sort(),[202,409]);
  assert.equal((await f.env.ANALYTICS_DB.prepare("SELECT COUNT(*) AS n FROM public_slot_holds WHERE state='awaiting_email'").first()).n,1);
  assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM coaching_applicants').first()).n,1);
});
test('holding and confirming audio preserve the calendar availability range',async()=>{
  const f=fixture(),rangeStart=f.start.slice(0,10)+'T00:00:00.000Z',rangeEnd=new Date(Date.parse(rangeStart)+86400000).toISOString();
  const held=await f.api('/api/booking/hold',{ownerToken:random(),start:f.start,rangeStart,rangeEnd});assert.equal(held.status,200);
  await f.submit(held,{contactMethod:'whatsapp_audio',phone:'+33612345678',availabilityRange:{start:0,end:1}});
  assert.equal((await f.api('/api/booking/verify',{token:f.verifyToken()})).status,201);
  const availability=f.calls.filter(call=>call.path==='/v3/scheduling/availability');assert.equal(availability.length,2);
  for(const call of availability){const url=new URL(call.url);assert.equal(Number(url.searchParams.get('start_time')),Date.parse(rangeStart)/1000);assert.equal(Number(url.searchParams.get('end_time')),Date.parse(rangeEnd)/1000);}
});
test('an uncertain provider write cannot create another meeting and is visible in the applicant dashboard',async()=>{
  const f=fixture(),held=await f.hold();await f.submit(held);f.options.uncertainCreate=true;
  const token=f.verifyToken(),first=await f.api('/api/booking/verify',{token});assert.equal(first.body.code,'booking_uncertain');assert.equal(f.events.size,1);
  assert.equal((await f.api('/api/booking/verify',{token})).body.code,'booking_uncertain');assert.equal(f.calls.filter(call=>call.path==='/v3/grants/calendar-grant/events'&&call.method==='POST').length,1);
  assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT booking_state FROM coaching_applicants').first()).booking_state,'uncertain');
});
test('setup codes expire after ten minutes and changing the registered email invalidates its setup invitation',async()=>{
  const f=intakeFixture(),inv=await f.invite();await f.api('submit',f.contract(inv.token));
  const setup=f.emails.find(mail=>mail.subject==='Set up your coaching portal'),token=setup.body.match(/#setup=([a-f0-9]{64})/)[1];
  await f.env.ONBOARDING_DB.prepare('UPDATE coaching_clients SET whatsapp_verified_at=?1,whatsapp_verified_phone=whatsapp_phone WHERE id=?2').bind(f.now,inv.invite.clientId).run();
  await f.api('client/request-setup-code',{setupToken:token});const row=await f.env.ONBOARDING_DB.prepare('SELECT * FROM planner_enrolments WHERE client_id=?1').bind(inv.invite.clientId).first(),auth=createPlannerAuth({now:()=>f.now});
  const delivery=await auth.manualSetupCode(f.env,row.id),code=delivery.message.match(/code is ([A-F0-9-]+)/)[1];
  f.setNow(f.now+10*60000);await assert.rejects(auth.registrationOptions(f.env,{setupToken:token,setupCode:code},origin),{code:'setup_code_expired'});
  await f.env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET email='changed@example.com' WHERE id=?1").bind(inv.invite.clientId).run();
  await assert.rejects(auth.setupContext(f.env,token),{code:'setup_invitation_unavailable'});
});
test('a failed portal-email queue write cannot leave an unreachable setup invitation behind',async t=>{
  t.mock.method(console,'error',()=>{});
  const f=intakeFixture(),inv=await f.invite();
  f.env.ONBOARDING_DB.sqlite.exec("CREATE TRIGGER reject_portal_mail BEFORE INSERT ON onboarding_mail WHEN NEW.id LIKE 'portal-setup-%' BEGIN SELECT RAISE(ABORT,'test queue failure'); END");
  assert.equal((await f.api('submit',f.contract(inv.token))).status,201);
  assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM planner_enrolments').first()).n,0);
  f.env.ONBOARDING_DB.sqlite.exec('DROP TRIGGER reject_portal_mail');await f.service.cleanup(f.env);
  assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT COUNT(*) AS n FROM planner_enrolments').first()).n,1);
  assert.equal(f.emails.filter(mail=>mail.subject==='Set up your coaching portal').length,1);
});
