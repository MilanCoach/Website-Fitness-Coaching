import {LANGUAGES, getLanguage, normalizeLanguage, setLanguage, subscribeLanguage, localeFor, languageHref} from '../i18n/core.js';
import {publicCopy} from './copy.js';
import {faqCopy} from './faq-copy.js';
import {flowCopy} from './flow-copy.js';
import {legalCopy} from './legal-copy.js';

const normal = value => String(value ?? '').replace(/\s+/gu, ' ').trim();
const rows = new Map([...publicCopy, ...faqCopy, ...flowCopy, ...Object.entries(legalCopy).map(([source, values]) => [source, ...values])].map(([source, ...values]) => [normal(source), [source, ...values]]));
const reverse = new Map();
for (const [source, values] of rows) for (const value of values) if (value) reverse.set(normal(value), source);
const languageIndex = language => ['en', 'de', 'fr', 'sr'].indexOf(normalizeLanguage(language));

/** Translate authored copy only. Values entered by visitors never pass through this function. */
export function translatePublicText(value, language = getLanguage()) {
  const raw = String(value ?? ''), key = normal(raw), source = rows.has(key) ? key : reverse.get(key) || key;
  const row = rows.get(source), index = languageIndex(language);
  if (index === 0 && row && key === normal(row[0])) return raw;
  let translated = row?.[index];
  if (!translated) {
    let match;
    if ((match = key.match(/^(\d+) (questions?|topics?) found$/))) {
      const count = match[1], topic = match[2].startsWith('topic');
      const one = Number(count) === 1, plural = new Intl.PluralRules('sr').select(Number(count));
      const serbian = topic ? {one:' pronađena tema',few:' pronađene teme',other:' pronađenih tema'} : {one:' pronađeno pitanje',few:' pronađena pitanja',other:' pronađenih pitanja'};
      translated = [key, count + (topic ? one ? ' Thema gefunden' : ' Themen gefunden' : one ? ' Frage gefunden' : ' Fragen gefunden'), count + (topic ? one ? ' sujet trouvé' : ' sujets trouvés' : one ? ' question trouvée' : ' questions trouvées'), count + serbian[plural]][index];
    } else if ((match = key.match(/^Times in (.+)\.$/))) {
      translated = ['Times in ', 'Zeiten in ', 'Horaires en ', 'Vremena su u zoni '][index] + match[1] + '.';
    } else if ((match = key.match(/^Message sent\. I’ll reply to (.+)\.$/))) {
      translated = ['Message sent. I’ll reply to ', 'Nachricht gesendet. Ich antworte dir an ', 'Message envoyé. Je te répondrai à ', 'Poruka je poslata. Odgovoriću ti na '][index] + match[1] + '.';
    } else if ((match = key.match(/^Open the confirmation link sent to (.+) within one hour to complete your booking\.$/))) {
      translated = [
        `Open the confirmation link sent to ${match[1]} within one hour to complete your booking.`,
        `Öffne innerhalb einer Stunde den Bestätigungslink, der an ${match[1]} geschickt wurde, um die Buchung abzuschließen.`,
        `Ouvre le lien de confirmation envoyé à ${match[1]} dans l’heure pour terminer ta réservation.`,
        `Otvori link za potvrdu poslat na ${match[1]} u roku od jednog sata da završiš zakazivanje.`
      ][index];
    } else if ((match = key.match(/^25-minute introduction · (Video call|WhatsApp audio)$/))) {
      translated = translatePublicText('25-minute introduction', language) + ' · ' + translatePublicText(match[1], language);
    } else if ((match = key.match(/^(Video call|WhatsApp audio) · 25 minutes · (.+)$/))) {
      translated = translatePublicText(match[1], language) + [' · 25 minutes · ', ' · 25 Minuten · ', ' · 25 minutes · ', ' · 25 minuta · '][index] + match[2];
    } else if ((match = key.match(/^(YouTube|TikTok|Instagram) — profile link not added yet$/))) {
      translated = match[1] + [' — profile link not added yet', ' — Profillink noch nicht hinterlegt', ' — lien du profil à venir', ' — link profila još nije dodat'][index];
    } else if ((match = key.match(/^(youtube|tiktok|instagram) \(opens in a new tab\)$/i))) {
      translated = match[1] + [' (opens in a new tab)', ' (öffnet in einem neuen Tab)', ' (s’ouvre dans un nouvel onglet)', ' (otvara se u novoj kartici)'][index];
    }
  }
  if (!translated) return raw;
  return (raw.match(/^\s*/u)?.[0] || '') + translated + (raw.match(/\s*$/u)?.[0] || '');
}

const protectedContent = 'script,style,noscript,code,pre,[contenteditable]:not([contenteditable="false"]),[data-preserve-language],[translate="no"],#introduction-result-summary dd,#booking-person,[data-contact-sentence]';
const excluded = protectedContent + ',textarea,input';
const attributes = ['aria-label', 'title', 'placeholder', 'alt'];
const selectors = '.mg-language select,select.language-select';

