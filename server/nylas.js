export const BOOKING_MINUTES = 25;

const apiHosts = {
  eu: "https://api.eu.nylas.com/v3",
  us: "https://api.us.nylas.com/v3"
};

const durationSeconds = BOOKING_MINUTES * 60;

const id = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(value);

export function nylasConfigured(env) {
  return !!env.NYLAS_API_KEY && Object.hasOwn(apiHosts, env.NYLAS_API_REGION) && id(env.NYLAS_GRANT_ID) && id(env.NYLAS_CONFIGURATION_ID);
}

export function zoomJoinUrl(...fields) {
  for (const field of fields) {
    if (typeof field !== "string") continue;
    const links = field.match(/https:\/\/[^\s<>"']+/gi) ?? [];
    for (const link of links) {
      try {
        const url = new URL(link.replaceAll("&amp;", "&"));
        if (url.username || url.password || url.port) continue;
        if (!/(^|\.)zoom\.(us|com)$/i.test(url.hostname)) continue;
        if (/^\/(?:j\/\d+|my\/[\w.-]+|wc\/join\/\d+)(?:\/|$)/.test(url.pathname)) return url.href;
      } catch {
        continue;
      }
    }
  }
  return "";
}

export function createScheduler(provider, fail) {
  function request(env, path, {token: token = env.NYLAS_API_KEY, body: body, method = body ? "POST" : "GET", timeout: timeout = 8e3} = {}) {
    return provider(`${apiHosts[env.NYLAS_API_REGION]}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...body ? {
          "Content-Type": "application/json"
        } : {}
      },
      ...body ? {
        body: JSON.stringify(body)
      } : {}
    }, timeout);
  }
  async function session(env) {
    const {response: response, data: data} = await request(env, "/scheduling/sessions", {
      body: {
        configuration_id: env.NYLAS_CONFIGURATION_ID,
        time_to_live: 5
      },
      timeout: 6e3
    });
    const token = data?.data?.session_id;
    if (!response.ok || typeof token !== "string" || !token) fail("service_unavailable", 503);
    return token;
  }
  async function configuration(env) {
    const path = `/grants/${env.NYLAS_GRANT_ID}/scheduling/configurations/${env.NYLAS_CONFIGURATION_ID}`;
    const {response: response, data: data} = await request(env, path);
    const config = data?.data;
    const booking = config?.event_booking;
    const organizer = config?.participants?.find(participant => participant.is_organizer);
    if (!response.ok || config?.requires_session_auth !== true || !organizer?.booking?.calendar_id || config.availability?.duration_minutes !== BOOKING_MINUTES || (booking?.booking_type ?? "booking") !== "booking" || booking?.disable_emails !== true || booking.notify_participants === true || booking.conferencing?.provider !== "Zoom Meeting" || !id(booking.conferencing.autocreate?.conf_grant_id) || booking.reminders?.some(reminder => reminder.type !== "webhook")) {
      fail("service_unavailable", 503);
    }
    if (booking.conferencing.autocreate.conf_settings?.settings?.use_pmi === true) fail("service_unavailable", 503);
    return { calendarId: organizer.booking.calendar_id };
  }
  async function slots(env, token, start, end) {
    const query = new URLSearchParams({
      start_time: String(start),
      end_time: String(end)
    });
    const {response: response, data: data} = await request(env, `/scheduling/availability?${query}`, {
      token: token
    });
    const timeSlots = data?.data?.time_slots;
    if (!response.ok || timeSlots !== null && !Array.isArray(timeSlots)) fail("service_unavailable", 503);
    return [ ...new Set((timeSlots ?? []).filter(slot => Number.isSafeInteger(slot?.start_time) && slot.start_time >= start && slot.end_time === slot.start_time + durationSeconds && slot.end_time <= end).map(slot => slot.start_time)) ].sort((a, b) => a - b);
  }
  async function availability(env, start, end) {
    if (start >= end) return [];
    return slots(env, await session(env), start, end);
  }
  async function book(env, start, guest, {beforeCreate: beforeCreate, timings: timings = [], channel='video', phone='',availabilityRange} = {}) {
    async function measure(name, work) {
      const began = performance.now();
      try {
        return await work();
      } finally {
        timings.push({
          name: name,
          duration: performance.now() - began
        });
      }
    }
    const [token, config] = await Promise.all([ measure("nylas_session", () => session(env)), measure("nylas_configuration", () => configuration(env)) ]);
    const {calendarId: calendarId} = config;
    if (beforeCreate) await measure("booking_limit", () => beforeCreate(config));
    const end = start + durationSeconds;
    if(channel==='whatsapp_audio'){
      // Reuse the same availability and organizer calendar, with no conferencing request.
      const available=await slots(env,token,availabilityRange?.start??start,availabilityRange?.end??end);
      if(!available.includes(start))fail('slot_unavailable',409);
      let created;
      try{created=await request(env,`/grants/${env.NYLAS_GRANT_ID}/events?${new URLSearchParams({calendar_id:calendarId,notify_participants:'false'})}`,{body:{title:'WhatsApp audio call · '+guest.name,description:'Milan calls '+phone+' on WhatsApp.',location:'WhatsApp',busy:true,participants:[{name:guest.name,email:guest.email}],when:{start_time:start,end_time:end}},timeout:12000});}
      catch{fail('booking_uncertain',503);}
      if(created.response.status===409)fail('slot_unavailable',409);
      if(created.response.status>=500||created.response.ok&&!id(created.data?.data?.id))fail('booking_uncertain',503);
      if(!created.response.ok)fail('service_unavailable',503);
      return {booking:{booking_id:'wa_'+crypto.randomUUID().replaceAll('-',''),event_id:created.data.data.id,status:'booked'},calendarId};
    }
    let result;
    try {
      result = await measure("nylas_booking", () => request(env, "/scheduling/bookings", {
        token: token,
        body: {
          start_time: start,
          end_time: end,
          guest: guest
        },
        timeout: 12e3
      }));
    } catch {
      fail("booking_uncertain", 503);
    }
    const {response: response, data: data} = result;
    if (response.status === 409) fail("slot_unavailable", 409);
    if (response.status >= 500 || response.ok && data?.data?.status === "pending") fail("booking_uncertain", 503);
    const booking = data?.data;
    if (response.ok && (booking?.status !== "booked" || !id(booking?.booking_id))) fail("booking_uncertain", 503);
    if (!response.ok) fail("service_unavailable", 503);
    return {
      booking: booking,
      calendarId: calendarId
    };
  }
  async function upcoming(env, config, email, now) {
    const day = 86400;
    const normalized = email.trim().toLowerCase();
    async function search(start, end) {
      let cursor = "";
      for (let page = 0; page < 10; page++) {
        const query = new URLSearchParams({
          calendar_id: config.calendarId,
          attendees: normalized,
          start: String(start),
          end: String(end),
          limit: "200",
          select: "id,status,when,participants"
        });
        if (cursor) query.set("page_token", cursor);
        const {response: response, data: data} = await request(env, `/grants/${env.NYLAS_GRANT_ID}/events?${query}`);
        if (!response.ok || !Array.isArray(data?.data)) fail("service_unavailable", 503);
        const match = data.data.find(event => event?.status !== "cancelled" && (!Number.isSafeInteger(event.when?.end_time) || event.when.end_time > now) && event.participants?.some(person => person.email?.trim().toLowerCase() === normalized));
        if (match) return match;
        const next = data.next_cursor;
        if (!next) return null;
        if (typeof next !== "string" || next === cursor) fail("service_unavailable", 503);
        cursor = next;
      }
      fail("service_unavailable", 503);
    }
    const matches = await Promise.all([ search(now, now + 365 * day), search(now + 365 * day, now + 367 * day) ]);
    return matches.find(Boolean) || null;
  }
  async function event(env, eventId, calendarId, timeout) {
    if (typeof eventId !== "string" || !eventId || typeof calendarId !== "string" || !calendarId) return null;
    const query = new URLSearchParams({
      calendar_id: calendarId
    });
    const path = `/grants/${env.NYLAS_GRANT_ID}/events/${encodeURIComponent(eventId)}?${query}`;
    const {response: response, data: data} = await request(env, path, {
      timeout: timeout
    });
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok || !data?.data) fail("service_unavailable", 503);
    return data.data;
  }
  async function cancel(env, bookingId, reason, eventId, calendarId) {
    if (!id(bookingId)) fail("invalid_request", 400);
    if(bookingId.startsWith('wa_')){
      const response=await request(env,`/grants/${env.NYLAS_GRANT_ID}/events/${encodeURIComponent(eventId)}?${new URLSearchParams({calendar_id:calendarId,notify_participants:'false'})}`,{method:'DELETE'});
      if(!response.response.ok&&![404,410].includes(response.response.status))fail('calendar_cleanup_pending',503);
      return;
    }
    const token = await session(env);
    let result;
    try {
      result = await request(env, `/scheduling/bookings/${encodeURIComponent(bookingId)}`, {
        token, method: "DELETE", body: { cancellation_reason: reason }, timeout: 12000
      });
    } catch (error) {
      const current = await event(env, eventId, calendarId);
      if (!current || current.status === "cancelled") return;
      throw error;
    }
    const current = await event(env, eventId, calendarId);
    if (!current || current.status === "cancelled") return;
    if (!result.response.ok) fail("calendar_cleanup_pending", 503);
    fail("calendar_cleanup_pending", 503);
  }
  return {
    cancel,
    availability: availability,
    book: book,
    event: event,
    upcoming: upcoming
  };
}
