import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');
const markup = await read('application.html');
const scripts = await Promise.all(['assets/vendor/libphonenumber-max.js','assets/validation.js','assets/api-client.js','assets/turnstile.js','assets/calendar.js','assets/public/calendar-strip.js','assets/public/introduction.js'].map(read));
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(predicate) { for (let i = 0; i < 30; i++) { if (predicate()) return; await tick(); } assert.ok(predicate(), 'Expected asynchronous state was reached'); }
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; }

function fixture({hold, configuration, scriptMode = 'preloaded'} = {}) {
  const dom = new JSDOM(markup, {url:'https://coaching.example/application', runScripts:'outside-only', pretendToBeVisual:true});
  const w = dom.window, doc = w.document, posts = [], widgets = [], warnings = [], timers = new Map();
  const realSet = w.setTimeout.bind(w), realClear = w.clearTimeout.bind(w); let timerId = 100000;
  w.setTimeout = (fn, delay, ...args) => {
    if ([15000,45000,180000].includes(delay)) { const id = ++timerId; timers.set(id, {fn, delay, args}); return id; }
    return realSet(fn, delay, ...args);
  };
  w.clearTimeout = id => { if (!timers.delete(id)) realClear(id); };
  w.scrollTo = () => {}; w.matchMedia = () => ({matches:true}); w.performance.getEntriesByType = () => [];
  w.console.warn = (...args) => warnings.push(args);
  w.COACHING_SITE = {backend:{mode:'live'}};
  const start = new Date(Date.now() + 86400000); start.setHours(12,0,0,0);
  const slots = [0,25,50].map(minutes => new Date(+start + minutes * 60000).toISOString());
  w.fetch = async (path, options = {}) => {
    const url = new URL(path, w.location.href);
    if (url.pathname === '/api/security-config') return configuration ? configuration(options) : Response.json({siteKey:'fixture-site-key'});
    if (url.pathname === '/api/availability') return Response.json({slots, windowStart:url.searchParams.get('start'), windowEnd:url.searchParams.get('end')});
    const data = JSON.parse(options.body || '{}'); posts.push({path:url.pathname, data, headers:options.headers});
    if (url.pathname === '/api/booking/hold') return hold ? hold(data) : Response.json({ok:true, holdToken:data.holdToken, expiresAt:Date.now()+900000});
    if (url.pathname === '/api/book') return Response.json({ok:true, emailVerificationRequired:true}, {status:202});
    return Response.json({ok:true});
  };
  let readyCalls = 0;
  const provider = {
    ready:() => { readyCalls++; throw new Error('[Cloudflare Turnstile] Remove async/defer from the Turnstile api.js script tag before using turnstile.ready().'); },
    render:(slot, options) => { const id = widgets.length; widgets.push({slot, options, removed:false, executions:0}); return id; },
    execute:id => { widgets[id].executions++; },
    remove:id => { widgets[id].removed = true; }
  };
  if (scriptMode === 'preloaded') w.turnstile = provider;
  const currentScript = () => doc.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/"]');
  const loadApi = () => {
    const script = currentScript(); assert.ok(script, 'The async provider script was requested');
    const callback = new URL(script.src).searchParams.get('onload');
    assert.ok(callback && typeof w[callback] === 'function', 'Async loading uses the provider onload callback');
    w.turnstile = provider; w[callback]();
  };
  for (const source of scripts) w.eval(source);
  const details = doc.querySelector('[data-form=details]');
  details.elements.name.value = 'Booking Test'; details.elements.email.value = 'booking@example.test';
  details.dispatchEvent(new w.Event('submit', {bubbles:true, cancelable:true}));
  const open = async (format = 'video') => {
    doc.querySelector('[data-format-direct=' + format + ']').click();
    await until(() => doc.querySelectorAll('.calendar-time-button').length === 3);
  };
  const complete = index => widgets[index].options.callback('fixture-token-' + index);
  const book = () => doc.querySelector('[data-book-button]');
  const select = index => doc.querySelectorAll('.calendar-time-button')[index].click();
  const fire = delay => {
    const entry = [...timers.entries()].find(([, timer]) => timer.delay === delay); assert.ok(entry, 'A bounded timer exists for ' + delay);
    timers.delete(entry[0]); entry[1].fn(...entry[1].args);
  };
  return {dom, w, doc, posts, widgets, warnings, timers, slots, open, complete, book, select, fire, currentScript, loadApi, readyCalls:() => readyCalls, close:() => w.close()};
}