export function initPublicI18n(doc = document) {
  if (doc.defaultView.MGPublicI18n) return doc.defaultView.MGPublicI18n;
  const win = doc.defaultView, textMemory = new WeakMap(), attributeMemory = new WeakMap(), wiredFrames = new WeakSet();
  let language = getLanguage(), scheduled = false, disposed = false;
  const observer = new win.MutationObserver(() => schedule());
  function remember(map, node, value) {
    const previous = map.get(node);
    if (!previous || previous.output !== value) {
      map.set(node, {source:value, output:value});
    }
    return map.get(node);
  }
  function frameMessage(frame) {
    try { frame.contentWindow?.postMessage({channel:'mg-real-app',type:'language',language}, win.location.origin); } catch {}
  }
  function demoUrl(value = '/assets/public/app-example.html') {
    const url = new URL(value, win.location.href); url.searchParams.set('lang', language);
    return url.pathname + url.search + url.hash;
  }
  function syncFrames() {
    for (const frame of doc.querySelectorAll('iframe[data-app-role],iframe#offer-app')) {
      if (!wiredFrames.has(frame)) {
        wiredFrames.add(frame); frame.addEventListener('load', () => frameMessage(frame));
        const source = frame.getAttribute('src');
        if (source && source.includes('/assets/public/app-example.html')) frame.setAttribute('src',demoUrl(source));
      }
      frameMessage(frame);
    }
  }
  function syncLinks() {
    const current = new URL(win.location.href), canonical = path => path.replace(/index\.html$/u, '').replace(/\.html$/u, '').replace(/\/$/u, '');
    for (const link of doc.querySelectorAll('a[href]:not([download])')) {
      const raw = link.getAttribute('href'); if (!raw || raw.startsWith('#')) continue;
      try {
        const target = new URL(raw, current);
        if (target.origin === current.origin && target.hash && canonical(target.pathname) === canonical(current.pathname) && !target.search) continue;
        const next = languageHref(raw, language); if (next !== raw) link.setAttribute('href', next);
      } catch {}
    }
  }
  function refresh() {
    if (disposed) return;
    scheduled = false; observer.disconnect();
    const walker = doc.createTreeWalker(doc.documentElement, win.NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.parentElement || node.parentElement.closest(excluded) || !normal(node.nodeValue)) continue;
      const memory = remember(textMemory,node,node.nodeValue), value = translatePublicText(memory.source,language);
      if (value !== node.nodeValue) node.nodeValue = value;
      memory.output = value;
    }
    // Keep this authored inline contact action inside the existing translated sentence.
    for (const element of doc.querySelectorAll('[data-contact-sentence]')) {
      const value=translatePublicText(element.dataset.contactSentence,language);
      if(element.textContent===value&&element.querySelector('[data-open-contact]'))continue;
      const terms={en:/\bmessage\b/u,de:/\bschreib(?:en)?\b/u,fr:/m[’']écrire|écris-moi/u,sr:/\bpiši\b/u};
      const match=value.match(terms[normalizeLanguage(language)]||terms.en);
      if(!match){element.textContent=value;continue;}
      const button=doc.createElement('button');button.type='button';button.className='contact-word';button.dataset.openContact='';button.textContent=match[0];
      element.replaceChildren(doc.createTextNode(value.slice(0,match.index)),button,doc.createTextNode(value.slice(match.index+match[0].length)));
    }
    // Explicit authored values inside summaries sit beside visitor names and addresses.
    for (const element of doc.querySelectorAll('[data-public-copy]')) {
      const value = translatePublicText(element.dataset.publicCopy,language);
      if (element.textContent !== value) element.textContent = value;
    }
    for (const element of doc.querySelectorAll('[data-public-date]')) {
      const date = new Date(element.dataset.publicDate);
      if (!Number.isFinite(date.getTime())) continue;
      const value = new Intl.DateTimeFormat(localeFor(language),{dateStyle:'full',timeStyle:'short',...(element.dataset.publicTimezone ? {timeZone:element.dataset.publicTimezone} : {})}).format(date);
      if (element.textContent !== value) element.textContent = value;
    }
    for (const element of doc.querySelectorAll('[aria-label],[title],[placeholder],[alt],meta[name="description"]')) {
      if (element.closest(protectedContent)) continue;
      let memory = attributeMemory.get(element); if (!memory) { memory = new Map(); attributeMemory.set(element,memory); }
      for (const attribute of element.matches('meta[name="description"]') ? ['content'] : attributes) {
        const raw = element.getAttribute(attribute); if (raw === null) continue;
        const previous = memory.get(attribute);
        if (!previous || previous.output !== raw) memory.set(attribute,{source:raw,output:raw});
        const entry = memory.get(attribute), value = translatePublicText(entry.source,language);
        if (value !== raw) element.setAttribute(attribute,value);
        entry.output = value;
      }
    }
    for (const select of doc.querySelectorAll(selectors)) {
      for (const option of select.options) if (LANGUAGES.some(([code]) => code === option.value)) { option.disabled = false; option.textContent = option.value.toUpperCase(); }
      select.value = language;
    }
    for (const field of doc.querySelectorAll('input[aria-invalid="true"],textarea[aria-invalid="true"]')) {
      const error = doc.getElementById(field.id + '-error'); if (error?.textContent) field.setCustomValidity(error.textContent);
    }
    doc.documentElement.lang = language === 'sr' ? 'sr-Latn' : language;
    doc.documentElement.dataset.language = language;
    syncFrames(); syncLinks();
    observer.observe(doc.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
  }
  function schedule() { if (!scheduled && !disposed) { scheduled = true; win.queueMicrotask(refresh); } }
  const unsubscribe = subscribeLanguage(next => { language = next; refresh(); });
  const onChange = event => { if (event.target.matches?.(selectors)) setLanguage(event.target.value); };
  doc.addEventListener('change',onChange);
  const api = {
    text: value => translatePublicText(value,language), refresh, demoUrl, navigationUrl:value => languageHref(value,language),
    get language() { return language; }, get locale() { return localeFor(language); },
    dispose() { disposed = true; observer.disconnect(); unsubscribe(); doc.removeEventListener('change',onChange); }
  };
  win.MGPublicI18n = api;
  setLanguage(language,{notify:false}); refresh();
  win.dispatchEvent(new win.CustomEvent('mg:publiclanguage-ready',{detail:{language}}));
  return api;
}

if (typeof document !== 'undefined' && document.defaultView) initPublicI18n(document);
