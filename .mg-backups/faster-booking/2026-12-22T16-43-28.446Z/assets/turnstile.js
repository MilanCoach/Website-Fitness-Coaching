(() => {
  'use strict';
  const setupTimeout = 15000, verificationTimeout = 45000, interactionTimeout = 180000;
  let configuration, scriptPromise, scriptLoadId = 0;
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
  async function challenge(action, target, {signal} = {}) {
    const config = await cancellable(settings(), signal);
    if (!config.siteKey) { configuration = null; throw new Error('The application is temporarily unavailable because its security check is not ready. Your details are kept here. Please contact info@milangrubor.com or try again later.'); }
    await cancellable(load(), signal);
    if (signal?.aborted) throw aborted();
    const parent = targetFor(target), slot = document.createElement('div'), started = Date.now();
    slot.className = 'turnstile-slot'; slot.setAttribute('aria-label', 'Security verification');
    slot.setAttribute('translate', 'no'); slot.setAttribute('data-preserve-language', '');
    slot.style.marginBlock = '18px'; slot.style.minHeight = '65px'; parent.append(slot);
    return new Promise((resolve, reject) => {
      let widget, finished = false, timer;
      const remove = () => { if (widget !== undefined) { try { window.turnstile.remove(widget); } catch {} } slot.remove(); };
      const finish = (error, token) => {
        if (finished) return;
        finished = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel); remove();
        if (error && error.name !== 'AbortError') console.warn('Coaching security check', {action, code:error.providerCode || error.code || 'verification_error', elapsedMs:Date.now() - started});
        error ? reject(error) : resolve(token);
      };
      const failure = (message, code) => { const error = new Error(message); error.code = 'turnstile_client_error'; error.providerCode = code; finish(error); };
      const cancel = () => finish(aborted());
      const arm = duration => { clearTimeout(timer); timer = setTimeout(() => failure('The security check timed out. Please try again.', 'client_timeout'), duration); };
      signal?.addEventListener('abort', cancel, {once:true});
      if (signal?.aborted) { cancel(); return; }
      arm(verificationTimeout);
      try {
        const width = parent.getBoundingClientRect().width;
        widget = window.turnstile.render(slot, {
          sitekey:config.siteKey, action, theme:document.documentElement.dataset.theme || 'auto',
          size:width > 0 && width < 300 ? 'compact' : 'normal', appearance:'execute', execution:'execute',
          retry:'never', 'refresh-expired':'manual', 'refresh-timeout':'manual',
          callback:token => finish(null, token),
          'before-interactive-callback':() => { arm(interactionTimeout); slot.scrollIntoView?.({block:'center', behavior:'smooth'}); },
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
  let prepared = false;
  document.addEventListener('focusin', event => {
    if (prepared || !event.target.closest?.('.application-card, #reschedule-editor')) return;
    prepared = true; prepare().catch(() => { prepared = false; });
  });
  window.CoachingTurnstile = {challenge, prepare};
})();
