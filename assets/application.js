(() => {
  "use strict";
  const card = document.getElementById("application-card");
  if (!card) return;
  const stages = [ ...card.querySelectorAll("[data-stage]") ];
  const detailsForm = document.getElementById("application-details");
  const whatsappForm = document.getElementById("whatsapp-request");
  const phone = document.getElementById("application-phone");
  const audioPhone = document.getElementById('application-audio-phone');
  const tabs = [ ...card.querySelectorAll(".contact-method-tabs > [role='tab']") ];
  const whatsappTabs=[...card.querySelectorAll('[data-whatsapp-method]')];
  let whatsappMethod='messaging';
  let retryToken='';
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let currentStage = "details";
  let selectedMethod = null;
  let changingStage = false;
  let transitionToken = 0;
  let activeAnimations = [];
  let selectedSlot = null;
  let submitting = false;
  let requestId = null;
  let submissionGeneration = 0;
  const V = window.CoachValidation;
  const API = window.CoachAPI;
  const bookButton = document.getElementById("book-call");
  const requestButton = document.getElementById("request-contact");
  const feedback = document.createElement("p");
  feedback.className = "application-feedback";
  feedback.setAttribute("role", "alert");
  feedback.hidden = true;
  document.querySelector(".method-bottom").prepend(feedback);
  const honeypot = document.createElement("input");
  honeypot.name = "website";
  honeypot.className = "bot-field";
  honeypot.tabIndex = -1;
  honeypot.autocomplete = "off";
  honeypot.setAttribute("aria-hidden", "true");
  detailsForm.append(honeypot);
  const calendarUI = new window.CoachCalendar(document.getElementById("call-calendar"), slot => {
    selectedSlot = slot;
    bookButton.disabled = !slot || submitting;
  });
  const calendarHost=document.getElementById('call-calendar');
  const confirmationHeading = document.getElementById("confirmation-heading");
  const confirmationNote = card.querySelector(".confirmation-note");
  const confirmationDetails = document.getElementById("confirmation-details");
  const calendarDownload = document.getElementById("confirmation-calendar");
  const idleBookingLabel = bookButton.textContent;
  let bookingIndicator = 0;
  let calendarDownloadUrl = "";
  card.dataset.stage = currentStage;
  function stopBookingIndicator() {
    window.clearInterval(bookingIndicator);
    bookingIndicator = 0;
    bookButton.textContent = idleBookingLabel;
    bookButton.removeAttribute("aria-label");
    bookButton.removeAttribute("aria-busy");
  }
  function startBookingIndicator() {
    stopBookingIndicator();
    const began = performance.now();
    const dots = document.createElement("span");
    dots.className = "booking-dots";
    dots.setAttribute("aria-hidden", "true");
    bookButton.replaceChildren(document.createTextNode("Booking"), dots);
    bookButton.setAttribute("aria-label", "Booking");
    bookButton.setAttribute("aria-busy", "true");
    bookingIndicator = window.setInterval(() => {
      dots.textContent = ".".repeat(Math.floor((performance.now() - began) / 1e3) % 4);
    }, 1e3);
  }
  function clearCalendarDownload() {
    if (calendarDownloadUrl) URL.revokeObjectURL(calendarDownloadUrl);
    calendarDownloadUrl = "";
    calendarDownload.removeAttribute("href");
    calendarDownload.hidden = true;
    confirmationDetails.hidden = true;
    card.classList.remove("has-booking-details");
  }
  function showBookingDetails(payload, result) {
    clearCalendarDownload();
    if (result.preview) return;
    try {
      const summary=window.CoachBookingSummary.values(payload);
      document.getElementById("confirmation-time").textContent = summary.time;
      document.getElementById("confirmation-time").parentElement.hidden=!summary.scheduled;
      document.getElementById("confirmation-zone").textContent = summary.timeZone.replaceAll("_", " ");
      document.getElementById("confirmation-zone").parentElement.hidden=!summary.scheduled;
      document.getElementById("confirmation-method").textContent=summary.contact;
      document.getElementById("confirmation-phone").textContent=payload.phone||'';
      document.getElementById("confirmation-phone-row").hidden=!payload.phone;
      document.getElementById("confirmation-email").textContent = payload.email;
      confirmationDetails.hidden = false;
      card.classList.add("has-booking-details");
    } catch {
      console.error("Booking summary could not be displayed");
    }
    if (result.emailVerificationRequired || !payload.start || !window.CoachCalendarExport?.createFile || typeof URL.createObjectURL !== "function") return;
    try {
      const file = window.CoachCalendarExport.createFile({
        bookingUid: result.bookingUid,
        start: payload.start,
        contactMethod:payload.contactMethod,
        coachName: window.COACHING_SITE?.name || "Milan Grubor"
      });
      calendarDownloadUrl = URL.createObjectURL(new Blob([ file ], {
        type: "text/calendar;charset=utf-8"
      }));
      calendarDownload.href = calendarDownloadUrl;
      calendarDownload.hidden = false;
    } catch {
      console.error("Booking calendar download could not be prepared");
    }
  }
  async function changeStage(name) {
    if (changingStage || name === currentStage) return;
    changingStage = true;
    card.setAttribute("aria-busy", "true");
    const token = ++transitionToken;
    const outgoing = stages.find(stage => stage.dataset.stage === currentStage);
    const incoming = stages.find(stage => stage.dataset.stage === name);
    try {
      if (!reducedMotion.matches) {
        const leaving = outgoing.animate([ {
          opacity: 1
        }, {
          opacity: 0
        } ], {
          duration: 100,
          easing: "ease-out",
          fill: "forwards"
        });
        activeAnimations.push(leaving);
        await leaving.finished;
      }
      if (token !== transitionToken) return;
      outgoing.hidden = true;
      activeAnimations.forEach(animation => animation.cancel());
      activeAnimations = [];
      card.classList.toggle("is-confirmed", name === "complete");
      incoming.hidden = false;
      incoming.scrollTop = 0;
      currentStage = name;
      card.dataset.stage = name;
      const focus = name === "details" ? document.getElementById("application-name") : name === "method" ? document.getElementById("contact-method-heading") : document.getElementById("confirmation-heading");
      focus.focus({
        preventScroll: true
      });
      if (!reducedMotion.matches) {
        const entering = incoming.animate([ {
          opacity: 0
        }, {
          opacity: 1
        } ], {
          duration: 160,
          easing: "ease-out"
        });
        activeAnimations.push(entering);
        await entering.finished;
      }
    } catch (error) {
      if (error.name !== "AbortError") throw error;
    } finally {
      if (token === transitionToken) {
        activeAnimations.forEach(animation => animation.cancel());
        activeAnimations = [];
        changingStage = false;
        card.removeAttribute("aria-busy");
      }
    }
  }
  function detailsAreValid() {
    const name = document.getElementById("application-name");
    const email = document.getElementById("application-email");
    name.value = name.value.trim();
    email.value = email.value.trim();
    const invalid = V.validateDetails(details());
    if (invalid) {
      const field = document.getElementById(`application-${invalid.field}`);
      V.setFieldError(field, invalid.code);
      field?.focus();
      return false;
    }
    return true;
  }
  function details() {
    const {name: name, salutation: salutation, email: email, message: message} = detailsForm.elements;
    return {
      name: name.value.trim(),
      salutation: salutation.value,
      email: email.value.trim(),
      message: message.value.trim(),
      website: honeypot.value
    };
  }
  detailsForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!submitting && detailsAreValid()) changeStage("method");
  });
  document.getElementById("application-previous").addEventListener("click", () => changeStage("details"));
  function selectMethod(method) {
    if (submitting) return;
    selectedMethod = method;
    card.dataset.method = method;
    tabs.forEach(tab => {
      const selected = tab.dataset.method === method;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    document.getElementById("method-choice-intro").hidden = true;
    document.getElementById("call-panel").hidden = method !== "call";
    document.getElementById("whatsapp-panel").hidden = method !== "whatsapp";
    updateWhatsAppMethod();
    feedback.hidden = true;
    if (method === "call") calendarUI.load();
  }
  function updateWhatsAppMethod() {
    const audio=selectedMethod==='whatsapp'&&whatsappMethod==='audio';
    document.getElementById('whatsapp-audio-panel').hidden=!audio;
    whatsappForm.hidden=whatsappMethod!=='messaging';
    document.getElementById('audio-calendar').append(calendarHost);
    if(selectedMethod==='call')document.getElementById('call-panel').prepend(calendarHost);
    bookButton.hidden=selectedMethod!=='call'&&!audio;
    requestButton.hidden=selectedMethod!=='whatsapp'||audio;
    whatsappTabs.forEach(tab=>{const selected=tab.dataset.whatsappMethod===whatsappMethod;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;});
    if(audio||selectedMethod==='call')calendarUI.load();
    else calendarUI.releaseSelection();
  }
  whatsappTabs.forEach((tab,index)=>{
    const choose=()=>{
      if(submitting)return;
      const target=tab.dataset.whatsappMethod==='audio'?audioPhone:phone,source=target===audioPhone?phone:audioPhone;
      if(!target.value.trim())target.value=source.value;
      whatsappMethod=tab.dataset.whatsappMethod;updateWhatsAppMethod();
    };
    tab.addEventListener('click',choose);
    tab.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?1:1-index;whatsappTabs[next].click();whatsappTabs[next].focus();}});
  });
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectMethod(tab.dataset.method));
    tab.addEventListener("keydown", event => {
      let next = null;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = tabs.length - 1;
      if (next !== null) {
        event.preventDefault();
        tabs.forEach((item, itemIndex) => {
          item.tabIndex = itemIndex === next ? 0 : -1;
        });
        tabs[next].focus();
      }
    });
  });
  phone.addEventListener("input", () => {
    phone.setCustomValidity("");
    phone.removeAttribute("aria-invalid");
  });
  card.addEventListener("input", () => {
    if (!submitting) {
      requestId = null;
      feedback.hidden = true;
    }
  });
  async function submitRequest(method, payload) {
    const generation = ++submissionGeneration;
    submitting = true;
    card.setAttribute("aria-busy", "true");
    requestButton.disabled = true;
    bookButton.disabled = true;
    document.getElementById("application-previous").disabled = true;
    [...tabs,...whatsappTabs].forEach(tab => {
      tab.disabled = true;
    });
    feedback.hidden = true;
    const isBooking=method==='call'||method==='audio';
    if (isBooking) startBookingIndicator();
    requestId ||= API.requestId();
    try {
      const result = await (isBooking ? API.book({...payload,retryToken}, requestId) : API.requestContact(payload, requestId));
      if (generation !== submissionGeneration) return;
      const isCall = isBooking;
      if(isCall)calendarUI.completeSelection();
      showBookingDetails({...payload,contactMethod:isCall?payload.contactMethod:'whatsapp_messaging'},result);
      const emailFailed = result.confirmationEmail === false;
      confirmationHeading.textContent = isCall ? "Booking confirmed" : "Request received";
      confirmationNote.hidden = !!result.preview;
      confirmationNote.textContent = isCall ? "Your booking email contains the call details." : "I will get in touch via WhatsApp.";
      if(result.emailVerificationRequired){
        confirmationHeading.textContent='Confirm your email';
        confirmationNote.textContent='Your selected time is held for one hour. Use the confirmation link in your email to complete the booking.';
        confirmationNote.hidden=false;
      }
      if (isCall && result.confirmationEmailPending) {
        confirmationNote.textContent = "Your call is booked. Your confirmation email with the call details will follow shortly.";
      } else if (isCall && emailFailed) {
        confirmationNote.textContent = "Your call is booked. I couldn’t send the confirmation email.";
        const detailsLink = document.createElement("a");
        detailsLink.href = result.zoomUrl || `mailto:${result.contactEmail}`;
        detailsLink.textContent = result.zoomUrl ? "Copy or open your Zoom link" : "Email me for the call details";
        confirmationNote.append(document.createElement("br"), detailsLink);
      }
      clearApplicationDraft();
      await changeStage("complete");
    } catch (error) {
      if (generation !== submissionGeneration) return;
      feedback.textContent = error.message;
      feedback.dataset.kind = "error";
      feedback.hidden = false;
      if (error.field) {
        const field = method==='audio'&&error.field==='phone'?audioPhone:document.getElementById(`application-${error.field}`);
        if (field) {
          feedback.hidden = true;
          V.setFieldError(field, error.code);
          field.focus();
        }
      }
      if (["slot_unavailable","slot_hold_expired","slot_hold_required"].includes(error.code)) {
        selectedSlot = null;
        requestId = null;
        calendarUI.releaseSelection();
        calendarUI.load(true);
      }
    } finally {
      if (generation === submissionGeneration) {
        stopBookingIndicator();
        submitting = false;
        card.removeAttribute("aria-busy");
        requestButton.disabled = false;
        bookButton.disabled = !selectedSlot;
        document.getElementById("application-previous").disabled = false;
        [...tabs,...whatsappTabs].forEach(tab => {
          tab.disabled = false;
        });
      }
    }
  }
  whatsappForm.addEventListener("submit", event => {
    event.preventDefault();
    if (selectedMethod !== "whatsapp" || whatsappMethod!=='messaging' || changingStage || submitting) return;
    phone.setCustomValidity("");
    for (const field of whatsappForm.querySelectorAll("textarea")) field.value = field.value.trim();
    const payload = {
      ...details(),
      phone: phone.value,
      goals: document.getElementById("application-goals").value,
      obstacles: document.getElementById("application-obstacles").value
    };
    const invalid = V.validateDetails(payload, "whatsapp");
    if (invalid) V.setFieldError(document.getElementById(`application-${invalid.field}`), invalid.code);
    if (invalid) { document.getElementById(`application-${invalid.field}`)?.focus(); return; }
    payload.phone = V.phone(phone.value);
    submitRequest("whatsapp", payload);
  });
  bookButton.addEventListener("click", () => {
    const audio=selectedMethod==='whatsapp'&&whatsappMethod==='audio';
    if(audio&&!V.phone(audioPhone.value)){V.setFieldError(audioPhone,'invalid_phone');audioPhone.focus();return;}
    if ((selectedMethod === "call" || audio) && selectedSlot && !submitting && !changingStage && detailsAreValid()) submitRequest(audio?'audio':"call", {
      ...details(),
      ...selectedSlot,
      contactMethod:audio?'whatsapp_audio':'video',
      ...(audio?{phone:V.phone(audioPhone.value)}:{})
    });
  });
  function resetApplication() {
    stopBookingIndicator();
    clearCalendarDownload();
    transitionToken += 1;
    activeAnimations.forEach(animation => animation.cancel());
    activeAnimations = [];
    changingStage = false;
    currentStage = "details";
    selectedMethod = null;
    submissionGeneration++;
    submitting = false;
    requestId = null;
    selectedSlot = null;
    calendarUI.reset();
    feedback.hidden = true;
    requestButton.disabled = false;
    document.getElementById("application-previous").disabled = false;
    tabs.forEach(tab => {
      tab.disabled = false;
    });
    detailsForm.reset();
    whatsappForm.reset();
    card.querySelectorAll("input, textarea, select").forEach(field => field.setCustomValidity(""));
    card.querySelectorAll(".field-error").forEach(error => error.remove());
    card.querySelectorAll("[aria-invalid]").forEach(field => field.removeAttribute("aria-invalid"));
    card.classList.remove("is-confirmed");
    card.removeAttribute("aria-busy");
    card.dataset.stage = "details";
    delete card.dataset.method;
    stages.forEach(stage => {
      stage.hidden = stage.dataset.stage !== "details";
    });
    tabs.forEach(tab => {
      tab.setAttribute("aria-selected", "false");
      tab.tabIndex = 0;
    });
    for (const id of [ "call-panel", "whatsapp-panel", "book-call", "request-contact" ]) document.getElementById(id).hidden = true;
    document.getElementById("method-choice-intro").hidden = false;
  }
  const draftKey = "mg_application_draft", draftAge = 10 * 60000;
  let draftExpiresAt = 0, draftExpiryTimer;
  const draftFields = ["name", "email", "message", "phone", "audio-phone", "goals", "obstacles"];
  function clearApplicationDraft() { clearTimeout(draftExpiryTimer); draftExpiresAt = 0; try { sessionStorage.removeItem(draftKey); } catch {} }
  function hasDraft() { return currentStage !== "complete" && draftFields.some(name => document.getElementById("application-" + name)?.value.trim()); }
  function saveApplicationDraft(edited = true) {
    if (!hasDraft()) { clearApplicationDraft(); return; }
    if (edited) { draftExpiresAt = Date.now() + draftAge; clearTimeout(draftExpiryTimer); draftExpiryTimer = window.setTimeout(clearApplicationDraft, draftAge); }
    if (!draftExpiresAt || draftExpiresAt <= Date.now()) { clearApplicationDraft(); return; }
    const values = Object.fromEntries(draftFields.map(name => [name, document.getElementById("application-" + name).value]));
    values.salutation = detailsForm.elements.salutation.value;
    try { sessionStorage.setItem(draftKey, JSON.stringify({values, expiresAt: draftExpiresAt})); } catch {}
  }
  function restoreApplicationDraft() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey) || "null");
      if (!saved || saved.expiresAt <= Date.now()) { clearApplicationDraft(); return; }
      draftExpiresAt = saved.expiresAt;
      for (const name of draftFields) if (typeof saved.values[name] === "string") document.getElementById("application-" + name).value = saved.values[name];
      if (["", "Mr.", "Ms."].includes(saved.values.salutation)) detailsForm.elements.salutation.value = saved.values.salutation;
    } catch { clearApplicationDraft(); }
  }
  card.addEventListener("input", () => saveApplicationDraft());
  card.addEventListener("change", () => saveApplicationDraft());
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link || link.target || link.hasAttribute("download") || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !hasDraft()) return;
    const destination = new URL(link.href, location.href);
    if (destination.origin !== location.origin || destination.pathname === location.pathname) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (document.querySelector(".application-leave-dialog[open]")) return;
    saveApplicationDraft(false);
    const dialog = document.createElement("dialog");
    dialog.className = "application-leave-dialog";
    const title = document.createElement("h2"); title.textContent = "Leave this application?";
    const message = document.createElement("p"); message.textContent = "Your details stay here for 10 minutes unless you refresh. You can return and continue during that time.";
    const actions = document.createElement("div"); actions.className = "application-actions";
    const stay = document.createElement("button"); stay.type = "button"; stay.className = "button button-secondary"; stay.textContent = "Stay here";
    const leave = document.createElement("button"); leave.type = "button"; leave.className = "button button-primary"; leave.textContent = "Leave application";
    const close = () => { dialog.close(); dialog.remove(); };
    stay.onclick = close; leave.onclick = () => { close(); location.assign(destination.href); };
    dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
    actions.append(stay, leave); dialog.append(title, message, actions); document.body.append(dialog); dialog.showModal(); stay.focus();
  }, true);
  if (performance.getEntriesByType("navigation")[0]?.type === "reload") clearApplicationDraft();
  restoreApplicationDraft();
  async function restoreRetry(){
    const value=new URLSearchParams(location.hash.slice(1)).get('retry');if(!value)return;
    try{
      const result=await API.retryBooking(value),saved=result.details;
      clearApplicationDraft();
      for(const key of ['name','email','message','phone','goals','obstacles'])if(typeof saved[key]==='string')document.getElementById('application-'+key).value=saved[key];
      if(['','Mr.','Ms.'].includes(saved.salutation))detailsForm.elements.salutation.value=saved.salutation;
      audioPhone.value=saved.phone||'';retryToken=value;
      whatsappMethod=saved.contactMethod==='whatsapp_audio'?'audio':'messaging';
      await changeStage('method');selectMethod(saved.contactMethod==='video'?'call':'whatsapp');
      history.replaceState(null,'',location.pathname);
    }catch(error){window.CoachUI?.notify(error.message);}
  }
  restoreRetry();
  window.addEventListener("pagehide", () => { saveApplicationDraft(false); resetApplication(); });
  window.addEventListener("pageshow", event => { if (event.persisted) { resetApplication(); restoreApplicationDraft(); } });
})();
