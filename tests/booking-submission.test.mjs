import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createHandler} from '../server/worker.js';
import {memoryD1} from './d1-helper.mjs';
import {onboardingDatabase} from './identity-fixture.mjs';
import {probeBookingService} from './booking-smoke-helpers.mjs';

const source = file => readFile(new URL('../' + file,import.meta.url),'utf8');
const markup = await source('application.html');
const scripts = await Promise.all(['assets/vendor/libphonenumber-max.js','assets/validation.js','assets/api-client.js','assets/turnstile.js','assets/calendar.js','assets/public/calendar-strip.js','assets/public/introduction.js'].map(source));
const stamp = Date.parse('2030-01-05T12:00:00Z'), origin = 'https://coaching.example';
async function until(predicate, message) {
  const deadline = Date.now() + 4000;
  while (!predicate() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve,5));
  assert.ok(predicate(),message);
}

function fixture({missingCalendar = false, templated = false} = {}) {
  const dom = new JSDOM(markup,{url:origin + '/application?lang=en',runScripts:'outside-only',pretendToBeVisual:true});
  const w = dom.window, calls = [], mail = [], minted = new Set(), redeemed = new Set(), widgets = [];
  const env = {
    PLUNK_API_KEY:'local-test-plunk-key',MAIL_TO:'owner@example.test',MAIL_FROM:'coach@example.test',
    NYLAS_API_KEY:'local-test-nylas-key',NYLAS_API_REGION:'eu',NYLAS_GRANT_ID:'test-grant',NYLAS_CONFIGURATION_ID:'test-config',
    TURNSTILE_SITE_KEY:'local-test-site-key',TURNSTILE_SECRET_KEY:'local-test-widget-secret',TURNSTILE_HOSTNAME:'coaching.example',
    ANALYTICS_DB:memoryD1(),ONBOARDING_DB:onboardingDatabase(),
    REQUEST_LIMITER:{limit:async () => ({success:true})},RECIPIENT_LIMITER:{limit:async () => ({success:true})}
  };
  if (templated) env.BOOKING_PLUNK_TEMPLATES = JSON.stringify({bookingVerification:'local-confirmation-template'});
  if (missingCalendar) for (const name of ['NYLAS_API_KEY','NYLAS_GRANT_ID','NYLAS_CONFIGURATION_ID']) delete env[name];
  const external = async (value,input = {}) => {
    const url = new URL(value); calls.push({external:true,path:url.pathname,method:input.method || 'GET'});
    if (url.hostname === 'challenges.cloudflare.com' && url.pathname.endsWith('/siteverify')) {
      const body = JSON.parse(input.body);
      const success = body.secret === env.TURNSTILE_SECRET_KEY && minted.has(body.response) && !redeemed.has(body.response);
      if (success) redeemed.add(body.response);
      return Response.json({success,hostname:'coaching.example',action:'booking'});
    }
    if (url.hostname === 'api.eu.nylas.com' && url.pathname === '/v3/scheduling/sessions') return Response.json({data:{session_id:'local-test-session'}});
    if (url.hostname === 'api.eu.nylas.com' && url.pathname === '/v3/scheduling/availability') {
      const start = stamp/1000 + 86400;
      return Response.json({data:{time_slots:[0,1500,3000].map(offset => ({start_time:start + offset,end_time:start + offset + 1500}))}});
    }
    if (url.hostname === 'next-api.useplunk.com' && url.pathname === '/v1/send') {
      mail.push(JSON.parse(input.body));
      return Response.json({success:true,data:{emails:[{status:'queued'}]}});
    }
    throw new Error('Unexpected external request in booking submission test: ' + url.origin + url.pathname);
  };
  // Use the unwrapped production handler: no automatic email verification or
  // fake /api/book response. Only the external services are test doubles.
  const handler = createHandler({fetch:external,now:() => stamp});
  const request = async (value,input = {}) => {
    const url = new URL(value,origin);assert.equal(url.origin,origin);
    const headers = new Headers(input.headers);
    if (input.method && input.method !== 'GET') headers.set('Origin',origin);
    // JSDOM's AbortSignal belongs to a different realm from Node's Request.
    // Bridge browser cancellation while dispatching to the production handler.
    const controller = new AbortController(), cancel = () => controller.abort();
    if (input.signal?.aborted) cancel();
    input.signal?.addEventListener('abort',cancel,{once:true});
    let response;
    try { response = await handler(new Request(url,{...input,headers,signal:controller.signal}),env); }
    finally { input.signal?.removeEventListener('abort',cancel); }
    const body = await response.clone().json().catch(() => null);
    calls.push({external:false,path:url.pathname,method:input.method || 'GET',status:response.status,body});
    return response;
  };
  const NativeDate = w.Date;
  w.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [stamp])); } static now() { return stamp; } };
  w.fetch = request;w.scrollTo = () => {};w.matchMedia = () => ({matches:true});w.performance.getEntriesByType = () => [];
  w.COACHING_SITE = {backend:{mode:'live'}};
  w.turnstile = {
    render(slot,options) { widgets.push(options);return widgets.length-1; },
    execute(id) { const token='local-booking-token-'+id;minted.add(token);w.queueMicrotask(() => widgets[id].callback(token)); },
    remove() {}
  };
  for (const script of scripts) w.eval(script);
  return {w,dom,env,calls,mail,request,redeemed,close(){w.close();env.ANALYTICS_DB.sqlite.close();env.ONBOARDING_DB.sqlite.close();}};
}