test('video booking uses the visible step for both security checks and reaches email confirmation', async () => {
  const f = fixture({scriptMode:'manual'}); try {
    await f.open();
    assert.equal(f.doc.querySelector('main').closest('[data-introduction-stage]').hidden, true, 'The first main is hidden in the real multi-step markup');
    assert.match(f.doc.querySelector('[data-form=booking] .inline-help').textContent, /^Choose a time/);
    f.select(0); await until(() => f.currentScript()); await tick();
    assert.equal(f.widgets.length, 0, 'No widget is rendered before the provider reports readiness');
    f.loadApi(); await until(() => f.widgets.length === 1);
    const first = f.widgets[0];
    assert.equal(first.slot.closest('[hidden]'), null);
    assert.equal(first.slot.parentElement.id, 'main-content', 'The check lives outside changing or hidden steps');
    assert.equal(first.options.appearance, 'interaction-only');
    assert.equal(first.slot.style.marginBlock, '0px', 'Automatic verification leaves no empty widget gap');
    assert.equal(first.slot.style.minHeight, '');
    first.options['before-interactive-callback']();
    assert.equal(first.slot.style.minHeight, '65px', 'A required challenge has a visible inline container');
    assert.ok([...f.timers.values()].some(timer => timer.delay === 180000), 'A visible interactive check has time to be completed');
    assert.equal(f.book().disabled, true); assert.equal(f.book().textContent, 'Reserving your time…');
    assert.match(f.doc.querySelector('.calendar-hold-status').textContent, /Reserving/);
    assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').length, 0, 'No hold is sent before verification');
    f.complete(0); await until(() => !f.book().disabled);
    assert.match(f.doc.querySelector('[data-form=booking] .inline-help').textContent, /^Your selected time is reserved/);
    f.book().click(); await until(() => f.widgets.length === 2);
    assert.equal(f.widgets[1].slot.closest('[hidden]'), null);
    assert.equal(f.posts.filter(p => p.path === '/api/book').length, 0, 'Final submission still requires a fresh check');
    f.complete(1); await until(() => !f.doc.querySelector('[data-introduction-stage=complete]').hidden);
    const held = f.posts.find(p => p.path === '/api/booking/hold'), booked = f.posts.find(p => p.path === '/api/book');
    assert.equal(booked.data.start, f.slots[0]); assert.equal(booked.data.holdToken, held.data.holdToken);
    assert.equal(held.data.turnstileToken, 'fixture-token-0'); assert.equal(booked.data.turnstileToken, 'fixture-token-1');
    assert.ok(booked.headers['Idempotency-Key']); assert.equal(f.doc.querySelector('#introduction-result-title').textContent, 'One more small step.');
    assert.equal(f.widgets.filter(widget => !widget.removed).length, 0);
    assert.equal(f.readyCalls(), 0, 'The unsupported ready() path is never used');
  } finally { f.close(); }
});

test('rapid selection cancels obsolete waiters, shares the useful running check and submits only the latest hold', async () => {
  const f = fixture(); try {
    await f.open(); f.select(0); await until(() => f.widgets.length === 1);
    f.select(1); f.select(2); await tick();
    assert.equal(f.widgets.length, 1, 'Changing times does not restart a check that can verify the latest choice');
    assert.equal(f.widgets[0].removed, false); assert.equal(f.widgets.filter(w => !w.removed).length, 1);
    assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').length, 0);
    f.complete(0); await until(() => !f.book().disabled); await until(() => f.widgets.length === 2);
    assert.deepEqual(f.posts.filter(p => p.path === '/api/booking/hold').map(p => p.data.start), [f.slots[2]]);
    assert.match(f.doc.querySelector('[data-appointment-label]').textContent, /12:50/);
    f.select(2); await tick(); assert.equal(f.widgets.length, 2, 'Clicking the held time again does not restart verification');
  } finally { f.close(); }
});

