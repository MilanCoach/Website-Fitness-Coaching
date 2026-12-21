import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const source = async file => readFile(new URL('../'+file,import.meta.url),'utf8');
const app = await source('application.html'), home = await source('index.html');
const scripts = await Promise.all(['assets/vendor/libphonenumber-max.js','assets/validation.js','assets/calendar.js','assets/public/calendar-strip.js','assets/public/introduction.js','assets/public/approved-layouts.js'].map(source));
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(markup = app, mobile = true) {
  const dom = new JSDOM(markup,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://coaching.example/application.html'});
  const w = dom.window, calls = {messages:[],bookings:[],released:[]};
  w.matchMedia = query => ({matches:query.includes('760') ? mobile : true,addEventListener(){}});
  w.scrollTo = () => {}; w.performance.getEntriesByType = () => [];
  w.CoachingTurnstile = {prepare:async () => {}};
  w.CoachAPI = {preview:false,requestId:() => 'test-only-request',availability:async () => ({slots:[]}),releaseHold:async value => {calls.released.push(value);return {ok:true};},hold:async value => ({ok:true,holdToken:value.holdToken,expiresAt:Date.now()+900000}),requestContact:async value => {calls.messages.push(value);return {ok:true};},book:async value => {calls.bookings.push(value);return {ok:true,emailVerificationRequired:true};}};
  return {dom,w,doc:w.document,calls,close:() => w.close()};
}
function submit(w,form) {form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}
function input(w,field,value) {field.value=value;field.dispatchEvent(new w.Event('input',{bubbles:true}));}

test('message introduction carries and edits the details note without truncating the existing 450-character API field',async () => {
  const f = fixture(); try {
    for (const script of scripts) f.w.eval(script);
    const form = f.doc.querySelector('[data-form=details]'), message = f.doc.querySelector('[data-form=messaging]');
    input(f.w,form.elements.name,'Milan Test');input(f.w,form.elements.email,'test@example.org');
    const note = 'I would like to discuss my training. '.repeat(9);
    input(f.w,form.elements.message,note);submit(f.w,form);
    assert.equal(f.doc.querySelector('[data-introduction-stage=method]').hidden,false);
    f.doc.querySelector('[data-format-direct=messaging]').click();
    assert.equal(message.elements.goals.value,note);
    const edited = note+'One question.'; input(f.w,message.elements.goals,edited);
    assert.equal(form.elements.message.value,edited);
    input(f.w,message.elements.phone,'+4915204380224');submit(f.w,message);await tick();
    assert.equal(f.calls.messages.length,1);assert.equal(f.calls.messages[0].message,edited);
    assert.equal(f.calls.messages[0].goals,'');assert.equal(f.calls.bookings.length,0);
    assert.equal(f.doc.querySelector('[data-introduction-stage=complete]').hidden,false);
  } finally {f.close();}
});

test('missing detail errors stay inline and focus the first field; nonempty invalid entries keep strict validation',() => {
  const f = fixture(); try {
    for (const script of scripts) f.w.eval(script);
    const form = f.doc.querySelector('[data-form=details]'); submit(f.w,form);
    assert.equal(f.doc.activeElement,form.elements.name);
    assert.equal(f.doc.getElementById('introduction-name-error').textContent,'Please enter your name.');
    input(f.w,form.elements.name,'Name');submit(f.w,form);
    assert.equal(f.doc.activeElement,form.elements.email);
    assert.equal(f.doc.getElementById('introduction-email-error').textContent,'Please enter your email address.');
    input(f.w,form.elements.email,'not-an-email');submit(f.w,form);
    assert.equal(form.elements.email.getAttribute('aria-invalid'),'true');
    assert.equal(f.doc.querySelector('[data-introduction-stage=method]').hidden,true);
  } finally {f.close();}
});

test('mobile FAQ answers come from the full homepage templates and the desktop answer controls remain available',() => {
  const f = fixture(home); try {
    f.w.eval(scripts[5]);
    const questions = [...f.doc.querySelectorAll('.snippet-mobile-questions details')];
    assert.equal(questions.length,5);
    for (const [index,question] of [...f.doc.querySelectorAll('[data-snippet-question]')].entries()) {
      assert.equal(questions[index].querySelector('summary').textContent,question.textContent);
      assert.equal(questions[index].querySelector('p').textContent,f.doc.getElementById('home-answer-'+question.dataset.snippetQuestion).content.textContent.trim());
    }
    assert.ok(f.doc.getElementById('snippet-answer-region'));
    assert.equal(f.doc.querySelector('.about-person-column').previousElementSibling.id,'about-title');
    assert.ok(f.doc.querySelector('#mg-mobile-menu .mg-utilities'));
  } finally {f.close();}
});

test('the mobile nested theme chooser keeps the navigation open and contact closure can return to the menu trigger',() => {
  const f = fixture(home);try {
    f.w.eval(scripts[5]);
    const menu=f.doc.getElementById('mg-mobile-menu'),theme=f.doc.getElementById('mg-theme-menu'),trigger=f.doc.querySelector('.mg-theme-trigger');
    menu.hidden=false;trigger.click();
    assert.equal(menu.hidden,false);assert.equal(theme.hidden,false);assert.equal(trigger.getAttribute('aria-expanded'),'true');
    trigger.click();assert.equal(theme.hidden,true);assert.equal(menu.hidden,false);
    f.doc.querySelector('#mg-mobile-menu [data-open-contact]').click();menu.hidden=true;
    f.doc.getElementById('contact-dialog').dispatchEvent(new f.w.Event('close'));
    assert.equal(f.doc.activeElement,f.doc.querySelector('.mg-menu-trigger'));
  }finally{f.close();}
});

test('calendar preselects only the first available day; changing days clears and releases the actual time hold',async () => {
  const f = fixture('<div id="calendar"></div>'); try {
    f.w.eval(scripts[2]);f.w.eval(scripts[3]);
    const selected = [], calendar = new f.w.PublicStripCalendar(f.doc.getElementById('calendar'),value => selected.push(value));
    calendar.month = new f.w.Date(2030,0,1);
    f.w.CoachAPI.availability = async () => ({slots:['2030-01-21T12:00:00.000Z','2030-01-22T13:00:00.000Z']});
    await calendar.load();
    assert.equal(calendar.selectedDay,'2030-01-21');assert.equal(calendar.selected,null);
    assert.equal(f.doc.querySelectorAll('.calendar-time-button[aria-pressed=true]').length,0);
    const days = f.doc.querySelector('.date-strip'), active = days.querySelector('[aria-pressed=true]');
    let scroll = 0;
    Object.defineProperty(days,'clientWidth',{value:360});Object.defineProperty(days,'scrollLeft',{get:() => scroll,set:value => {scroll=value;}});
    days.getBoundingClientRect = () => ({left:0,right:360});active.getBoundingClientRect = () => ({left:1400-scroll,right:1468-scroll});
    calendar.revealSelectedDay();await new Promise(resolve => setTimeout(resolve,30));assert.equal(scroll,1400);
    await calendar.select(calendar.slots[0]);assert.ok(calendar.holdToken);
    f.doc.querySelectorAll('.calendar-day:not(:disabled)')[1].click();
    assert.equal(calendar.selected,null);assert.equal(calendar.holdToken,'');assert.equal(selected.at(-1),null);
    assert.equal(f.calls.released.length,1);
    const available = f.doc.querySelectorAll('.calendar-day:not(:disabled)');available[0].focus();
    available[0].dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));
    assert.equal(f.doc.activeElement,available[1]);assert.equal(calendar.selected,null);
  } finally {f.close();}
});

test('newsletter description precedes the original accessible email input and legal footer has the approved copyright',async () => {
  for (const file of ['index.html','faq.html','legal-notice.html','privacy-policy.html']) {
    const dom = new JSDOM(await source(file));try {
      const doc = dom.window.document, form = doc.getElementById('newsletter-form');
      assert.equal(form.firstElementChild.id,'newsletter-description');
      assert.ok(doc.querySelector('label[for=newsletter-email]'));
      assert.equal(doc.querySelector('.mg-footer-bottom p').textContent,'© 2026 Milan Grubor Coaching. All rights reserved.');
      assert.equal(doc.querySelectorAll('.offer-service-details details[open]').length,0);
    } finally {dom.window.close();}
  }
});
