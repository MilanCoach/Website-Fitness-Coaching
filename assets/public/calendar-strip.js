(() => {
  const Base = window.CoachCalendar;
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; };
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  let nextId = 0;
  class PublicStripCalendar extends Base {
    constructor(...args) {
      super(...args);
      this.railId = 'booking-dates-' + (++nextId);
      this.host.addEventListener('pointerdown', event => this.pointerDown(event));
      this.host.addEventListener('pointermove', event => this.pointerMove(event));
      this.host.addEventListener('pointerup', event => this.pointerUp(event));
      this.host.addEventListener('pointercancel', event => this.pointerUp(event, true));
      this.host.addEventListener('lostpointercapture', event => this.pointerUp(event, true));
      this.host.addEventListener('click', event => {
        if (performance.now() < (this.suppressClickUntil || 0) && event.target.closest('.calendar-days-viewport,.calendar-scrollbar')) {
          event.preventDefault(); event.stopImmediatePropagation();
        }
      }, true);
      window.addEventListener('resize', () => this.updateRail());
    }
    reducedMotion() { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; }
    maxScroll() { return Math.max(0, (this.days?.scrollWidth || 0) - (this.days?.clientWidth || 0)); }
    dayStep() {
      const buttons = this.days?.children;
      const step = buttons?.length > 1 && buttons[1].offsetLeft - buttons[0].offsetLeft;
      const width = buttons?.[0]?.getBoundingClientRect().width;
      return step || (width ? width + 9 : 83);
    }
    stopMotion() {
      cancelAnimationFrame(this.motionFrame);
      this.motionFrame = 0; this.motion = null;
      this.days?.classList.remove('is-animating');
    }
    animateTo(value, duration = 650) {
      this.stopMotion();
      if (!this.days) return;
      const start = this.days.scrollLeft, target = clamp(value, 0, this.maxScroll());
      if (this.reducedMotion() || Math.abs(target - start) < 1) { this.days.scrollLeft = target; this.updateRail(); return; }
      const motion = this.motion = {target, started:performance.now()};
      this.days.classList.add('is-animating');
      const frame = now => {
        if (this.motion !== motion || !this.days.isConnected) return;
        const progress = clamp((now - motion.started) / duration, 0, 1);
        // A quick start and a long, gentle deceleration, like a spinning wheel.
        this.days.scrollLeft = start + (target - start) * (1 - (1 - progress) ** 5);
        this.updateRail();
        if (progress < 1) this.motionFrame = requestAnimationFrame(frame);
        else this.stopMotion();
      };
      this.motionFrame = requestAnimationFrame(frame);
    }
    navigate(direction) {
      const left = this.motion?.target ?? this.days.scrollLeft, max = this.maxScroll();
      this.userMoved = true;
      if (direction < 0 ? left <= 1 : left >= max - 1) {
        // Finish reaching the edge before a second click changes the month.
        if (this.motion) return;
        if (direction < 0 ? this.offset <= 0 : this.offset >= 11) return;
        this.stopMotion(); this.monthDirection = direction; this.pendingMonthSelection = direction;
        this.offset += direction; this.month.setMonth(this.month.getMonth() + direction);
        this.releaseSelection(); this.selectedDay = null; this.slots = []; this.load(true);
        return;
      }
      const step = this.dayStep(), page = Math.max(1, Math.floor(this.days.clientWidth / step) - 1) * step;
      this.animateTo(Math.round((left + direction * page) / step) * step);
    }
    createFrame() {
      this.host.replaceChildren();
      this.head = make('div','calendar-head'); this.title = make('h2'); this.title.id = this.railId + '-title';
      const nav = make('div','calendar-nav'); this.arrows = [];
      for (const [direction,label] of [[-1,'Previous dates'],[1,'Next dates']]) {
        const button = make('button','calendar-month-arrow',direction < 0 ? '‹' : '›');
        button.type = 'button'; button.setAttribute('aria-label',label); button.onclick = () => this.navigate(direction);
        this.arrows.push(button); nav.append(button);
      }
      this.head.append(this.title,nav);
      this.viewport = make('div','calendar-days-viewport');
      this.bar = make('div','calendar-scrollbar'); this.bar.tabIndex = 0;
      for (const [name,value] of Object.entries({role:'scrollbar','aria-label':'Browse available dates','aria-orientation':'horizontal','aria-controls':this.railId,'aria-valuemin':'0','aria-valuemax':'0','aria-valuenow':'0'})) this.bar.setAttribute(name,value);
      this.thumb = make('div','calendar-scrollbar-thumb'); this.bar.append(this.thumb);
      this.bar.addEventListener('keydown', event => {
        const delta = {ArrowLeft:-this.dayStep(),ArrowRight:this.dayStep(),PageUp:-this.days.clientWidth,PageDown:this.days.clientWidth};
        if (!(event.key in delta) && !['Home','End'].includes(event.key)) return;
        event.preventDefault(); this.userMoved = true;
        this.animateTo(event.key === 'Home' ? 0 : event.key === 'End' ? this.maxScroll() : (this.motion?.target ?? this.days.scrollLeft) + delta[event.key]);
      });
      this.times = make('div','calendar-times'); this.zone = make('p','calendar-timezone');
      this.host.append(this.head,this.viewport,this.bar,this.times,this.zone);
      this.resizeObserver?.disconnect();
      if (typeof ResizeObserver === 'function') { this.resizeObserver = new ResizeObserver(() => { this.updateRail(); if (!this.userMoved) this.revealSelectedDay(); }); this.resizeObserver.observe(this.viewport); }
    }
    createDays(monthKey) {
      this.stopMotion(); this.monthAnimations?.forEach(animation => animation.cancel()); this.ghost?.remove();
      const outgoing = this.days, days = make('div','date-strip'); days.id = this.railId;
      days.setAttribute('aria-label','Available dates');
      const last = new Date(this.month.getFullYear(),this.month.getMonth()+1,0).getDate();
      for (let day = 1; day <= last; day++) {
        const button = make('button','calendar-day'); button.type = 'button';
        button.append(make('small'),make('strong','',String(day))); days.append(button);
        button.onclick = () => {
          const key = this.dayKey(new Date(this.month.getFullYear(),this.month.getMonth(),day,12));
          if (key !== this.selectedDay) this.releaseSelection();
          this.selectedDay = key; this.render(); button.focus({preventScroll:true});
        };
      }
      days.addEventListener('scroll', () => this.updateRail(), {passive:true});
      days.addEventListener('wheel', () => { this.stopMotion(); this.userMoved = true; }, {passive:true});
      days.addEventListener('touchstart', () => { this.stopMotion(); this.userMoved = true; }, {passive:true});
      days.addEventListener('keydown', event => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
        const available = [...days.querySelectorAll('button:not(:disabled)')], index = available.indexOf(document.activeElement);
        if (index < 0) return;
        event.preventDefault(); this.userMoved = true;
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : clamp(index + (event.key === 'ArrowRight' ? 1 : -1), 0, available.length - 1);
        available[next]?.focus({preventScroll:true}); this.revealDay(available[next], true);
      });
      this.days = days; this.monthKey = monthKey; this.viewport.replaceChildren(days);
      const direction = this.monthDirection || 0; this.monthDirection = 0;
      if (direction < 0) days.scrollLeft = this.maxScroll();
      if (!direction) this.userMoved = false;
      if (outgoing && direction && !this.reducedMotion() && days.animate) {
        const ghost = this.ghost = outgoing; ghost.removeAttribute('id'); ghost.className = 'date-strip date-strip-ghost';
        ghost.inert = true; ghost.setAttribute('aria-hidden','true');
        for (const button of ghost.children) { button.disabled = true; button.className = 'calendar-day-ghost'; }
        this.viewport.append(ghost);
        const options = {duration:600,easing:'cubic-bezier(.16,1,.3,1)'};
        const enter = days.animate([{transform:`translateX(${direction * 100}%)`},{transform:'translateX(0)'}],options);
        const exit = ghost.animate([{transform:'translateX(0)'},{transform:`translateX(${-direction * 100}%)`}],options);
        this.monthAnimations = [enter,exit]; exit.finished.then(() => ghost.remove(), () => ghost.remove());
      }
    }
    render(message = '', retry = false) {
      this.displayMessage = message; this.displayRetry = retry;
      this.host.dataset.state = message ? retry ? 'error' : 'loading' : 'ready';
      this.host.setAttribute('aria-busy',String(!!message && !retry));
      if (!this.head?.isConnected) this.createFrame();
      const locale = window.MGPublicI18n?.locale || 'en-GB';
      this.title.textContent = this.month.toLocaleDateString(locale,{month:'long',year:'numeric'});
      const monthKey = this.month.getFullYear() + '-' + this.month.getMonth();
      if (monthKey !== this.monthKey || !this.days?.isConnected) this.createDays(monthKey);
      if (!message && this.pendingMonthSelection) {
        const slot = this.pendingMonthSelection < 0 ? this.slots.at(-1) : this.slots[0];
        this.selectedDay = slot ? this.dayKey(slot) : null; this.pendingMonthSelection = 0;
      }
      for (const [index,button] of [...this.days.children].entries()) {
        const date = new Date(this.month.getFullYear(),this.month.getMonth(),index+1,12), key = this.dayKey(date);
        button.disabled = !!message || !this.slots.some(slot => this.dayKey(slot) === key);
        button.setAttribute('aria-pressed',String(key === this.selectedDay));
        button.setAttribute('aria-label',date.toLocaleDateString(locale,{weekday:'long',day:'numeric',month:'long',year:'numeric'}));
        button.firstElementChild.textContent = date.toLocaleDateString(locale,{weekday:'short'});
      }
      this.times.replaceChildren();
      const dateLabel = this.selectedDay ? new Date(this.selectedDay + 'T12:00:00').toLocaleDateString(locale,{weekday:'long',day:'numeric',month:'long'}) : 'Choose a day';
      this.times.append(make('h2','calendar-times-title',dateLabel));
      if (message || !this.slots.length) {
        const status = make('p','calendar-status',message || 'No available times this month. Try the next month.'); status.setAttribute('role','status'); this.times.append(status);
        if (retry) { const button = make('button','btn secondary','Try again'); button.type = 'button'; button.onclick = () => this.load(true); this.times.append(button); }
      } else {
        this.renderHoldStatus(this.times);
        const grid = make('div','strip-times');
        for (const slot of this.slots.filter(slot => this.dayKey(slot) === this.selectedDay)) {
          const button = make('button','calendar-time-button',new Date(slot).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',timeZone:this.timeZone})); button.type = 'button'; button.setAttribute('aria-pressed',String(slot === this.selected)); button.classList.toggle('is-selected',slot === this.selected); button.onclick = () => this.select(slot); grid.append(button);
        }
        this.times.append(grid);
      }
      this.zone.textContent = 'Times in ' + this.timeZone.replaceAll('_',' ') + '.';
      this.updateRail();
      if (!this.userMoved) this.revealSelectedDay();
      requestAnimationFrame(() => this.updateRail());
    }
    updateRail() {
      if (!this.days?.isConnected) return;
      const max = this.maxScroll(), left = clamp(this.days.scrollLeft,0,max), width = this.bar.clientWidth;
      const ratio = this.days.scrollWidth ? Math.min(1,this.days.clientWidth / this.days.scrollWidth) : 1;
      this.thumbWidth = Math.min(width,Math.max(44,width * ratio));
      this.thumb.style.width = width ? this.thumbWidth + 'px' : Math.max(7,ratio * 100) + '%';
      this.thumb.style.transform = `translateX(${max ? left / max * (width - this.thumbWidth) : 0}px)`;
      this.bar.setAttribute('aria-valuemax',String(Math.round(max))); this.bar.setAttribute('aria-valuenow',String(Math.round(left)));
      this.bar.setAttribute('aria-disabled',String(!max)); this.bar.tabIndex = max ? 0 : -1;
      this.arrows[0].disabled = this.offset <= 0 && left <= 1;
      this.arrows[1].disabled = this.offset >= 11 && left >= max - 1;
    }
    revealDay(active, smooth = false) {
      const days = this.days;
      if (!days?.isConnected || !active || !days.clientWidth) return;
      const strip = days.getBoundingClientRect(), selected = active.getBoundingClientRect();
      if (selected.left < strip.left || selected.right > strip.right) {
        const target = days.scrollLeft + selected.left - strip.left;
        if (smooth) this.animateTo(target);
        else { days.scrollLeft = this.maxScroll() ? clamp(target,0,this.maxScroll()) : target; this.updateRail(); }
      }
    }
    revealSelectedDay() {
      const days = this.days;
      const reveal = () => { if (this.days === days && !this.userMoved) this.revealDay(days?.querySelector('[aria-pressed=true]')); };
      requestAnimationFrame(reveal); document.fonts?.ready.then(reveal);
    }
    pointerDown(event) {
      if (event.button !== 0 || !this.days?.isConnected) return;
      const track = event.target.closest('.calendar-scrollbar'), onDays = event.target.closest('.date-strip');
      if (!track && (!onDays || onDays !== this.days || event.pointerType === 'touch')) return;
      this.stopMotion();
      this.drag = {id:event.pointerId,track:!!track,x:event.clientX,left:this.days.scrollLeft,lastX:event.clientX,time:performance.now(),velocity:0,moved:false};
      if (track) {
        event.preventDefault(); this.bar.focus({preventScroll:true}); this.userMoved = true;
        if (event.target !== this.thumb) {
          const travel = this.bar.clientWidth - this.thumbWidth;
          this.days.scrollLeft = travel > 0 ? clamp((event.clientX - this.bar.getBoundingClientRect().left - this.thumbWidth / 2) / travel,0,1) * this.maxScroll() : 0;
          this.drag.left = this.days.scrollLeft;
        }
        this.drag.moved = true; this.host.setPointerCapture?.(event.pointerId); this.updateRail();
      }
    }
    pointerMove(event) {
      const drag = this.drag; if (!drag || drag.id !== event.pointerId) return;
      const delta = event.clientX - drag.x, now = performance.now();
      if (!drag.moved && Math.abs(delta) < 6) return;
      if (!drag.moved) { drag.moved = true; this.host.setPointerCapture?.(event.pointerId); }
      event.preventDefault(); this.userMoved = true; this.days.classList.add('is-dragging');
      if (drag.track) {
        const travel = this.bar.clientWidth - this.thumbWidth;
        this.days.scrollLeft = clamp(drag.left + (travel > 0 ? delta / travel * this.maxScroll() : 0),0,this.maxScroll());
      } else {
        drag.velocity = clamp((drag.lastX - event.clientX) / Math.max(8,now - drag.time),-3,3);
        this.days.scrollLeft = clamp(drag.left - delta,0,this.maxScroll());
      }
      drag.lastX = event.clientX; drag.time = now; this.updateRail();
    }
    pointerUp(event, cancelled = false) {
      const drag = this.drag; if (!drag || drag.id !== event.pointerId) return;
      this.drag = null; this.days.classList.remove('is-dragging');
      if (this.host.hasPointerCapture?.(event.pointerId)) this.host.releasePointerCapture(event.pointerId);
      if (!drag.moved) return;
      this.suppressClickUntil = performance.now() + 350;
      if (!drag.track && !cancelled) {
        const velocity = performance.now() - drag.time < 100 ? drag.velocity : 0;
        const projected = clamp(this.days.scrollLeft + velocity * 180,0,this.maxScroll()), step = this.dayStep();
        this.animateTo(projected === this.maxScroll() ? projected : Math.round(projected / step) * step,750);
      }
    }
  }
  window.PublicStripCalendar = PublicStripCalendar;
})();
