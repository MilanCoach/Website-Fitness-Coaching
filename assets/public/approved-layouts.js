/* Presentation only. API requests stay with the existing public website handlers. */
(() => {
  'use strict';
  const narrow = matchMedia('(max-width:760px)');
  const utilities = document.querySelector('.mg-header-actions>.mg-utilities');
  const menu = document.getElementById('mg-mobile-menu');
  let settings;
  if (utilities && menu) {
    const contact = document.createElement('div'); contact.className = 'approved-menu-contact';
    const button = document.createElement('button'); button.type = 'button'; button.dataset.openContact = ''; button.textContent = 'Contact me'; contact.append(button);
    settings = document.createElement('div'); settings.className = 'approved-menu-settings'; menu.append(contact,settings);
  }
  const title = document.getElementById('about-title');
  const portrait = document.querySelector('.about-person-column');
  const copy = document.querySelector('.about-chosen-copy');
  function responsive() {
    if (utilities && settings) {
      if (narrow.matches) settings.append(utilities);
      else document.querySelector('.mg-header-actions').prepend(utilities);
    }
    if (title && portrait && copy) {
      if (narrow.matches) portrait.before(title);
      else copy.prepend(title);
    }
  }
  narrow.addEventListener('change',responsive); responsive();
  // Theme controls now live inside the mobile menu. Keep that containing menu
  // open when its nested theme chooser is toggled.
  document.addEventListener('click',event => {
    const trigger = event.target.closest('.mg-theme-trigger');
    if (!trigger?.closest('#mg-mobile-menu')) return;
    event.preventDefault(); event.stopPropagation();
    const choices = document.getElementById(trigger.getAttribute('aria-controls'));
    choices.hidden = !choices.hidden; trigger.setAttribute('aria-expanded',String(!choices.hidden));
  },true);
  let returnToMenu = false;
  document.addEventListener('click',event => {
    if (event.target.closest('#mg-mobile-menu [data-open-contact]')) returnToMenu = true;
  },true);
  document.getElementById('contact-dialog')?.addEventListener('close',() => {
    if (returnToMenu) document.querySelector('.mg-menu-trigger')?.focus({preventScroll:true});
    returnToMenu = false;
  });

  const questions = document.querySelector('.snippet-questions');
  if (questions) {
    const mobile = document.createElement('div'); mobile.className = 'snippet-mobile-questions';
    for (const question of questions.querySelectorAll('[data-snippet-question]')) {
      const template = document.getElementById('home-answer-' + question.dataset.snippetQuestion);
      if (!template) continue;
      const details = document.createElement('details'), summary = document.createElement('summary'), answer = document.createElement('p');
      summary.textContent = question.textContent; answer.textContent = template.content.textContent.trim(); details.append(summary,answer); mobile.append(details);
    }
    questions.after(mobile);
  }
})();
