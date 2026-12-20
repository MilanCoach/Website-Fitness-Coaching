(() => {
  if (document.body.dataset.bookingRole !== 'guest') return;
  const editor = document.getElementById('booking-editor'); if (!editor) return;
  const heading = document.getElementById('booking-heading'); heading.textContent = 'Your introduction.';
  editor.dataset.managing = 'false';
  const actions = document.createElement('div'); actions.className = 'public-manage-actions';
  const change = document.createElement('button'); change.type = 'button'; change.className = 'button button-primary'; change.textContent = 'Change the time';
  const contact = document.createElement('a'); contact.href = 'mailto:info@milangrubor.com?subject=My%20coaching%20introduction'; contact.textContent = 'Contact me about this appointment';
  actions.append(change,contact); document.getElementById('booking-current').after(actions);
  const back = document.createElement('button'); back.type = 'button'; back.className = 'public-manage-back'; back.textContent = 'Keep my current appointment'; back.hidden = true;
  editor.append(back);
  change.onclick = () => { editor.dataset.managing = 'true'; heading.textContent = 'Find a new time.'; back.hidden = false; document.getElementById('reschedule-calendar')?.scrollIntoView({block:'start'}); };
  back.onclick = () => { editor.dataset.managing = 'false'; heading.textContent = 'Your introduction.'; back.hidden = true; change.focus(); };
})();
