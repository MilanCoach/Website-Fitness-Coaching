(() => {
  "use strict";
  class CoachCalendar {
    constructor(host, onSelect) {
      this.host = host;
      this.onSelect = onSelect;
      this.original = host.innerHTML;
      this.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      this.dayFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:this.timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
      this.month = new Date((new Date).getFullYear(), (new Date).getMonth(), 1);
      this.offset = 0;
      this.slots = [];
      this.selected = null;
      this.selectedDay = null;
      this.generation = 0;
      this.ready = false;
      this.loadedKey = "";
      this.loadedAt = 0;
      this.loadingKey = "";
      this.loadPromise = null;
      this.ownerToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
      this.holdToken = '';
      this.holdExpiresAt = 0;
      this.holdTimer = 0;
      this.selectionGeneration = 0;
      this.holdQueue = Promise.resolve();
      this.holdController = null;
      this.holding = false;
      const refreshLanguage = () => { if(this.host.isConnected && this.host.childElementCount) this.render(this.displayMessage || '', this.displayRetry || false); };
      window.addEventListener('mg:languagechange',refreshLanguage);
      window.addEventListener('mg:publiclanguage-ready',refreshLanguage);
    }
    async load(force = false) {
      if (window.CoachAPI.preview) return;
      const key = `${this.month.getFullYear()}-${this.month.getMonth()}:${this.timeZone}`;
      if (!force && this.loadPromise && this.loadingKey === key) return this.loadPromise;
      if (!force && this.ready && this.loadedKey === key && Date.now() - this.loadedAt < 60000) return;
      const generation = ++this.generation;
      const start = new Date(this.month.getFullYear(), this.month.getMonth(), 1).toISOString();
      const end = new Date(this.month.getFullYear(), this.month.getMonth() + 1, 1).toISOString();
      // Reuse a recent preload. Older slots can stay visible during a background
      // refresh because selecting and booking still revalidate on the server.
      const keepVisible = !force && this.ready && this.loadedKey === key;
      this.ready = false;
      if (!keepVisible) this.render("Loading availability…");
      this.loadingKey = key;
      this.loadPromise = (async () => {
       try {
        // Availability already checks calendar readiness; no preceding status RTT.
        const result = await window.CoachAPI.availability(start, end, this.timeZone, this.holdToken);
        if (generation !== this.generation) return;
        this.rangeStart=result.windowStart||start;this.rangeEnd=result.windowEnd||end;
        this.slots = result.slots.filter(slot => Date.parse(slot) > Date.now());
        this.ready = true;
        this.loadedKey = key;
        this.loadedAt = Date.now();
        if (!this.slots.includes(this.selected)) {
          this.selected = null;
          this.onSelect(null);
        }
        const firstDay = this.slots[0] && this.dayKey(this.slots[0]);
        if (!this.selectedDay || !this.slots.some(slot => this.dayKey(slot) === this.selectedDay)) this.selectedDay = firstDay || null;
        this.render();
       } catch (error) {
        if (generation !== this.generation) return;
        this.ready = false;
        this.selected = null;
        this.onSelect(null);
        this.render(error.message || "Availability could not be loaded.", true);
       } finally {
        if (generation === this.generation) { this.loadPromise = null; this.loadingKey = ""; }
       }
      })();
      return this.loadPromise;
    }
    dayKey(value) {
      const date = new Date(value);
      const parts=Object.fromEntries(this.dayFormatter.formatToParts(date).map(part=>[part.type,part.value]));
      return parts.year+'-'+parts.month+'-'+parts.day;
    }
    releaseSelection() {
      this.selectionGeneration++;
      this.holdController?.abort(); this.holdController = null;
      clearTimeout(this.holdTimer);
      const token=this.holdToken;
      this.holdToken='';this.holdExpiresAt=0;this.selected=null;this.holding=false;
      this.onSelect(null);
      if(token)window.CoachAPI.releaseHold({holdToken:token}).catch(()=>{});
    }
    completeSelection() {
      this.selectionGeneration++;
      this.holdController?.abort(); this.holdController = null;
      clearTimeout(this.holdTimer);
      this.holdToken='';this.holdExpiresAt=0;this.holding=false;
    }
    select(slot) {
      if (slot === this.selected && (this.holding || this.holdToken && this.holdExpiresAt > Date.now())) return this.holdQueue;
      const previousToken = !this.holding && this.holdToken;
      this.holdController?.abort();
      const controller = new AbortController(); this.holdController = controller;
      const generation=++this.selectionGeneration;
      const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
      this.selected=slot;this.holdToken=token;this.holding=true;
      clearTimeout(this.holdTimer);
      this.onSelect({start:slot,timeZone:this.timeZone,holdToken:token,ownerToken:this.ownerToken,rangeStart:this.rangeStart,rangeEnd:this.rangeEnd});
      this.render();
      if(previousToken)window.CoachAPI.releaseHold({holdToken:previousToken}).catch(()=>{});
      this.holdQueue=this.holdQueue.catch(()=>{}).then(async()=>{
        if(generation!==this.selectionGeneration || controller.signal.aborted)return;
        try{
          const result=await window.CoachAPI.hold({start:slot,rangeStart:this.rangeStart,rangeEnd:this.rangeEnd,ownerToken:this.ownerToken,holdToken:token},{signal:controller.signal});
          if(generation!==this.selectionGeneration){if(result.holdToken)window.CoachAPI.releaseHold({holdToken:result.holdToken}).catch(()=>{});return;}
          if(!result.holdToken || !Number.isFinite(result.expiresAt) || result.expiresAt <= Date.now())throw new Error('This time could not be reserved. Please try again.');
          this.holdToken=result.holdToken;this.holdExpiresAt=result.expiresAt;this.holding=false;
          this.onSelect({start:slot,timeZone:this.timeZone,holdToken:this.holdToken,ownerToken:this.ownerToken,rangeStart:this.rangeStart,rangeEnd:this.rangeEnd});
          clearTimeout(this.holdTimer);
          this.holdTimer=setTimeout(()=>{this.releaseSelection();this.load(true);},Math.max(1,this.holdExpiresAt-Date.now()));
          this.render();
          this.host.querySelector('.calendar-time-button.is-selected')?.focus({preventScroll:true});
        }catch(error){
          if(generation!==this.selectionGeneration)return;
          this.releaseSelection();this.render(error.message||'This time could not be reserved. Please try again.',true);
        }
      });
      return this.holdQueue;
    }
    renderHoldStatus(parent) {
      if (!this.holding) return;
      const status = document.createElement('p'); status.className = 'calendar-hold-status';
      status.setAttribute('role','status'); status.textContent = 'Reserving your time…'; parent.append(status);
    }
    render(message = "", retry = false) {
      this.displayMessage = message; this.displayRetry = retry;
      const previousState = this.host.dataset.state;
      this.host.dataset.state = message ? retry ? "error" : "loading" : "ready";
      this.host.setAttribute("aria-busy", String(!!message && !retry));
      this.host.innerHTML = "<div class=\"live-calendar\"><div><div class=\"live-calendar-toolbar\"><button class=\"calendar-month-arrow\" type=\"button\" aria-label=\"Previous month\">‹</button><span class=\"calendar-month-title\"></span><button class=\"calendar-month-arrow\" type=\"button\" aria-label=\"Next month\">›</button></div><div class=\"live-calendar-weekdays\" aria-hidden=\"true\"><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span></div><div class=\"live-calendar-days\" aria-label=\"Available dates\"></div></div><div class=\"calendar-times\" aria-live=\"polite\"></div></div><p class=\"calendar-timezone\"></p>";
      this.host.querySelector(".calendar-month-title").textContent = this.month.toLocaleDateString(window.MGPublicI18n?.locale || "en-GB", {
        month: "long",
        year: "numeric"
      });
      this.host.querySelector(".calendar-timezone").textContent = `Times in ${this.timeZone.replaceAll("_", " ")}.`;
      const arrows = this.host.querySelectorAll(".calendar-month-arrow");
      arrows[0].disabled = this.offset <= 0;
      arrows[1].disabled = this.offset >= 11;
      arrows.forEach((button, index) => button.addEventListener("click", () => {
        this.offset += index === 0 ? -1 : 1;
        this.month.setMonth(this.month.getMonth() + (index === 0 ? -1 : 1));
        this.releaseSelection();
        this.selectedDay = null;
        this.slots = [];
        this.onSelect(null);
        this.load(true);
      }));
      const weekdays = this.host.querySelectorAll('.live-calendar-weekdays span');
      weekdays.forEach((element,index) => { element.textContent = new Intl.DateTimeFormat(window.MGPublicI18n?.locale || 'en-GB',{weekday:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2026,0,5+index))); });
      const days = this.host.querySelector(".live-calendar-days");
      const leading = (this.month.getDay() + 6) % 7;
      for (let i = 0; i < leading; i++) days.append(document.createElement("span"));
      const last = new Date(this.month.getFullYear(), this.month.getMonth() + 1, 0).getDate();
      for (let day = 1; day <= last; day++) {
        const date = new Date(this.month.getFullYear(), this.month.getMonth(), day);
        const key = this.dayKey(date), button = document.createElement("button");
        button.type = "button";
        button.className = "calendar-day";
        button.textContent = String(day);
        button.disabled = !!message || !this.slots.some(slot => this.dayKey(slot) === key);
        button.setAttribute("aria-label", date.toLocaleDateString(window.MGPublicI18n?.locale || "en-GB", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric"
        }));
        button.setAttribute("aria-pressed", String(key === this.selectedDay));
        button.classList.toggle("is-selected", key === this.selectedDay);
        button.addEventListener("click", () => {
          this.selectedDay = key;
          this.render();
          const active = [ ...this.host.querySelectorAll(".calendar-day") ].find(item => item.getAttribute("aria-pressed") === "true");
          active?.focus({
            preventScroll: true
          });
        });
        days.append(button);
      }
      const times = this.host.querySelector(".calendar-times");
      if (message || !this.slots.length) {
        const status = document.createElement("p");
        status.className = "calendar-status";
        status.setAttribute("role", "status");
        status.textContent = message || "No available times this month. Try the next month.";
        times.append(status);
        if (retry) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "button button-secondary";
          button.textContent = "Try again";
          button.addEventListener("click", () => this.load(true));
          times.append(button);
        }
      } else {
        const heading = document.createElement("p");
        heading.className = "calendar-times-title";
        heading.textContent = "Choose a time";
        times.append(heading);
        this.renderHoldStatus(times);
        this.slots.filter(slot => this.dayKey(slot) === this.selectedDay).forEach(slot => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "calendar-time-button";
          button.textContent = new Date(slot).toLocaleTimeString((window.MGPublicI18n?.locale || "en-GB"), {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: this.timeZone
          });
          button.setAttribute("aria-pressed", String(slot === this.selected));
          button.classList.toggle("is-selected", slot === this.selected);
          button.addEventListener("click", () => {
            this.select(slot);
          });
          times.append(button);
        });
      }
      if (previousState === "loading" && !message && !matchMedia("(prefers-reduced-motion: reduce)").matches && times.animate) {
        times.animate([{opacity: 0, transform: "translateY(4px)"}, {opacity: 1, transform: "translateY(0)"}], {duration: 160, easing: "ease-out"});
      }
    }
    reset() {
      this.releaseSelection();
      this.generation++;
      this.ready = false;
      this.loadedKey = "";
      this.loadedAt = 0;
      this.loadingKey = "";
      this.loadPromise = null;
      this.selected = null;
      this.selectedDay = null;
      this.slots = [];
      this.offset = 0;
      this.month = new Date((new Date).getFullYear(), (new Date).getMonth(), 1);
      this.host.innerHTML = this.original;
      delete this.host.dataset.state;
      this.host.removeAttribute("aria-busy");
      this.onSelect(null);
    }
  }
  window.CoachCalendar = CoachCalendar;
})();
