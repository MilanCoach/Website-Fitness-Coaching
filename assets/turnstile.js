(() => {
  'use strict';
  const setupTimeout = 15000, verificationTimeout = 45000, interactionTimeout = 180000;
  let configuration, scriptPromise, scriptLoadId = 0;
  const unusedTokenLifetime = 240000, warmed = new Map();
  const aborted = () => new DOMException('Verification cancelled.', 'AbortError');
  function cancellable(promise, signal) {
    if (!signal) return promise;
    if (signal.aborted) return Promise.reject(aborted());
    return new Promise((resolve, reject) => {
      const cancel = () => { cleanup(); reject(aborted()); };
      const cleanup = () => signal.removeEventListener('abort', cancel);
      signal.addEventListener('abort', cancel, {once:true});
      promise.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
    });
  }
  function settings() {
    if (!configuration) configuration = (async () => {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), setupTimeout);
      try {
        const response = await fetch('/api/security-config', {cache:'no-store', signal:controller.signal});
        if (!response.ok) throw new Error('Security verification is unavailable. Please try again.');
        return await response.json();
      } catch (error) { configuration = null; throw error; }
      finally { clearTimeout(timer); }
    })();
    return configuration;
  }
  function load() {
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise((resolve, reject) => {
      let script, finished = false;
      const callbackName = '__mgTurnstileLoaded' + (++scriptLoadId);
      const available = () => ['render','execute','remove'].every(method => typeof window.turnstile?.[method] === 'function');
      const finish = error => {
        if (finished) return;
        finished = true; clearTimeout(timer);
        if (window[callbackName] === ready) delete window[callbackName];
        if (error) { script?.remove(); reject(error); } else resolve();
      };
      const ready = () => {
        if (!available()) return finish(new Error('The security check could not load. Check your connection and try again.'));
        finish();
      };
      const timer = setTimeout(() => finish(new Error('The security check could not load. Check your connection and try again.')), setupTimeout);
      if (available()) { finish(); return; }
      // Async loading uses Cloudflare's documented onload callback. Calling
      // turnstile.ready() with an async/defer script is explicitly unsupported.
      window[callbackName] = ready;
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=' + callbackName;
      script.async = true;
      script.onerror = () => finish(new Error('The security check could not load. Check your connection and try again.'));
      document.head.append(script);
    }).catch(error => { scriptPromise = null; throw error; });
    return scriptPromise;
  }
  function visible(element) {
    if (!element?.isConnected || element.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  }
  function targetFor(target) {
    if (visible(target)) return target;
    // Multi-step pages contain several <main> elements. The first is often hidden.
    const dialog = document.querySelector('#contact-overlay:not([hidden]) [role=dialog]');
    if (visible(dialog)) return dialog;
    return [...document.querySelectorAll('main')].find(visible) || document.body;
  }
  async function prepare() { const config = await settings(); if (config.siteKey) await load(); }
  async function challenge(action, target, {signal, onInteractive} = {}) {
    const config = await cancellable(settings(), signal);
    if (!config.siteKey) { configuration = null; throw new Error('The application is temporarily unavailable because its security check is not ready. Your details are kept here. Please contact info@milangrubor.com or try again later.'); }
    await cancellable(load(), signal);
    if (signal?.aborted) throw aborted();
    const parent = targetFor(target), slot = document.createElement('div'), started = Date.now();
    slot.className = 'turnstile-slot'; slot.setAttribute('aria-label', 'Security verification');
    slot.setAttribute('translate', 'no'); slot.setAttribute('data-preserve-language', '');
    // Let Turnstile hide automatic checks. Keep the container measurable so a
    // required interactive challenge can appear in the page without a modal.
    slot.style.marginBlock = '0';
    if (parent.id === 'main-content' && parent.tagName !== 'MAIN') { slot.style.width = 'min(740px, calc(100% - 48px))'; slot.style.marginInline = 'auto'; }
    parent.append(slot);
    return new Promise((resolve, reject) => {
      let widget, finished = false, timer;
      const remove = () => { if (widget !== undefined) { try { window.turnstile.remove(widget); } catch {} } slot.remove(); };
      const finish = (error, token) => {
        if (finished) return;
        finished = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel); remove();
        if (error && error.name !== 'AbortError') {
          const code = error.providerCode || error.code || 'verification_error';
          const diagnostic = {action, code, hostname:location.hostname, elapsedMs:Date.now() - started};
          console.warn('Coaching security check: ' + JSON.stringify(diagnostic), diagnostic);
        }
        error ? reject(error) : resolve(token);
      };
      const failure = (message, code) => { const error = new Error(message); error.code = 'turnstile_client_error'; error.providerCode = code; finish(error); };
      const cancel = () => finish(aborted());
      const arm = duration => { clearTimeout(timer); timer = setTimeout(() => failure('The security check timed out. Please try again.', 'client_timeout'), duration); };
      signal?.addEventListener('abort', cancel, {once:true});
      if (signal?.aborted) { cancel(); return; }
      arm(verificationTimeout);
      try {
        const width = slot.getBoundingClientRect().width || parent.getBoundingClientRect().width;
        const pageTheme = document.documentElement.dataset.theme;
        const theme = ['dark','oled','black'].includes(pageTheme) ? 'dark' : pageTheme === 'light' ? 'light' : 'auto';
        widget = window.turnstile.render(slot, {
          sitekey:config.siteKey, action, theme,
          size:width > 0 && width < 300 ? 'compact' : 'normal', appearance:'interaction-only', execution:'execute',
          // Each challenge is removed on completion. Never ask an invisible
          // widget for a manual refresh or configure Managed-only timeouts.
          retry:'never', 'refresh-expired':'never',
          callback:token => finish(null, token),
          'before-interactive-callback':() => { slot.style.marginBlock = '18px'; slot.style.minHeight = '65px'; arm(interactionTimeout); if (onInteractive) onInteractive(slot); else slot.scrollIntoView?.({block:'center', behavior:'smooth'}); },
          'error-callback':code => { failure('Security verification failed. Please try again.', code); return true; },
          'timeout-callback':() => failure('The security check timed out. Please try again.', 'interaction_timeout'),
          'expired-callback':() => failure('The security check expired. Please try again.', 'token_expired'),
          'unsupported-callback':() => failure('The security check could not load. Check your connection and try again.', 'unsupported_browser')
        });
        if (finished) { remove(); return; }
        window.turnstile.execute(widget);
      } catch (error) { finish(error); }
    });
  }
  function discardWarm(action, record = warmed.get(action)) {
    if (!record) return;
    if (warmed.get(action) === record) warmed.delete(action);
    clearTimeout(record.expiryTimer); record.controller.abort();
  }
  function warmRecord(action, target) {
    let record = warmed.get(action);
    if (record && (!record.issuedAt || Date.now() - record.issuedAt < unusedTokenLifetime)) return record;
    discardWarm(action, record);
    record = {controller:new AbortController(), issuedAt:0, expiryTimer:0, waiters:0, interactive:null};
    warmed.set(action, record);
    record.promise = challenge(action, target, {signal:record.controller.signal, onInteractive:slot => {
      record.interactive = slot;
      if (record.waiters) slot.scrollIntoView?.({block:'center', behavior:'smooth'});
    }}).then(token => {
      if (record.controller.signal.aborted) throw aborted();
      record.issuedAt = Date.now();
      record.expiryTimer = setTimeout(() => discardWarm(action, record), unusedTokenLifetime);
      return token;
    }, error => {
      if (warmed.get(action) === record) warmed.delete(action);
      throw error;
    });
    // A speculative check may finish before an action is requested.
    record.promise.catch(() => {});
    return record;
  }
  const warm = (action, target) => warmRecord(action, target).promise;
  async function take(action, target, {signal} = {}) {
    for (;;) {
      if (signal?.aborted) throw aborted();
      const record = warmRecord(action, target);
      record.waiters++;
      if (record.interactive) record.interactive.scrollIntoView?.({block:'center', behavior:'smooth'});
      let token;
      try { token = await cancellable(record.promise, signal); }
      finally { record.waiters--; }
      if (signal?.aborted) throw aborted();
      if (warmed.get(action) !== record) continue;
      if (Date.now() - record.issuedAt >= unusedTokenLifetime) { discardWarm(action, record); continue; }
      // Claim once, before the caller can submit. Concurrent callers need fresh tokens.
      warmed.delete(action); clearTimeout(record.expiryTimer);
      return token;
    }
  }
  let prepared = false;
  document.addEventListener('focusin', event => {
    if (prepared || !event.target.closest?.('.application-card, #reschedule-editor')) return;
    prepared = true; prepare().catch(() => { prepared = false; });
  });
  window.addEventListener('pagehide', () => { for (const action of [...warmed.keys()]) discardWarm(action); });
  window.CoachingTurnstile = {challenge, prepare, warm, take, cancelWarm:discardWarm};
})();