for (const [format,templated] of [['video',false],['audio',false],['video',true]]) test(format + (templated ? ' with an email template' : '') + ' booking goes from the real form through the Worker to a confirmation-email attempt', async () => {
  const f = fixture({templated});try {
    const doc=f.w.document, details=doc.querySelector('[data-form=details]');
    details.elements.name.value='Booking Regression';details.elements.email.value='booking-regression@example.test';
    details.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
    doc.querySelector('[data-format-direct='+format+']').click();
    await until(() => doc.querySelector('.calendar-time-button'),'Availability produced actual selectable times');
    const button=doc.querySelector('[data-book-button]');assert.equal(button.disabled,true);
    if (format === 'audio') doc.querySelector('#introduction-audio-phone').value='+4915123456789';
    doc.querySelector('.calendar-time-button').click();
    await until(() => !button.disabled,'The server reserved the selected time and enabled Book introduction');
    assert.ok(f.calls.some(call => call.path === '/api/booking/hold' && call.status === 200));
    button.click();
    await until(() => f.mail.length>0 || f.calls.some(call => call.path === '/api/book'),'The booking request reached the server and attempted email delivery');
    await until(() => !doc.querySelector('[data-introduction-stage=complete]').hidden,'The page asks the user to confirm their email');
    const submission=f.calls.find(call => call.path === '/api/book');
    assert.equal(submission?.status,202);assert.equal(submission.body.emailVerificationRequired,true);
    assert.equal(f.mail.length,1);assert.equal(f.mail[0].to,'booking-regression@example.test');
    let message, url;
    if (templated) {
      assert.equal(f.mail[0].template,'local-confirmation-template');assert.equal(f.mail[0].data.hasPrimaryUrl.value,true);
      url = new URL(f.mail[0].data.primaryUrl.value.replaceAll('&amp;','&'));
    } else {
      assert.equal(f.mail[0].subject,'Confirm your booking');message = new JSDOM(f.mail[0].body);
      url = new URL([...message.window.document.querySelectorAll('a')].find(link => link.textContent.trim() === 'Confirm my booking').href);
    }
    assert.equal(url.origin,origin);assert.equal(url.pathname,'/call/verify');
    const token = new URLSearchParams(url.hash.slice(1)).get('token');assert.match(token,/^[a-f0-9]{64}$/);
    const row=await f.env.ANALYTICS_DB.prepare('SELECT state,verify_hash,payload FROM public_slot_holds').first();
    assert.equal(row.state,'awaiting_email');assert.equal(row.verify_hash,createHash('sha256').update(token).digest('hex'));
    assert.equal(JSON.parse(row.payload).contactMethod,format === 'audio' ? 'whatsapp_audio' : 'video');
    assert.equal(f.redeemed.size,2,'The real server verifier accepted separate single-use tokens for hold and booking');
    assert.match(doc.querySelector('#introduction-result-note').textContent,/booking-regression@example\.test/);
    const outbox=await f.env.ANALYTICS_DB.prepare("SELECT status FROM email_outbox WHERE id LIKE 'booking-verify:%'").first();assert.equal(outbox.status,'accepted');
    message?.window.close();
  }finally{f.close();}
});

test('the reported missing-credentials failure disables the actual booking form and fails the readiness check', async () => {
  const f=fixture({missingCalendar:true});try {
    await assert.rejects(probeBookingService({origin,request:f.request,now:stamp}),/NYLAS_API_KEY.*NYLAS_GRANT_ID.*NYLAS_CONFIGURATION_ID/);
    const doc=f.w.document, details=doc.querySelector('[data-form=details]');details.elements.name.value='Booking Regression';details.elements.email.value='booking-regression@example.test';
    details.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));doc.querySelector('[data-format-direct=video]').click();
    await until(() => doc.querySelector('#introduction-calendar').dataset.state === 'error','The actual 503 is rendered as a calendar error');
    assert.ok(f.calls.some(call => call.path === '/api/availability' && call.status === 503));
    assert.equal(doc.querySelector('[data-book-button]').disabled,true);assert.equal(f.mail.length,0);
  }finally{f.close();}
});
