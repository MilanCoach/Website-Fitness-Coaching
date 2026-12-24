import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingFixture,isBookingMail} from './booking-management-fixture.mjs';
import {EMAIL_TEMPLATES} from '../server/email-templates.js';
import {createScheduler} from '../server/nylas.js';
import '../assets/calendar-export.js';

const DAY=86400000;
const creates=f=>f.calls.filter(call=>call.path==='/v3/grants/calendar-grant/events'&&call.method==='POST');
const reminders=f=>f.emails.filter(mail=>isBookingMail(mail,EMAIL_TEMPLATES.bookingReminder));

test('video booking blocks the organizer calendar without inviting the client, and retains the existing ICS export',async()=>{
  const f=bookingFixture(),seed=await f.book();
  assert.equal(creates(f).length,1);
  assert.equal(f.calls.some(call=>call.path==='/v3/scheduling/bookings'),false);
  const request=creates(f)[0],event=[...f.events.values()][0];
  assert.equal(request.payload.participants,undefined);
  assert.equal(new URL(request.url).searchParams.get('notify_participants'),'false');
  assert.equal(event.busy,true);
  assert.deepEqual(event.participants,[]);
  assert.equal(f.rooms.size,1);
  assert.ok(f.emails.some(mail=>mail.to==='client@example.com'&&isBookingMail(mail,EMAIL_TEMPLATES.bookingConfirmation)));
  const ics=CoachCalendarExport.createFile({bookingUid:seed.result.body.bookingUid,start:seed.start});
  assert.match(ics,/METHOD:PUBLISH\r\n/);
  assert.doesNotMatch(ics,/ATTENDEE:|ORGANIZER:/);
});

test('WhatsApp audio also creates an organizer-only event and sends the site confirmation',async()=>{
  const f=bookingFixture();
  const response=await f.api('/api/book',{name:'Audio Client',email:'audio@example.com',message:'',website:'',...f.future(),contactMethod:'whatsapp_audio',phone:'+33612345678'});
  assert.equal(response.status,201);
  const [request]=creates(f);
  assert.equal(request.payload.participants,undefined);
  assert.equal(request.payload.busy,true);
  assert.equal(request.payload.location,'WhatsApp');
  assert.equal(request.payload.conferencing,undefined);
  assert.equal(f.events.size,1);
  assert.equal(f.rooms.size,0);
  assert.ok(f.emails.some(mail=>mail.to==='audio@example.com'));
});

test('clearing local booking guards cannot bypass the one-upcoming-call limit for a private event',async()=>{
  const f=bookingFixture();await f.book();
  await f.env.ANALYTICS_DB.prepare('DELETE FROM booking_guards').run();
  f.fresh();
  const result=await f.api('/api/book',{name:'Test Guest',email:'CLIENT@example.com',message:'',website:'',...f.future(4)});
  assert.equal(result.status,409);
  assert.equal(result.body.code,'booking_exists');
  assert.equal(creates(f).length,1);
});

test('private video reminders wait until the day before, survive a fresh worker, and are sent once by the site',async()=>{
  const f=bookingFixture(),seed=await f.book('client@example.com',20),due=Date.parse(seed.start)-DAY;
  assert.equal(reminders(f).length,0);
  f.setNow(due-1);f.fresh();await f.handle.retryEmails(f.env);
  assert.equal(reminders(f).length,0);
  f.setNow(due);f.fresh();await f.handle.retryEmails(f.env);
  assert.equal(reminders(f).length,1);
  assert.equal(reminders(f)[0].to,'client@example.com');
  assert.ok(JSON.stringify(reminders(f)[0]).includes('https://zoom.us/j/90000000001'));
  f.fresh();await f.handle.retryEmails(f.env);
  assert.equal(reminders(f).length,1);
});

test('rescheduling discards the old reminder and sends the replacement at its own due time',async()=>{
  const f=bookingFixture(),seed=await f.book('client@example.com',3),oldDue=Date.parse(seed.start)-DAY,next=f.future(6);
  const moved=await f.api('/api/booking/reschedule',{token:seed.guestToken,...next});
  assert.equal(moved.status,200);
  f.setNow(oldDue);f.fresh();await f.handle.retryEmails(f.env);
  assert.equal(reminders(f).length,0);
  f.setNow(Date.parse(next.start)-DAY);f.fresh();await f.handle.retryEmails(f.env);
  assert.equal(reminders(f).length,1);
  assert.ok(JSON.stringify(reminders(f)[0]).includes('https://zoom.us/j/90000000002'));
  assert.equal(f.events.size,1);
});

test('cancellation discards a pending reminder and releases the organizer calendar',async()=>{
  const f=bookingFixture(),seed=await f.book('client@example.com',3);
  const result=await f.api('/api/booking/cancel',{token:seed.ownerToken,password:f.env.BOOKING_ADMIN_PASSWORD,reason:'I need to move the call.',inviteToReschedule:false});
  assert.equal(result.status,200);
  assert.equal(f.events.size,0);
  f.setNow(Date.parse(seed.start)-DAY);f.fresh();await f.handle.retryEmails(f.env);
  assert.equal(reminders(f).length,0);
});

test('existing Scheduler bookings still use their original cancellation API',async()=>{
  const calls=[],env={NYLAS_API_KEY:'test',NYLAS_API_REGION:'eu',NYLAS_GRANT_ID:'grant',NYLAS_CONFIGURATION_ID:'configuration'};
  const scheduler=createScheduler(async(url,options)=>{
    const path=new URL(url).pathname;calls.push({path,method:options.method});
    const data=path.endsWith('/sessions')?{data:{session_id:'private-session'}}:{};
    return {response:new Response(null,{status:path.includes('/events/')?404:200}),data};
  },(code,status)=>{throw Object.assign(new Error(code),{code,status});});
  await scheduler.cancel(env,'legacy-booking','Cancelled by owner','legacy-event','calendar');
  assert.ok(calls.some(call=>call.path==='/v3/scheduling/bookings/legacy-booking'&&call.method==='DELETE'));
  assert.equal(calls.some(call=>call.path.includes('/events/')&&call.method==='DELETE'),false);
});
