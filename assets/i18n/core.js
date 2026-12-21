/** Shared interface language state. Serbian is displayed in Latin script. */
export const LANGUAGES = Object.freeze([
  Object.freeze(['en', 'English']), Object.freeze(['de', 'Deutsch']),
  Object.freeze(['fr', 'Français']), Object.freeze(['sr', 'Srpski'])
]);
const supported = new Set(LANGUAGES.map(([code]) => code));
const storageKeys = ['mg-language', 'mg_app_language', 'mg-questionnaire-language'];
const languageMemory = new WeakMap();
const languageCode = value => {
  const code = String(value ?? '').trim().toLowerCase().replaceAll('_', '-').split('-')[0];
  return supported.has(code) ? code : null;
};
export const normalizeLanguage = (value, fallback = 'en') => languageCode(value) || languageCode(fallback) || 'en';
export const localeFor = language => ({en:'en-GB', de:'de-DE', fr:'fr-FR', sr:'sr-Latn-RS'})[normalizeLanguage(language)];
const browser = () => globalThis.window;
const storage = () => { try { return browser()?.localStorage || globalThis.localStorage; } catch { return null; } };
const languageOwner = () => browser() || globalThis;
const explicitLanguage = () => {
  try { return languageCode(new URL(browser()?.location?.href || globalThis.location?.href).searchParams.get('lang')); } catch { return null; }
};
export function getLanguage() {
  const explicit = explicitLanguage(), remembered = languageMemory.get(languageOwner());
  // Keep the user's choice available when browser storage is blocked or full.
  // A new explicit URL choice still wins after in-page navigation.
  if (remembered && remembered.explicit === explicit) return remembered.language;
  if (explicit) return explicit;
  for (const key of storageKeys) {
    try { const saved = languageCode(storage()?.getItem(key)); if (saved) return saved; } catch {}
  }
  const documentLanguage = languageCode((browser()?.document || globalThis.document)?.documentElement?.dataset.language);
  return remembered?.language || documentLanguage || 'en';
}
export function setLanguage(value, {persist = true, updateUrl = true, notify = true} = {}) {
  const language = normalizeLanguage(value), win = browser(), doc = win?.document || globalThis.document;
  if (persist) for (const key of storageKeys) { try { storage()?.setItem(key, language); } catch {} }
  if (doc?.documentElement) {
    doc.documentElement.lang = language === 'sr' ? 'sr-Latn' : language;
    doc.documentElement.dataset.language = language;
  }
  if (updateUrl) try {
    const url = new URL(win?.location?.href);
    if (url.searchParams.has('lang') && url.searchParams.get('lang') !== language) {
      url.searchParams.set('lang', language);
      win.history.replaceState(win.history.state, '', url.href);
    }
  } catch {}
  languageMemory.set(languageOwner(), {language, explicit:explicitLanguage()});
  if (notify && win?.dispatchEvent && win.CustomEvent) win.dispatchEvent(new win.CustomEvent('mg:languagechange', {detail:{language}}));
  return language;
}
export function subscribeLanguage(callback) {
  const win = browser();
  if (!win?.addEventListener) return () => {};
  const changed = event => callback(normalizeLanguage(event.detail?.language), event);
  const stored = event => {
    if (event.key !== 'mg-language' && event.key !== null) return;
    languageMemory.delete(languageOwner());
    const language = explicitLanguage() || languageCode(event.newValue) || getLanguage();
    setLanguage(language, {persist:false, updateUrl:false, notify:false});
    callback(language, event);
  };
  win.addEventListener('mg:languagechange', changed);
  win.addEventListener('storage', stored);
  return () => { win.removeEventListener('mg:languagechange', changed); win.removeEventListener('storage', stored); };
}

/** Carry the language between first-party pages and subdomains without relying on storage. */
export function languageHref(value, language = getLanguage()) {
  const original = String(value ?? '');
  try {
    const base = new URL(browser()?.location?.href || globalThis.location?.href || 'https://milangrubor.com/');
    const url = new URL(original, base);
    const firstParty = url.origin === base.origin || url.hostname === 'milangrubor.com' || url.hostname.endsWith('.milangrubor.com');
    if (!firstParty || !['https:', 'http:'].includes(url.protocol)) return original;
    url.searchParams.set('lang', normalizeLanguage(language));
    return /^[a-z][a-z\d+.-]*:/iu.test(original) || original.startsWith('//') ? url.href : url.pathname + url.search + url.hash;
  } catch { return original; }
}
