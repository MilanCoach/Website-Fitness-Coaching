import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {initPublicI18n,translatePublicText} from '../assets/public/i18n.js';
import {setLanguage} from '../assets/i18n/core.js';

const source = name => readFile(new URL('../' + name,import.meta.url),'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(markup, path = '/') {
  const dom = new JSDOM(markup,{url:'https://milangrubor.com' + path,runScripts:'outside-only',pretendToBeVisual:true});
  const previous = globalThis.window;
  globalThis.window = dom.window;
  return {dom,win:dom.window,doc:dom.window.document,close(){dom.window.MGPublicI18n?.dispose();dom.window.close();globalThis.window=previous;}};
}

test('all public pages switch through four languages and restore the exact English content',async () => {
  assert.equal(translatePublicText('Coaching','sr'),'Coaching');
  for (const file of ['index.html','faq.html','application.html','privacy-policy.html','legal-notice.html']) {
    const f = fixture(await source(file), '/' + file);
    try {
      const original = f.doc.body.textContent, originalTitle = f.doc.title;
      initPublicI18n(f.doc);
      for (const language of ['de','fr','sr']) {
        const selector = f.doc.querySelector('.mg-language select');
        assert.ok(selector,file + ' has a language selector');
        selector.value=language;selector.dispatchEvent(new f.win.Event('change',{bubbles:true}));
        assert.equal(f.doc.documentElement.lang,language === 'sr' ? 'sr-Latn' : language);
        assert.equal(f.win.localStorage.getItem('mg-language'),language);
        assert.ok([...selector.options].every(option => !option.disabled));
        assert.notEqual(f.doc.body.textContent,original,file + ' changes its body');
        assert.equal(f.doc.title,translatePublicText(originalTitle,language),file + ' localizes its page title');
      }
      setLanguage('en');
      assert.equal(f.doc.body.textContent,original,file + ' restores all original source text');
      assert.equal(f.doc.title,originalTitle);
    } finally {f.close();}
  }
});

test('the published onboarding step uses the approved source and translates its complete paragraph',async () => {
  const f=fixture(await source('index.html'));
  try {
    const paragraph=f.doc.querySelector('.enquiry-after > div:nth-of-type(2) p');
    const english="Fill out a quick questionnaire, set up your app and I'll take it from there.";
    assert.equal(paragraph.textContent,english);
    initPublicI18n(f.doc);
    for (const language of ['de','fr','sr']) {
      setLanguage(language);
      assert.notEqual(paragraph.textContent,english);
      assert.equal(paragraph.textContent,translatePublicText(english,language));
    }
    setLanguage('en');
    assert.equal(paragraph.textContent,english);
  } finally {f.close();}
});

test('the approved contact wording retains its working inline action in every language',async () => {
  const f=fixture(await source('index.html'));
  try {
    initPublicI18n(f.doc);
    for (const language of ['en','de','fr','sr']) {
      setLanguage(language);
      const sentence=f.doc.querySelector('[data-contact-sentence]');
      assert.equal(sentence.textContent,translatePublicText(sentence.dataset.contactSentence,language));
      const button=sentence.querySelector('button[data-open-contact]');
      assert.ok(button,language+' keeps the contact action');
      let opened=false;
      f.doc.addEventListener('click',event=>{if(event.target.closest('[data-open-contact]'))opened=true;},{once:true});
      button.click();
      assert.equal(opened,true);
    }
  } finally {f.close();}
});

test('translation preserves visitor input, identifiers, private output and the source of dynamic controls',async () => {
  const f = fixture('<main><label>Name<input name="name" value="Home"></label><textarea>Training</textarea><p data-preserve-language>Contact me</p><p translate="no">Today</p><dl id="introduction-result-summary"><dt>Name</dt><dd>Training</dd></dl><button title="Send message">Send message</button></main>');
  try {
    initPublicI18n(f.doc);setLanguage('fr');
    assert.equal(f.doc.querySelector('input').value,'Home');
    assert.equal(f.doc.querySelector('textarea').value,'Training');
    assert.equal(f.doc.querySelector('[data-preserve-language]').textContent,'Contact me');
    assert.equal(f.doc.querySelector('dd').textContent,'Training');
    assert.equal(f.doc.querySelector('[translate=no]').textContent,'Today');
    const control=f.doc.createElement('button');control.textContent='Send message';f.doc.querySelector('main').append(control);await tick();
    assert.equal(control.textContent,'Envoyer le message');
    setLanguage('de');assert.equal(control.textContent,'Nachricht senden');
    setLanguage('en');assert.equal(control.textContent,'Send message');
    assert.equal(f.doc.querySelector('button').title,'Send message');
    assert.match(translatePublicText('Message sent. I’ll reply to person@example.org.','sr'),/person@example\.org\.$/);
  } finally {f.close();}
});

