(() => {
  "use strict";
  const element = id => document.getElementById(id);
  const card = element("booking-management-card");
  if (!card) return;
  const owner = document.body.dataset.bookingRole === "owner";
  const role = owner ? "owner" : "guest";
  const token = new URLSearchParams(location.hash.slice(1)).get("token");
  history.replaceState(null,"",location.pathname);
  const editor = element("booking-editor"), status = element("booking-status"), unlock = element("booking-unlock");
  const submit = element("booking-change-submit");
  const reason = element("cancellation-reason"), invite = element("invite-reschedule");
  let password = "", booking = null, slot = null, busy = false, calendar = null, requestId = null, operationId = null;
  let contactEmail = "milan@milangrubor.com";
  const messages = {
    personal_cancellation_reason_required:"Write the personal reason to include in the cancellation email.",
    incorrect_password:"That password is incorrect. Please try again.",
    invalid_booking_link:"This booking link is invalid or has expired. Please use the link in your latest email.",
    booking_closed:"This call has been cancelled. Please email me if you need help.",
    booking_changed:"This call has changed. Please contact me before changing it again.",
    booking_in_progress:"A change to this booking is already being processed. Please check your email shortly.",
    same_booking_time:"Please choose a different time.",
    reschedule_limit:"You've rescheduled 3 times already, please E-Mail or message me at +49 1520 4380224 on WhatsApp for further rescheduling.",
    admin_setup_required:"The cancellation password has not been configured yet.",
    zoom_setup_required:"Meeting changes are temporarily unavailable. Please contact me to arrange the change.",
    zoom_credentials_missing:owner ? "Zoom cleanup credentials are missing from this Worker. Add ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET as Cloudflare secrets." : "Meeting changes are temporarily unavailable. Please contact me to arrange the change.",
    zoom_auth_failed:owner ? "Zoom rejected the cleanup credentials. Check that the Server-to-Server OAuth app is active and its account ID, client ID and client secret are correct." : "Meeting changes are temporarily unavailable. Please contact me to arrange the change.",
    zoom_permissions_missing:owner ? "The Zoom cleanup app needs meeting:read:meeting:admin and meeting:delete:meeting:admin permissions. Add the scopes and activate the app." : "Meeting changes are temporarily unavailable. Please contact me to arrange the change.",
    zoom_provider_unavailable:owner ? "Zoom could not be reached. Please try again in a moment." : "Meeting changes are temporarily unavailable. Please contact me to arrange the change.",
    zoom_room_not_unique:"This meeting needs to be changed manually. Please contact me.",
    slot_unavailable:"That time is no longer available. Please choose another time.",
    rate_limited:"Please wait a moment before trying again.",
    service_unavailable:"We couldn’t complete the change. Please try again in a moment.",
    network_error:"We couldn’t connect. Please try again in a moment."
  };
  async function api(path, data, id) {
    const language = window.MGPublicI18n?.language || document.documentElement?.dataset.language || 'en';
    data = {...data,language:['en','de','fr','sr'].includes(language) ? language : 'en'};
    if(path==="/api/booking/reschedule")data={...data,turnstileToken:await window.CoachingTurnstile.challenge("booking",card)};
    let response, result;
    try {
      response = await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...(id ? {"Idempotency-Key":id} : {})},body:JSON.stringify({token,...data,...(owner ? {password} : {})}),signal:AbortSignal.timeout(120000)});
      result = await response.json();
    } catch {
      const error = new Error(messages.network_error); error.code="network_error"; throw error;
    }
    if (!response.ok || result.ok !== true) {
      const helper = await import("./planner/errors.js").catch(()=>null); const error = helper ? helper.makeApiError(result,{action:path,messages,status:response.status}) : new Error(messages[result.code] || messages.service_unavailable); error.code=result.code; throw error;
    }
    return result;
  }
  function showStatus(heading,note) {
    status.hidden=false; editor.hidden=true; unlock.hidden=true;
    element("booking-status-heading").textContent=heading;
    element("booking-status-note").textContent=note;
    card.removeAttribute("aria-busy");
  }
  function dateText(start,zone) {
    return new Intl.DateTimeFormat((window.MGPublicI18n?.locale || "en-GB"),{weekday:"long",day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:window.CoachBookingSummary.displayTimeZone(zone),timeZoneName:"short"}).format(new Date(start));
  }
  let currentBookingState = '';
  function updateCurrentCall() {
    if (!booking) return;
    const text = value => window.MGPublicI18n?.text(value) || value;
    element('booking-current').textContent = currentBookingState === 'cancelled_invited'
      ? text('Choose a new time for your 25-minute ' + (booking.contactMethod === 'whatsapp_audio' ? 'WhatsApp audio' : 'video') + ' call.')
      : text('Current call:') + ' ' + dateText(booking.start,booking.timeZone);
  }
  window.addEventListener('mg:languagechange',updateCurrentCall);
  window.addEventListener('mg:publiclanguage-ready',updateCurrentCall);
  function limited() {
    showStatus("Rescheduling limit reached",messages.reschedule_limit);
    const email = document.createElement("a"); email.href=`mailto:${contactEmail}`; email.textContent=contactEmail;
    const line = document.createElement("p"); line.append(email); status.append(line);
  }
  async function open() {
    const result = await api(owner ? "/api/booking/admin" : "/api/booking/manage",{});
    booking = result.booking; currentBookingState = result.state; contactEmail=result.contactEmail || contactEmail;
    if (result.state === "limited") { limited(); return; }
    if (result.state === "closed") { showStatus("This call has been cancelled.","Please email me if you need further help."); return; }
    if (result.state === "processing") {
      showStatus("Your booking is being updated.","Please check your email shortly. If you have not received an update, contact me.");
      if(owner&&result.recovery){
        const note=document.createElement('textarea'),label=document.createElement('label'),recover=document.createElement('button');
        label.textContent='After checking Nylas and Zoom, remove any old or replacement appointment before resolving this change. Record what you checked:';
        note.maxLength=2000;label.append(note);recover.type='button';recover.className='button';recover.textContent='Verify calendar and resolve';
        recover.addEventListener('click',async()=>{if(!note.value.trim()){note.focus();return;}recover.disabled=true;try{await api('/api/booking/admin',{recoveryResolution:true,operationId:result.recovery.operationId,note:note.value});showStatus('Booking change resolved.','The guest can make a new booking.');label.remove();recover.remove();}catch(error){element('booking-status-note').textContent=error.message;}finally{recover.disabled=false;}});
        status.append(label,recover);
      }
      return;
    }
    if (owner && result.state !== "active") { showStatus("This call has been cancelled.","The guest has been invited to choose another time."); return; }
    status.hidden=true; unlock.hidden=true; editor.hidden=false;
    element("booking-person").textContent=`${booking.name} · ${booking.email}`;
    updateCurrentCall();
    if (owner) {
      invite.checked=true; reason.value="";
    } else {
      calendar = new window.CoachCalendar(element("reschedule-calendar"),selected=>{slot=selected;submit.disabled=!slot || busy;});
      await calendar.load();
    }
    card.removeAttribute("aria-busy");
  }
  invite.addEventListener("change",()=>{
    element("invite-value").textContent=invite.checked ? "Yes" : "No";
  });
  unlock.addEventListener("submit",async event=>{
    event.preventDefault(); if(busy) return; busy=true;
    const button=unlock.querySelector("button"); button.disabled=true;
    password=element("booking-password").value;
    element("unlock-feedback").hidden=true;
    try { await open(); element("booking-password").value=""; }
    catch(error) { password=""; element("unlock-feedback").textContent=error.message;element("unlock-feedback").hidden=false; }
    finally { busy=false;button.disabled=false; }
  });
  function complete(result) {
    busy=false; status.hidden=true;editor.hidden=true;unlock.hidden=true;
    element("booking-complete").hidden=false;card.classList.add("is-confirmed");card.removeAttribute("aria-busy");
    element("booking-complete-heading").textContent=owner ? "Call cancelled." : "Check your email!";
    element("booking-complete-time").textContent=owner ? "" : dateText(result.start,result.timeZone);
    element("booking-complete-note").textContent=owner ? "The guest will receive your message by email. You may close this window." : "Your new time is confirmed. Your updated booking details will arrive by email.";
    element("booking-complete-heading").focus();
    password=""; reason.value="";
    if (!owner && window.CoachCalendarExport?.createFile) {
      const file=window.CoachCalendarExport.createFile({bookingUid:result.bookingUid,start:result.start,coachName:window.COACHING_SITE?.name || "Milan Grubor",contactMethod:result.contactMethod||booking?.contactMethod});
      const url=URL.createObjectURL(new Blob([file],{type:"text/calendar;charset=utf-8"}));
      element("booking-calendar-download").href=url;element("booking-calendar-download").hidden=false;
      window.addEventListener("pagehide",()=>URL.revokeObjectURL(url),{once:true});
    }
  }
  async function checkChange() {
    try {
      const result=await api("/api/booking/change-status",{operationId,role});
      if (!result.pending) { complete(result); return; }
      if (result.uncertain) { showStatus("Please check your email.","Your change may have gone through. Please contact me before choosing another time so I can check the booking."); return; }
    } catch(error) { element("booking-status-note").textContent=error.message+" This change is still being processed; please check your email."; }
    window.setTimeout(checkChange,15000);
  }
  submit.addEventListener("click",async()=>{
    if(busy || !owner && !slot) return;
    busy=true; submit.disabled=true;card.setAttribute("aria-busy","true");
    const idle=submit.textContent;submit.textContent=owner ? "Cancelling your call…" : "Booking your new time…";
    element("booking-feedback").hidden=true;
    requestId ||= window.CoachAPI.requestId();
    try {
      const result=await api(owner ? "/api/booking/cancel" : "/api/booking/reschedule",owner ? {reason:reason.value,inviteToReschedule:invite.checked} : slot,requestId);
      if (result.pending) {
        operationId=result.operationId;
        showStatus("Updating your call…",result.uncertain ? "Your change may have gone through. Please contact me before choosing another time so I can check the booking." : "The change is being completed. You’ll receive an email when it is ready.");
        if(!result.uncertain) window.setTimeout(checkChange,15000);
      } else complete(result);
    } catch(error) {
      if (error.code === "reschedule_limit") limited();
      else {element("booking-feedback").textContent=error.message;element("booking-feedback").hidden=false;}

      if(error.code !== "network_error") requestId=null;
      busy=false;submit.disabled=!owner && !slot;card.removeAttribute("aria-busy");
      if(error.code === "slot_unavailable") await calendar?.load(true);
    } finally {submit.textContent=idle;}
  });
  if (!token || !/^[a-f0-9]{64}$/.test(token)) showStatus("This booking link is invalid.",messages.invalid_booking_link);
  else if(owner) card.removeAttribute("aria-busy");
  else open().catch(error=>showStatus("We couldn’t open your booking.",error.message));
})();
