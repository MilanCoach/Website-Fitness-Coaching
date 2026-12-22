(() => {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const V = window.CoachValidation, API = window.CoachAPI;
  const detailsForm = $('[data-form=details]'), messageForm = $('[data-form=messaging]'), bookingForm = $('[data-form=booking]');
  const feedback = $('#introduction-feedback'), book = $('[data-book-button]'), audioPhone = $('#introduction-audio-phone');
  const key = 'mg_application_draft', age = 10*60000;
  let step = 'details', format = 'video', selected = null, busy = false, requestId = null, retryToken = '', expiresAt = 0, generation = 0, downloadURL = '';
  const calendar = new window.PublicStripCalendar($('#introduction-calendar'), slot => { selected = slot; requestId = null; updateBooking(); });
  detailsForm.noValidate = messageForm.noValidate = bookingForm.noValidate = true;
  const trap = document.createElement('input'); Object.assign(trap,{name:'website',className:'bot-field',tabIndex:-1,autocomplete:'off'}); trap.setAttribute('aria-hidden','true'); detailsForm.append(trap);
  function details() { return {name:detailsForm.elements.name.value.trim(),email:detailsForm.elements.email.value.trim(),message:detailsForm.elements.message.value.trim(),salutation:'',website:trap.value}; }
  function warmSecurity() {
    window.CoachingTurnstile.warm?.('booking', $('#main-content')).catch(() => {});
  }
  function save() {
    if (step === 'complete') return;
    const data = {...details(),phone:messageForm.elements.phone.value,goals:messageForm.elements.goals.value,'audio-phone':audioPhone.value};
    try { if (expiresAt > Date.now()) sessionStorage.setItem(key,JSON.stringify({values:data,expiresAt})); else sessionStorage.removeItem(key); } catch {}
  }
  function clearDraft() { expiresAt = 0; try { sessionStorage.removeItem(key); } catch {} }
  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (!saved || saved.expiresAt <= Date.now()) { clearDraft(); return; }
      expiresAt = saved.expiresAt;
      for (const f of [...detailsForm.elements,...messageForm.elements]) if (f.name && typeof saved.values[f.name] === 'string') f.value = saved.values[f.name];
      audioPhone.value = saved.values['audio-phone'] || saved.values.phone || '';
    } catch { clearDraft(); }
  }
  function show(next, push = true) {
    if (busy) return;
    if (!['details','method','booking','messaging','complete'].includes(next)) next = 'details';
    if (next !== 'details' && next !== 'complete' && V.validateDetails(details())) next = 'details';
    step = next;
    if (step === 'messaging') messageForm.elements.goals.value = detailsForm.elements.message.value;
    $$('.introduction-stage').forEach(el => el.hidden = el.dataset.introductionStage !== step);
    feedback.hidden = true;
    if (push) history.pushState({introduction:step,format},'',location.pathname + '#' + step);
    const heading = $('[data-introduction-stage=' + step + '] h1'); heading?.setAttribute('tabindex','-1'); heading?.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:'instant'});
    if (step === 'booking') {
      $('.public-audio-phone').hidden = format !== 'audio';
      $('[data-introduction-stage=booking] .eyebrow').textContent = '25-minute introduction · ' + (format === 'audio' ? 'WhatsApp audio' : 'Video call');
      calendar.load().then(() => calendar.revealSelectedDay()); updateBooking();
    }
    if (step !== 'booking') calendar.releaseSelection();
    if (step === 'complete') window.CoachingTurnstile.cancelWarm?.('booking');
    else warmSecurity();
  }
  function validate(data, kind = 'application') {
    const issue = V.validateDetails(data,kind); if (!issue) return true;
    let field = detailsForm.elements[issue.field] || messageForm.elements[issue.field];
    if (detailsForm.contains(field) && step !== 'details') show('details');
    V.setFieldError(field,issue.code);
    if (field && !field.value.trim() && ['name','email'].includes(issue.field)) {
      const message = issue.field === 'name' ? 'Please enter your name.' : 'Please enter your email address.';
      const translated = window.MGPublicI18n?.text(message) || message; field.setCustomValidity(translated); document.getElementById(field.id + '-error').textContent = translated;
    }
    field?.focus(); return false;
  }
  function updateBooking() {
    book.disabled = busy || !selected || calendar.holding || !calendar.holdToken;
    if (!busy) book.textContent = calendar.holding ? 'Reserving your time…' : 'Book introduction';
    bookingForm.querySelector('.inline-help').textContent = calendar.holding ? 'Reserving your time… Please wait.' : selected && calendar.holdToken ? 'Your selected time is reserved for 15 minutes. After submitting, confirm your email within one hour.' : 'Choose a time to reserve it for 15 minutes. After submitting, confirm your email within one hour.';
    $('[data-booking-context]').textContent = (format === 'audio' ? 'WhatsApp audio' : 'Video call') + ' · 25 minutes · ' + calendar.timeZone.replaceAll('_',' ');
    $('[data-appointment-label]').textContent = selected ? new Intl.DateTimeFormat((window.MGPublicI18n?.locale || 'en-GB'),{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:calendar.timeZone}).format(new Date(selected.start)) : 'Choose a day and time';
    if (step === 'booking' && !busy && (calendar.holding || selected && calendar.holdToken)) warmSecurity();
  }
  function setBusy(value, label) {
    busy = value; $('#main-content').setAttribute('aria-busy',String(value));
    $$('#main-content button,#main-content input,#main-content textarea').forEach(el => { if (value) { el.dataset.wasDisabled = String(el.disabled); el.disabled = true; } else { el.disabled = el.dataset.wasDisabled === 'true'; delete el.dataset.wasDisabled; } });
    const button = step === 'messaging' ? messageForm.querySelector('[type=submit]') : book;
    if (value) { button.dataset.idleLabel = button.textContent; button.textContent = label; const spinner = document.createElement('span'); spinner.className = 'booking-spinner'; spinner.setAttribute('aria-hidden','true'); button.prepend(spinner); }
    else { if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel; updateBooking(); }
  }
  async function submit(isBooking) {
    if (busy) return;
    const data = {...details(),...(isBooking ? {...selected,contactMethod:format === 'audio' ? 'whatsapp_audio' : 'video',retryToken,...(format === 'audio' ? {phone:V.phone(audioPhone.value)} : {})} : {phone:V.phone(messageForm.elements.phone.value),message:messageForm.elements.goals.value.trim(),goals:'',obstacles:''})};
    if (!validate(data,isBooking ? 'application' : 'whatsapp')) return;
    if (isBooking && (!selected || calendar.holding || !calendar.holdToken)) return;
    if (isBooking && format === 'audio' && !data.phone) { V.setFieldError(audioPhone,'invalid_phone'); audioPhone.focus(); return; }
    feedback.hidden = true; setBusy(true,isBooking ? 'Booking your call…' : 'Sending your introduction…'); requestId ||= API.requestId(); const stamp = generation;
    try {
      const referral = await window.MGReferral?.ready || window.MGReferral?.read(); if (referral) data.referralAttribution = referral;
      const result = await (isBooking ? API.book(data,requestId) : API.requestContact(data,requestId));
      if (stamp !== generation) return;
      if (result.preview) { throw new Error('This local preview has not submitted your request.'); }
      if (isBooking) calendar.completeSelection();
      const title = result.emailVerificationRequired ? 'One more small step.' : isBooking ? 'We’re booked in.' : 'Your request is received.';
      let note = result.emailVerificationRequired ? 'Open the confirmation link sent to ' + data.email + ' within one hour to complete your booking.' : isBooking ? 'Your introduction is confirmed. Your booking email contains the call details.' : 'Thank you for the introduction. I’ll get in touch on WhatsApp.';
      if (isBooking && result.confirmationEmailPending) note = 'Your call is booked. Your confirmation email with the details will follow shortly.';
      if (isBooking && result.confirmationEmail === false) note = 'Your call is booked, but its email could not be sent. Please contact me for the call details.';
      $('#introduction-result-title').textContent = title; $('#introduction-result-note').textContent = note;
      const summary = $('#introduction-result-summary'); summary.replaceChildren();
      const line = (term,value) => { const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = term; dd.textContent = value; if(term === 'Format') dd.dataset.publicCopy = value; if(term === 'Date and time') { dd.dataset.publicDate = data.start; dd.dataset.publicTimezone = calendar.timeZone; } row.append(dt,dd); summary.append(row); };
      if (isBooking) { line('Date and time',new Intl.DateTimeFormat((window.MGPublicI18n?.locale || 'en-GB'),{dateStyle:'full',timeStyle:'short',timeZone:calendar.timeZone}).format(new Date(data.start))); line('Time zone',calendar.timeZone.replaceAll('_',' ')); }
      line('Format',isBooking ? format === 'audio' ? 'WhatsApp audio' : 'Video call' : 'WhatsApp messages'); if (data.phone) line('WhatsApp number',data.phone); line('Email',data.email);
      if (isBooking && !result.emailVerificationRequired && window.CoachCalendarExport) {
        const file = window.CoachCalendarExport.createFile({bookingUid:result.bookingUid,start:data.start,contactMethod:data.contactMethod}); downloadURL = URL.createObjectURL(new Blob([file],{type:'text/calendar;charset=utf-8'})); const a = $('#introduction-calendar-download'); a.href = downloadURL; a.hidden = false;
      }
      clearDraft(); setBusy(false); show('complete');
    } catch (error) {
      if (stamp !== generation) return;
      feedback.textContent = error.message; feedback.hidden = false;
      if (['slot_unavailable','slot_hold_expired','slot_hold_required'].includes(error.code)) { requestId = null; calendar.releaseSelection(); calendar.load(true); }
    } finally { if (stamp === generation && busy) setBusy(false); }
  }
  detailsForm.addEventListener('submit',e => { e.preventDefault(); if (!busy && validate(details())) show('method'); });
  messageForm.addEventListener('submit',e => { e.preventDefault(); submit(false); });
  bookingForm.addEventListener('submit',e => { e.preventDefault(); submit(true); });
  document.addEventListener('click',e => {
    const choice = e.target.closest('[data-format-direct]');
    if (choice && !busy) { format = choice.dataset.formatDirect; if (format === 'audio' && !audioPhone.value) audioPhone.value = messageForm.elements.phone.value; show(format === 'messaging' ? 'messaging' : 'booking'); return; }
    const back = e.target.closest('[data-intro-step],[data-route=method]');
    if (back) { e.preventDefault(); show(back.dataset.introStep || 'method'); }
    const detailsBack = e.target.closest('a[href="/application.html"]');
    if (detailsBack && step !== 'details') { e.preventDefault(); show('details'); }
  });
  $$('#main-content input,#main-content textarea').forEach(f => f.addEventListener('input', () => { V.clearFieldError(f);
    // The editable introduction uses the existing 450-character API message field.
    if (f === messageForm.elements.goals) detailsForm.elements.message.value = f.value;
    if (f === detailsForm.elements.message) messageForm.elements.goals.value = f.value;
    requestId = null; feedback.hidden = true; expiresAt = Date.now()+age; save(); }));
  let securityPrepared = false;
  $('#main-content').addEventListener('focusin', () => { if (!securityPrepared && step !== 'complete') { securityPrepared = true; warmSecurity(); window.CoachingTurnstile.prepare().catch(() => { securityPrepared = false; }); } });
  window.addEventListener('mg:languagechange', updateBooking);
  window.addEventListener('mg:publiclanguage-ready', updateBooking);
  window.addEventListener('popstate',e => { if (!busy) { format = e.state?.format || format; show(e.state?.introduction || 'details',false); } });
  window.addEventListener('pagehide', () => { save(); generation++; calendar.releaseSelection(); if (downloadURL) URL.revokeObjectURL(downloadURL); });
  window.addEventListener('pageshow', event => { if (event.persisted) { if (busy) setBusy(false); restore(); show('details',false); calendar.load(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && expiresAt && expiresAt <= Date.now()) clearDraft(); });
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload') clearDraft();
  restore();
  const retry = new URLSearchParams(location.hash.slice(1)).get('retry');
  if (retry) API.retryBooking(retry).then(result => {
    const data = result.details; for (const f of [...detailsForm.elements,...messageForm.elements]) if (f.name && typeof data[f.name] === 'string') f.value = data[f.name];
    audioPhone.value = data.phone || ''; retryToken = retry; format = data.contactMethod === 'whatsapp_audio' ? 'audio' : 'video'; history.replaceState(null,'',location.pathname); show('booking');
  }).catch(error => { feedback.textContent = error.message; feedback.hidden = false; });
  else history.replaceState({introduction:'details',format},'',location.pathname);
  calendar.load();
})();