test('a hold already sent to the server finishes before its replacement, and a late old hold never enables booking', async () => {
  const gate = deferred(); let calls = 0;
  const f = fixture({hold:async data => { if (++calls === 1) await gate.promise; return Response.json({ok:true, holdToken:data.holdToken, expiresAt:Date.now()+900000}); }});
  try {
    await f.open(); f.select(0); await until(() => f.widgets.length === 1); f.complete(0);
    await until(() => f.posts.some(p => p.path === '/api/booking/hold'));
    f.select(1); await until(() => f.widgets.length === 2);
    assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').length, 1, 'Server mutations stay serialized while verification overlaps the old request');
    f.complete(1); await tick();
    assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').length, 1);
    const oldToken = f.posts.find(p => p.path === '/api/booking/hold').data.holdToken;
    gate.resolve(); await until(() => f.posts.some(p => p.path === '/api/booking/release-hold' && p.data.holdToken === oldToken));
    await until(() => !f.book().disabled);
    assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').at(-1).data.start, f.slots[1]);
    assert.match(f.doc.querySelector('[data-appointment-label]').textContent, /12:25/);
  } finally { f.close(); }
});

test('changing format cancels the old hold waiter; leaving the page removes the shared widget', async () => {
  const f = fixture(); try {
    await f.open(); f.select(0); await until(() => f.widgets.length === 1);
    f.doc.querySelector('[data-introduction-stage=booking] [data-intro-step=method]').click(); await tick();
    assert.equal(f.widgets[0].slot.closest('[hidden]'), null, 'The same check remains reachable while changing format');
    f.w.dispatchEvent(new f.w.Event('pagehide'));
    assert.equal(f.widgets[0].removed, true); assert.equal(f.doc.querySelectorAll('.turnstile-slot').length, 0);
    f.complete(0); await tick(); assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').length, 0);
    assert.equal(f.doc.querySelector('[data-introduction-stage=method]').hidden, false);
  } finally { f.close(); }
});

test('a stalled check becomes a visible retry and a later attempt can complete without reloading or losing details', async () => {
  const f = fixture(); try {
    await f.open(); f.select(0); await until(() => f.widgets.length === 1); f.fire(45000);
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'error');
    assert.match(f.doc.querySelector('.calendar-status').textContent, /security check timed out/);
    assert.equal(f.widgets[0].removed, true); assert.equal(f.doc.querySelector('[name=email]').value, 'booking@example.test');
    assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').length, 0);
    f.doc.querySelector('#introduction-calendar .btn').click();
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'ready');
    f.select(1); await until(() => f.widgets.length === 2); f.complete(1); await until(() => !f.book().disabled);
    assert.equal(f.warnings[0][1].code, 'client_timeout');
    assert.equal(JSON.stringify(f.warnings).includes('booking@example.test'), false);
    assert.equal(JSON.stringify(f.warnings).includes('fixture-token'), false);
  } finally { f.close(); }
});

test('provider errors retain their diagnostic code and an interactive timeout is recoverable', async () => {
  const f = fixture(); try {
    await f.open(); f.select(0); await until(() => f.widgets.length === 1);
    f.widgets[0].options['error-callback']('200500');
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'error');
    assert.equal(f.warnings[0][1].code, '200500'); assert.match(f.doc.querySelector('.calendar-status').textContent, /verification failed/);
    f.doc.querySelector('#introduction-calendar .btn').click(); await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'ready');
    f.select(1); await until(() => f.widgets.length === 2); f.widgets[1].options['timeout-callback']();
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'error');
    assert.equal(f.warnings.at(-1)[1].code, 'interaction_timeout');
  } finally { f.close(); }
});

test('changing choices while shared configuration loads does not create obsolete widgets', async () => {
  const gate = deferred();
  const f = fixture({configuration:async () => { await gate.promise; return Response.json({siteKey:'fixture-site-key'}); }});
  try {
    await f.open(); f.select(0); await tick(); f.select(1); await tick(); gate.resolve();
    await until(() => f.widgets.length === 1); f.complete(0); await until(() => !f.book().disabled);
    assert.equal(f.posts.find(p => p.path === '/api/booking/hold').data.start, f.slots[1]);
  } finally { f.close(); }
});

