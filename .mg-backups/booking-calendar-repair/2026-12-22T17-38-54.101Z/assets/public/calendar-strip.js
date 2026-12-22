(() => {
  const Base = window.CoachCalendar;
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; };
  class PublicStripCalendar extends Base {
    render(message = '', retry = false) {
      this.displayMessage = message; this.displayRetry = retry;
      const scroll = this.host.querySelector('.date-strip')?.scrollLeft || 0;
      this.host.dataset.state = message ? retry ? 'error' : 'loading' : 'ready';
      this.host.setAttribute('aria-busy',String(!!message && !retry)); this.host.replaceChildren();
      const head = make('div','calendar-head'), title = make('h2','',this.month.toLocaleDateString((window.MGPublicI18n?.locale || 'en-GB'),{month:'long',year:'numeric'})), nav = make('div','calendar-nav');
      for (const [direction,label] of [[-1,'Previous month'],[1,'Next month']]) {
        const b = make('button','calendar-month-arrow',direction < 0 ? '‹' : '›'); b.type = 'button'; b.setAttribute('aria-label',label); b.disabled = direction < 0 ? this.offset <= 0 : this.offset >= 11;
        b.onclick = () => { this.offset += direction; this.month.setMonth(this.month.getMonth() + direction); this.releaseSelection(); this.selectedDay = null; this.slots = []; this.load(true); }; nav.append(b);
      }
      head.append(title,nav); const days = make('div','date-strip'); days.setAttribute('aria-label','Available dates');
      const last = new Date(this.month.getFullYear(),this.month.getMonth()+1,0).getDate();
      for (let day = 1; day <= last; day++) {
        const date = new Date(this.month.getFullYear(),this.month.getMonth(),day,12), key = this.dayKey(date), b = make('button','calendar-day'); b.type = 'button'; b.disabled = !!message || !this.slots.some(s => this.dayKey(s) === key); b.setAttribute('aria-pressed',String(key === this.selectedDay)); b.setAttribute('aria-label',date.toLocaleDateString((window.MGPublicI18n?.locale || 'en-GB'),{weekday:'long',day:'numeric',month:'long',year:'numeric'}));
        b.append(make('small','',date.toLocaleDateString((window.MGPublicI18n?.locale || 'en-GB'),{weekday:'short'})),make('strong','',String(day)));
        b.onclick = () => { if (key !== this.selectedDay) this.releaseSelection(); this.selectedDay = key; this.render(); this.host.querySelector('.calendar-day[aria-pressed=true]')?.focus({preventScroll:true}); }; days.append(b);
      }
      const times = make('div','calendar-times'); times.style.cssText = 'border-top:1px solid var(--line);padding-top:25px';
      const dateLabel = this.selectedDay ? new Date(this.selectedDay + 'T12:00:00').toLocaleDateString((window.MGPublicI18n?.locale || 'en-GB'),{weekday:'long',day:'numeric',month:'long'}) : 'Choose a day'; times.append(make('h2','calendar-times-title',dateLabel));
      if (message || !this.slots.length) {
        const status = make('p','calendar-status',message || 'No available times this month. Try the next month.'); status.setAttribute('role','status'); times.append(status);
        if (retry) { const b = make('button','btn secondary','Try again'); b.type = 'button'; b.onclick = () => this.load(true); times.append(b); }
      } else {
        this.renderHoldStatus(times);
        const grid = make('div','strip-times');
        for (const slot of this.slots.filter(s => this.dayKey(s) === this.selectedDay)) {
          const b = make('button','calendar-time-button',new Date(slot).toLocaleTimeString((window.MGPublicI18n?.locale || 'en-GB'),{hour:'2-digit',minute:'2-digit',timeZone:this.timeZone})); b.type = 'button'; b.setAttribute('aria-pressed',String(slot === this.selected)); b.classList.toggle('is-selected',slot === this.selected); b.onclick = () => this.select(slot); grid.append(b);
        }
        times.append(grid);
      }
      this.host.append(head,days,times,make('p','calendar-timezone','Times in ' + this.timeZone.replaceAll('_',' ') + '.')); days.scrollLeft = scroll;
      days.addEventListener('keydown', event => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
        const available = [...days.querySelectorAll('button:not(:disabled)')];
        const index = available.indexOf(document.activeElement); if (index < 0) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : Math.max(0,Math.min(available.length - 1,index + (event.key === 'ArrowRight' ? 1 : -1)));
        available[next]?.focus();
      });
      this.revealSelectedDay();
    }
    revealSelectedDay() {
      const reveal = () => {
        const days = this.host.querySelector('.date-strip'), active = days?.querySelector('[aria-pressed=true]');
        if (!days?.isConnected || !active || !days.clientWidth) return;
        const strip = days.getBoundingClientRect(), selected = active.getBoundingClientRect();
        if (selected.left < strip.left || selected.right > strip.right) days.scrollLeft += selected.left - strip.left;
      };
      requestAnimationFrame(reveal);
      document.fonts?.ready.then(reveal);
    }
  }
  window.PublicStripCalendar = PublicStripCalendar;
})();
