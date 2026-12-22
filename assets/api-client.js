(() => {
  "use strict";
  const preview = location.protocol === "file:" || window.COACHING_SITE?.backend?.mode !== "live";
  let statusPromise = null;
  const messages = {
    sneaky: 'Sneaky.',
    slot_hold_required: 'Select a time before booking.',
    slot_hold_expired: 'Your 15-minute reservation expired. Please choose a time again.',
    booking_retry_expired: 'This retry link has expired. Please enter your details again.',
    duplicate_message: 'This message has already been received. Please wait for a reply.',
    message_filtered: 'Please remove scripts or excessive links from your message.',
    turnstile_setup_required: "The application security check is not ready. Please contact info@milangrubor.com.",
    turnstile_configuration_invalid: "The application security check needs attention. Please contact info@milangrubor.com.",
    turnstile_hostname_mismatch: "The security check is configured for another website address. Please contact info@milangrubor.com.",
    turnstile_unavailable: "The security check is temporarily unavailable. Please try again.",
    turnstile_verification_failed: "The security check expired or failed. Please try again.",
    invalid_email: "You've entered an invalid E-Mail address.",
    invalid_phone: "Please enter a valid phone number including its country code.",
    rate_limited: "Please wait a moment before trying again.",
    slot_unavailable: "That time is no longer available. Please choose another time.",
    service_unavailable: "This service is temporarily unavailable. Please try again later.",
    invalid_request: "Please check your entries and try again.",
    network_error: "We couldn't connect. Please try again."
  };
  messages.delivery_uncertain = "This request is already being processed. Please check your E-Mail before trying again.";
  messages.booking_uncertain = "Your booking may have gone through. Please check your E-Mail or use Contact me before choosing another time.";
  messages.booking_exists = "You've already signed up for a call! You can reschedule in the e-mail you received though.";
  messages.booking_in_progress = "A booking for this email address is being processed. Please wait and check your email before trying again.";
  async function request(path, data, requestId) {
    const controller = new AbortController;
    const timeout = path === "/api/book" ? 55e3 : data ? 27e3 : 16e3;
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(path, {
        method: data ? "POST" : "GET",
        credentials: "same-origin",
        headers: data ? {
          "Content-Type": "application/json",
          ...requestId ? {
            "Idempotency-Key": requestId
          } : {}
        } : {},
        body: data ? JSON.stringify(data) : undefined,
        signal: controller.signal
      });
      let result;
      try {
        result = await response.json();
      } catch {
        result = {};
      }
      if (!response.ok || data && result?.ok !== true) {
        const code = result?.code || "service_unavailable";
        if(code==='sneaky')window.CoachUI?.notify('Sneaky.');
        const helper = await import("./planner/errors.js").catch(()=>null);
        const error = helper ? helper.makeApiError({...result,code},{action:path,messages:{...messages,...window.CoachValidation.messages},status:response.status}) : new Error(window.CoachValidation.messages[code] || messages[code] || messages.service_unavailable);
        error.code = code;
        error.field = result?.field;
        throw error;
      }
      return result;
    } catch (error) {
      if (error.code) throw error;
      const failed = new Error(messages.network_error);
      failed.code = "network_error";
      throw failed;
    } finally {
      clearTimeout(timer);
    }
  }
  function getStatus() {
    if (preview) return Promise.resolve({
      preview: true,
      contact: false,
      newsletter: false,
      calendar: false,
      durationMinutes: 25
    });
    if (!statusPromise) statusPromise = request("/api/status").catch(error => {
      statusPromise = null;
      throw error;
    });
    return statusPromise;
  }
  function submit(path, data, requestId) {
    if (preview) return Promise.resolve({
      ok: true,
      preview: true
    });
    const language = window.MGPublicI18n?.language || document.documentElement?.dataset.language || 'en';
    return request(path, {...data,language:['en','de','fr','sr'].includes(language) ? language : 'en'}, requestId);
  }
  function bookingVerification(options) {
    const security = window.CoachingTurnstile;
    const target = document.querySelector('#main-content');
    return security.take ? security.take('booking', target, options) : security.challenge('booking', target, options);
  }
  window.CoachAPI = Object.freeze({
    preview: preview,
    getStatus: getStatus,
    subscribe: (data, id) => submit("/api/newsletter", data, id),
    contact: (data, id) => submit("/api/contact", data, id),
    requestContact: async (data, id) => submit("/api/application", {...data,turnstileToken:await bookingVerification()}, id),
    availability: (start, end, timeZone, holdToken='') => request(`/api/availability?${new URLSearchParams({
      start: start,
      end: end,
      timeZone: timeZone,
      ...(holdToken?{holdToken}:{})
    })}`),
    hold: async (data, {signal} = {}) => {
      const turnstileToken = await bookingVerification({signal});
      if (signal?.aborted) throw new DOMException('Reservation cancelled.', 'AbortError');
      // Once sent, finish this request before replacing the owner's server hold.
      return submit('/api/booking/hold', {...data, turnstileToken});
    },
    releaseHold: data => submit('/api/booking/release-hold',data),
    retryBooking: token => request('/api/booking/retry',{token}),
    book: async (data, id) => submit("/api/book", {...data,turnstileToken:await bookingVerification()}, id),
    requestId: () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  });
})();
