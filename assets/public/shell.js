(() => {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const navigate = href => { const url=window.MGPublicI18n?.navigationUrl(href)||href; if(!window.CoachPageTransition?.navigate(url))location.assign(url); };
  const routes = {home:'/', details:'/application.html', privacy:'/privacy-policy.html', legal:'/legal-notice.html', faq:'/faq.html'};
  function closeMenus() {
    for (const id of ['mg-theme-menu', 'mg-mobile-menu']) { const el = document.getElementById(id); if (el) el.hidden = true; }
    $$('.mg-theme-trigger,.mg-menu-trigger').forEach(b => b.setAttribute('aria-expanded', 'false'));
  }
  function openMenu(trigger, id) {
    const menu = document.getElementById(id), open = menu.hidden;
    closeMenus(); menu.hidden = !open; trigger.setAttribute('aria-expanded', String(open));
  }
  document.addEventListener('click', e => {
    const target = e.target.closest('button,a'); if (!target) return;
    if (target.matches('.mg-theme-trigger')) return openMenu(target, 'mg-theme-menu');
    if (target.matches('.mg-menu-trigger')) return openMenu(target, 'mg-mobile-menu');
    if (target.dataset.themeChoice) { window.PublicAppearance.set(target.dataset.themeChoice); closeMenus(); return; }
    if (target.matches('[data-start-intro]')) { navigate('/application.html'); return; }
    if (target.matches('[data-open-faq]')) { navigate('/faq.html'); return; }
    if (target.matches('[data-legal-preview]')) { navigate(target.dataset.legalPreview === 'Legal notice' ? routes.legal : routes.privacy); return; }
    if (target.matches('[data-route]') && routes[target.dataset.route]) { navigate(routes[target.dataset.route]); return; }
    if (target.matches('[data-home-section]')) closeMenus();
    if (!target.closest('.mg-theme')) { const menu = $('#mg-theme-menu'); if (menu) menu.hidden = true; $('.mg-theme-trigger')?.setAttribute('aria-expanded','false'); }
  });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.mg-theme,.mg-menu-trigger,#mg-mobile-menu')) closeMenus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
  const settings = window.COACHING_SITE || {};
  const legacyAnchor = {home:'hero','about-me':'about','who-i-coach':'offer','how-i-coach':'offer','get-started':'start'}[location.hash.slice(1)];
  if (legacyAnchor && document.getElementById(legacyAnchor)) { history.replaceState(null,'',location.pathname+'#'+legacyAnchor); document.getElementById(legacyAnchor).scrollIntoView(); }
  $$('.mg-social-link').forEach(link => {
    const key = /youtube/i.test(link.getAttribute('aria-label')) ? 'youtube' : /tiktok/i.test(link.getAttribute('aria-label')) ? 'tiktok' : 'instagram';
    const url = settings.socials?.[key]; if (!url || !/^https:\/\//.test(url)) return;
    link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.removeAttribute('aria-disabled'); link.setAttribute('aria-label', key + ' (opens in a new tab)');
  });
  if (settings.portrait?.src && $('.about-portrait>div')) {
    const img = document.createElement('img'); img.src = settings.portrait.src; img.alt = settings.portrait.alt || settings.name; img.loading = 'lazy';
    img.addEventListener('load', () => $('.about-portrait>div')?.replaceWith(img));
  }
  // Contact stays attached to the real contact endpoint, with browser validation and retries.
  const dialog = $('#contact-dialog'), form = $('#contact-form'), feedback = $('#contact-feedback');
  let opener, contactBusy = false, contactId = null, contactGeneration = 0, contactEntrance = null;
  let contactDraftExpiry = 0;
  function clearContact() { if (!form) return; form.reset(); contactId = null; contactDraftExpiry = 0; form.querySelectorAll('input,textarea').forEach(f => window.CoachValidation.clearFieldError(f)); }
  function openContact() {
    if (!dialog) { location.assign('mailto:info@milangrubor.com'); return; }
    if (contactDraftExpiry && Date.now() >= contactDraftExpiry) clearContact();
    opener = document.activeElement; closeMenus(); if (!dialog.open) { dialog.showModal(); contactEntrance?.cancel(); if(!reduced.matches&&dialog.animate)contactEntrance=dialog.animate([{opacity:0,translate:'0 18px'},{opacity:1,translate:'0 0'}],{duration:260,easing:'cubic-bezier(.2,.7,.2,1)'}); }
  }
  dialog?.addEventListener('close',()=>{contactEntrance?.cancel();contactEntrance=null;});
  function closeContact() { if (dialog.open) dialog.close(); if (opener?.isConnected) opener.focus({preventScroll:true}); }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-open-contact],[data-contact-preview]')) { e.preventDefault(); openContact(); }
    if (e.target.closest('[data-close-contact]')) closeContact();
  });
  dialog?.addEventListener('click', e => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) closeContact(); } });
  form?.addEventListener('input', () => { contactDraftExpiry = Date.now() + 10*60000; if (!contactBusy) { contactId = null; feedback.textContent = ''; } });
  form?.querySelectorAll('input,textarea').forEach(f => f.addEventListener('input', () => window.CoachValidation.clearFieldError(f)));
  form?.addEventListener('submit', async e => {
    e.preventDefault(); if (contactBusy) return;
    const data = Object.fromEntries(new FormData(form)); data.salutation = '';
    for (const key of ['name','email','message']) data[key] = data[key].trim();
    const issue = window.CoachValidation.validateDetails(data, 'contact');
    if (issue) { const f = form.elements[issue.field]; window.CoachValidation.setFieldError(f, issue.code); f?.focus(); return; }
    contactBusy = true; const button = form.querySelector('[type=submit]'); const label = button.textContent; button.disabled = true; button.textContent = 'Sending…';
    form.querySelectorAll('input,textarea').forEach(f => f.disabled = true);
    contactId ||= window.CoachAPI.requestId(); const generation = contactGeneration;
    try {
      const result = await window.CoachAPI.contact(data, contactId);
      if (generation !== contactGeneration) return;
      if (result.preview) { feedback.textContent = 'This local preview has not sent your message.'; return; }
      feedback.dataset.kind = 'success'; feedback.textContent = 'Message sent. I’ll reply to ' + data.email + '.';
      clearContact();
    } catch (error) { if (generation === contactGeneration) { feedback.dataset.kind = 'error'; feedback.textContent = error.message; } }
    finally { contactBusy = false; button.disabled = false; button.textContent = label; form.querySelectorAll('input,textarea').forEach(f => f.disabled = false); }
  });
  window.addEventListener('pagehide', () => { contactGeneration++; clearContact(); });
  window.CoachUI = {hideNewsletterCue(){},notify(message){ let n = $('#public-notice'); if (!n) { n = document.createElement('p'); n.id = 'public-notice'; n.setAttribute('role','status'); n.style.cssText = 'position:fixed;bottom:20px;left:20px;padding:12px 20px;background:var(--bg);color:var(--ink);border:1px solid var(--line);z-index:100'; document.body.append(n); } n.textContent = message; setTimeout(() => n.remove(), 6000); },openContact};
  // Match details[name] in browsers without native exclusive-details support too.
  $$('.offer-service-details details').forEach(item => item.addEventListener('toggle', () => { if (item.open) $$('.offer-service-details details').forEach(other => { if (other !== item) other.open = false; }); }));
  const phone = $('.app-phone'), demo = $('#offer-app');
  if (phone && demo) {
    function sizePhone() { demo.style.transform = 'scale(' + phone.clientWidth / 390 + ')'; }
    new ResizeObserver(sizePhone).observe(phone); sizePhone();
    demo.addEventListener('load', () => { const opening = $('#offer-app-opening'); if (opening) opening.hidden = true; });
    $('[data-reset-offer-app]')?.addEventListener('click', () => { $('#offer-app-opening').hidden = false; demo.src = window.MGPublicI18n?.demoUrl() || '/assets/public/app-example.html'; });
  }
  // Search and categories share one state, on both the FAQ and privacy pages.
  const faqRows = $$('.faq-question'), search = $('input[type=search]');
  if (faqRows.length) {
    let category = 'All';
    function filter() {
      const value = search?.value.trim().toLocaleLowerCase() || ''; let count = 0;
      faqRows.forEach(row => { const match = (category === 'All' || row.dataset.topic === category) && row.textContent.toLocaleLowerCase().includes(value); row.hidden = !match; if (match) count++; if (value) row.open = match; });
      const kind = $('.privacy-as-faq') ? 'topic' : 'question'; const countEl = $('.faq-count'); if (countEl) countEl.textContent = count + ' ' + kind + (count === 1 ? '' : 's') + ' found';
      const empty = $('.faq-empty'); if (empty) empty.hidden = count > 0;
      const clear = $('[data-action=clear-search]'); if (clear) clear.hidden = !value;
    }
    document.addEventListener('click', e => {
      const c = e.target.closest('[data-category]');
      if (c) { category = c.dataset.category; $$('[data-category]').forEach(b => b.setAttribute('aria-pressed',String(b === c))); filter(); }
      if (e.target.closest('[data-action=clear-search],[data-action=reset-search]')) { if (search) search.value = ''; category = 'All'; $$('[data-category]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.category === 'All'))); filter(); search?.focus(); }
    });
    search?.addEventListener('input', filter);
    window.addEventListener('mg:languagechange',()=>queueMicrotask(filter));
    window.addEventListener('mg:publiclanguage-ready',()=>queueMicrotask(filter)); filter();
  }
  $$('[data-snippet-question]').forEach(button => button.addEventListener('click', () => {
    const item = $('#home-answer-' + button.dataset.snippetQuestion); if (!item) return;
    $$('[data-snippet-question]').forEach(b => b.setAttribute('aria-pressed',String(b === button)));
    $('#snippet-answer').textContent = item.content?.textContent || item.textContent;
    $('.snippet-window').setAttribute('aria-labelledby',button.id);
    if (!reduced.matches) $('#snippet-answer').animate([{opacity:0,transform:'translateY(-20px)'},{opacity:1,transform:'translateY(0)'}],{duration:350,easing:'ease-out'});
  }));
})();