test('library loading has a finite timeout and retries through a fresh onload callback', async () => {
  const f = fixture({scriptMode:'manual'}); try {
    await f.open(); f.select(0); await until(() => f.currentScript());
    const oldScript = f.currentScript(), oldCallback = new URL(oldScript.src).searchParams.get('onload');
    await tick();
    f.fire(15000); await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'error');
    assert.match(f.doc.querySelector('.calendar-status').textContent, /could not load/); assert.equal(f.widgets.length, 0);
    assert.equal(oldScript.isConnected, false); assert.equal(typeof f.w[oldCallback], 'undefined');
    f.doc.querySelector('#introduction-calendar .btn').click();
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'ready');
    f.select(1); await until(() => f.currentScript());
    assert.notEqual(f.currentScript(), oldScript);
    assert.notEqual(new URL(f.currentScript().src).searchParams.get('onload'), oldCallback);
    f.loadApi(); await until(() => f.widgets.length === 1); f.complete(0); await until(() => !f.book().disabled);
    assert.equal(f.readyCalls(), 0);
  } finally { f.close(); }
});

test('an already initialized async API is used immediately without ready() or reinjection', async () => {
  const f = fixture(); try {
    await f.open(); f.select(0);
    await until(() => f.widgets.length === 1 || f.doc.querySelector('#introduction-calendar').dataset.state === 'error');
    assert.equal(f.widgets.length, 1, f.doc.querySelector('.calendar-status')?.textContent);
    assert.equal(f.readyCalls(), 0); assert.equal(f.currentScript(), null);
    f.widgets[0].options['error-callback']('200500');
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'error');
    f.doc.querySelector('#introduction-calendar .btn').click();
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'ready');
    f.select(1); await until(() => f.widgets.length === 2); f.complete(1); await until(() => !f.book().disabled);
    assert.equal(f.readyCalls(), 0); assert.equal(f.currentScript(), null);
  } finally { f.close(); }
});

test('a provider script load error can retry without a dangling script or cached rejected promise', async () => {
  const f = fixture({scriptMode:'manual'}); try {
    await f.open(); f.select(0); await until(() => f.currentScript()); await tick();
    const oldScript = f.currentScript(); oldScript.dispatchEvent(new f.w.Event('error'));
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'error');
    assert.equal(oldScript.isConnected, false);
    f.doc.querySelector('#introduction-calendar .btn').click();
    await until(() => f.doc.querySelector('#introduction-calendar').dataset.state === 'ready');
    f.select(2); await until(() => f.currentScript()); f.loadApi();
    await until(() => f.widgets.length === 1); f.complete(0); await until(() => !f.book().disabled);
    assert.equal(f.posts.find(p => p.path === '/api/booking/hold').data.start, f.slots[2]);
    assert.equal(f.readyCalls(), 0);
  } finally { f.close(); }
});

test('rapid choices share one async script and only the latest choice proceeds after onload', async () => {
  const f = fixture({scriptMode:'manual'}); try {
    await f.open(); f.select(0); await until(() => f.currentScript()); await tick();
    f.select(1); f.select(2); await tick();
    assert.equal(f.doc.querySelectorAll('script[src^="https://challenges.cloudflare.com/turnstile/"]').length, 1);
    f.loadApi(); await until(() => f.widgets.length === 1); f.complete(0); await until(() => !f.book().disabled);
    assert.deepEqual(f.posts.filter(p => p.path === '/api/booking/hold').map(p => p.data.start), [f.slots[2]]);
  } finally { f.close(); }
});

test('an explicitly supplied hidden target also falls back to the visible step', async () => {
  const f = fixture(); try {
    await f.open();
    const challenge = f.w.CoachingTurnstile.challenge('booking', f.doc.querySelector('main'));
    await until(() => f.widgets.length === 2);
    assert.equal(f.widgets[1].slot.closest('[hidden]'), null);
    assert.equal(f.widgets[1].slot.closest('[data-introduction-stage]').dataset.introductionStage, 'booking');
    f.complete(1); assert.equal(await challenge, 'fixture-token-1');
  } finally { f.close(); }
});

