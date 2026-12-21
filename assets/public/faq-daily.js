(() => {
  'use strict';
  const pool = window.MGCoachingFAQ || [];
  const timeZone = 'Europe/Berlin';
  const count = 5;
  function dateKey(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {timeZone, year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(now);
    const get = type => parts.find(part => part.type === type).value;
    return get('year') + '-' + get('month') + '-' + get('day');
  }
  function choose(key, questions = pool, limit = count) {
    let seed = 2166136261;
    for (const character of 'MG Coaching daily FAQ|' + key + '|' + questions.map(item => item.id).join('|')) {
      seed ^= character.charCodeAt(0); seed = Math.imul(seed,16777619);
    }
    const random = () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let value = Math.imul(seed ^ seed >>> 15,1 | seed);
      value ^= value + Math.imul(value ^ value >>> 7,61 | value);
      return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
    const shuffled = [...questions];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [shuffled[index],shuffled[other]] = [shuffled[other],shuffled[index]];
    }
    return shuffled.slice(0,Math.max(0,Math.min(limit,shuffled.length)));
  }
  const api = Object.freeze({dateKey, choose, timeZone, count});
  window.MGCoachingFAQDaily = api;
  const host = document.querySelector('.snippet-questions');
  const answer = document.getElementById('snippet-answer');
  if (!host || !answer || !pool.length) return;
  let currentDay = '', selected = [], timer;
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  function activate(id) {
    const item = selected.find(question => question.id === id);
    if (!item) return;
    for (const button of host.querySelectorAll('[data-snippet-question]')) button.setAttribute('aria-pressed',String(button.dataset.snippetQuestion === id));
    answer.textContent = item.answer;
    answer.closest('.snippet-window')?.setAttribute('aria-labelledby','snippet-q-' + id);
  }
  function refresh() {
    const nextDay = dateKey();
    if (nextDay === currentDay) return;
    const activeId = host.querySelector('[aria-pressed=true]')?.dataset.snippetQuestion;
    selected = choose(nextDay);
    const desktop = document.createDocumentFragment(), mobileContent = document.createDocumentFragment();
    let mobile = document.querySelector('.snippet-mobile-questions');
    if (!mobile) { mobile = make('div','snippet-mobile-questions'); host.after(mobile); }
    const openIds = new Set([...mobile.querySelectorAll('details[open]')].map(item => item.dataset.faqId));
    for (const item of selected) {
      const button = make('button','snippet-question',item.question);
      button.type = 'button'; button.id = 'snippet-q-' + item.id;
      button.dataset.snippetQuestion = item.id;
      button.setAttribute('aria-controls','snippet-answer-region');
      button.setAttribute('aria-pressed','false');
      desktop.append(button);
      const details = make('details'); details.dataset.faqId = item.id;
      details.open = openIds.has(item.id);
      details.append(make('summary','',item.question),make('p','',item.answer)); mobileContent.append(details);
    }
    host.replaceChildren(desktop); mobile.replaceChildren(mobileContent);
    currentDay = nextDay;
    host.dataset.faqDay = currentDay; mobile.dataset.faqDay = currentDay;
    activate(selected.some(item => item.id === activeId) ? activeId : selected[0].id);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { refresh(); schedule(); },60000 - Date.now() % 60000 + 50);
  }
  document.addEventListener('click',event => {
    const button = event.target.closest('[data-snippet-question]');
    if (!button || !host.contains(button)) return;
    event.preventDefault(); activate(button.dataset.snippetQuestion);
  });
  function start() { refresh(); schedule(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
  document.addEventListener('visibilitychange',() => { if (!document.hidden) start(); });
  window.addEventListener('pageshow',start);
  window.addEventListener('focus',refresh);
})();