test('language follows first-party navigation and demo messages while external and hash links retain their targets',() => {
  const f = fixture('<a id="application" href="/application.html#details">Apply</a><a id="app" href="https://app.milangrubor.com/client?view=settings#language">App</a><a id="same" href="/#offer">Coaching</a><a id="hash" href="#offer">Coaching</a><a id="email" href="mailto:info@milangrubor.com">Email</a><a id="stripe" href="https://billing.stripe.com/p/session">Billing</a><iframe id="offer-app" data-app-role="offer" src="/assets/public/app-example.html"></iframe>');
  try {
    const messages=[],api=initPublicI18n(f.doc);
    f.doc.querySelector('iframe').contentWindow.postMessage=(...args)=>messages.push(args);
    setLanguage('sr');
    assert.equal(f.doc.getElementById('application').getAttribute('href'),'/application.html?lang=sr#details');
    assert.equal(f.doc.getElementById('app').getAttribute('href'),'https://app.milangrubor.com/client?view=settings&lang=sr#language');
    assert.equal(f.doc.getElementById('same').getAttribute('href'),'/#offer');
    assert.equal(f.doc.getElementById('hash').getAttribute('href'),'#offer');
    assert.equal(f.doc.getElementById('email').getAttribute('href'),'mailto:info@milangrubor.com');
    assert.equal(f.doc.getElementById('stripe').getAttribute('href'),'https://billing.stripe.com/p/session');
    assert.equal(api.navigationUrl('/faq.html'),'/faq.html?lang=sr');
    assert.equal(api.demoUrl(),'/assets/public/app-example.html?lang=sr');
    assert.equal(messages.at(-1)[0].language,'sr');
    assert.equal(messages.at(-1)[0].channel,'mg-real-app');
    assert.equal(messages.at(-1)[1],'https://milangrubor.com');
  } finally {f.close();}
});

test('booking, messages and newsletter requests carry the current interface language',async () => {
  const f = fixture('<main></main>');
  try {
    const calls=[];
    f.win.COACHING_SITE={backend:{mode:'live'}};
    f.win.CoachingTurnstile={challenge:async()=> 'test-token'};
    f.win.fetch=async(path,options)=>{calls.push({path,body:JSON.parse(options.body)});return {ok:true,json:async()=>({ok:true})};};
    f.win.eval(await source('assets/api-client.js'));
    initPublicI18n(f.doc);setLanguage('fr');
    for (const method of ['book','contact','requestContact','subscribe']) await f.win.CoachAPI[method]({email:'person@example.org'},'example-id');
    assert.equal(calls.length,4);
    assert.ok(calls.every(call=>call.body.language==='fr'));
    assert.ok(calls.every(call=>call.body.email==='person@example.org'));
  } finally {f.close();}
});

test('email-link language survives booking URL cleanup when browser storage is blocked',async () => {
  const f=fixture('<main><h1>Let’s get to know each other.</h1><a href="/faq.html">FAQ</a></main>','/application.html?lang=sr-Latn');
  try {
    Object.defineProperty(f.win,'localStorage',{get(){throw new f.win.DOMException('Blocked','SecurityError');}});
    f.win.matchMedia=()=>({matches:false,addEventListener(){}});
    f.win.eval(await source('assets/public/appearance.js'));
    f.win.history.replaceState(null,'','/application.html#details');
    const api=initPublicI18n(f.doc);
    assert.equal(api.language,'sr');
    assert.equal(f.doc.querySelector('h1').textContent,'Hajde da se upoznamo.');
    setLanguage('de');
    assert.equal(api.language,'de');
    assert.equal(f.doc.querySelector('a').getAttribute('href'),'/faq.html?lang=de');
  } finally {f.close();}
});

test('inline validation and native field validity follow language changes without editing the submitted value',async () => {
  const f=fixture('<form><label>Email<input id="email" name="email" value="not-an-email"></label></form>');
  try {
    f.win.eval(await source('assets/validation.js'));
    initPublicI18n(f.doc);setLanguage('fr');
    const input=f.doc.getElementById('email');f.win.CoachValidation.setFieldError(input,'invalid_email');
    assert.equal(input.validationMessage,'L’adresse e-mail saisie n’est pas valide.');
    setLanguage('sr');
    assert.equal(input.validationMessage,'Uneta mejl adresa nije ispravna.');
    assert.equal(f.doc.getElementById('email-error').textContent,input.validationMessage);
    assert.equal(input.value,'not-an-email');
  } finally {f.close();}
});

test('FAQ search matches translated questions and retains language-independent category values',async () => {
  const f = fixture(await source('faq.html'),'/faq.html');
  try {
    f.win.matchMedia=()=>({matches:true});
    f.win.CoachValidation={clearFieldError(){}};
    f.win.eval(await source('assets/public/shell.js'));
    initPublicI18n(f.doc);setLanguage('sr');await tick();
    const search=f.doc.querySelector('input[type=search]');search.value='teretana';search.dispatchEvent(new f.win.Event('input',{bubbles:true}));await tick();
    const visible=[...f.doc.querySelectorAll('.faq-question')].filter(row=>!row.hidden);
    assert.ok(visible.some(row=>row.dataset.questionId==='faq-02'));
    assert.equal(f.doc.querySelector('[data-category="Training"]').dataset.category,'Training');
    assert.match(f.doc.querySelector('.faq-count').textContent,/pronađen/);
  } finally {f.close();}
});