test('WhatsApp audio and messaging both verify inside their visible stage', async () => {
  for (const format of ['audio','messaging']) {
    const f = fixture(); try {
      if (format === 'audio') {
        await f.open('audio'); f.doc.querySelector('#introduction-audio-phone').value = '+4915204380224';
        f.select(0); await until(() => f.widgets.length === 1); f.complete(0); await until(() => !f.book().disabled); f.book().click();
        await until(() => f.widgets.length === 2); assert.equal(f.widgets[1].slot.parentElement.id, 'main-content'); f.complete(1);
      } else {
        f.doc.querySelector('[data-format-direct=messaging]').click();
        const form = f.doc.querySelector('[data-form=messaging]'); form.elements.phone.value = '+4915204380224';
        form.dispatchEvent(new f.w.Event('submit', {bubbles:true, cancelable:true}));
        await until(() => f.widgets.length === 1); assert.equal(f.widgets[0].slot.parentElement.id, 'main-content'); f.complete(0);
      }
      await until(() => !f.doc.querySelector('[data-introduction-stage=complete]').hidden);
      const sent = f.posts.find(p => p.path === (format === 'audio' ? '/api/book' : '/api/application'));
      assert.equal(sent.data.phone, '+4915204380224'); assert.equal(f.widgets.some(widget => widget.slot.closest('[hidden]')), false);
    } finally { f.close(); }
  }
});

test('verification completed before the clicks makes holding and final submission proceed without another challenge', async () => {
  const f = fixture(); try {
    await until(() => f.widgets.length === 1);
    assert.equal(f.doc.querySelector('[data-introduction-stage=method]').hidden, false);
    assert.equal(f.posts.length, 0, 'Warming does not reserve anything or submit personal details');
    f.complete(0); await tick();
    await f.open(); f.select(0); await until(() => !f.book().disabled);
    assert.equal(f.posts.find(p => p.path === '/api/booking/hold').data.turnstileToken, 'fixture-token-0');
    await until(() => f.widgets.length === 2); f.complete(1); await tick();
    f.book().click(); await until(() => !f.doc.querySelector('[data-introduction-stage=complete]').hidden);
    assert.equal(f.widgets.length, 2, 'The final click uses an already completed fresh check');
    assert.equal(f.posts.find(p => p.path === '/api/book').data.turnstileToken, 'fixture-token-1');
  } finally { f.close(); }
});

test('an unused token older than four minutes is replaced rather than submitted', async () => {
  const f = fixture(); try {
    await f.open(); await until(() => f.widgets.length === 1); f.complete(0); await tick();
    const now = f.w.Date.now(); f.w.Date.now = () => now + 240001;
    f.select(0); await until(() => f.widgets.length === 2);
    assert.equal(f.posts.filter(p => p.path === '/api/booking/hold').length, 0);
    f.complete(1); await until(() => !f.book().disabled);
    assert.equal(f.posts.find(p => p.path === '/api/booking/hold').data.turnstileToken, 'fixture-token-1');
  } finally { f.close(); }
});

test('concurrent consumers cannot submit the same prepared token twice', async () => {
  const f = fixture(); try {
    const target = f.doc.getElementById('main-content');
    const first = f.w.CoachingTurnstile.take('booking', target), second = f.w.CoachingTurnstile.take('booking', target);
    await until(() => f.widgets.length === 1); f.complete(0);
    await until(() => f.widgets.length === 2); f.complete(1);
    const results = await Promise.all([first, second]);
    assert.deepEqual(new Set(results), new Set(['fixture-token-0','fixture-token-1']));
    assert.equal(f.posts.length, 0);
  } finally { f.close(); }
});

test('speculative interaction does not interrupt typing; choosing a time reveals an outstanding interactive check', async () => {
  const f = fixture(); try {
    await until(() => f.widgets.length === 1);
    let scrolls = 0; f.widgets[0].slot.scrollIntoView = () => { scrolls++; };
    f.widgets[0].options['before-interactive-callback']();
    assert.equal(scrolls, 0, 'Preparing a token does not pull the visitor away from entering details');
    await f.open(); f.select(0); await tick();
    assert.ok(scrolls > 0, 'An interaction that now blocks the chosen action is brought into view');
    f.complete(0); await until(() => !f.book().disabled);
  } finally { f.close(); }
});

test('an abandoned speculative failure does not block a later real action', async () => {
  const f = fixture(); try {
    await until(() => f.widgets.length === 1);
    f.widgets[0].options['error-callback']('200500'); await tick();
    assert.equal(f.posts.length, 0);
    await f.open(); f.select(0); await until(() => f.widgets.length === 2);
    f.complete(1); await until(() => !f.book().disabled);
    assert.equal(f.posts.find(p => p.path === '/api/booking/hold').data.turnstileToken, 'fixture-token-1');
  } finally { f.close(); }
});
