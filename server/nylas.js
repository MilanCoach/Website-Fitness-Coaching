export const BOOKING_MINUTES = 25;

const apiHosts = {
  eu: "https://api.eu.nylas.com/v3",
  us: "https://api.us.nylas.com/v3"
};

const durationSeconds = BOOKING_MINUTES * 60;

const id = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(value);
const fingerprint = async value => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), byte => byte.toString(16).padStart(2, "0")).join("");
const guestKey = async email => "mg-coaching-" + await fingerprint(email.trim().toLowerCase());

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
    return { calendarId: organizer.booking.calendar_id, conferencing: booking.conferencing };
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
    const available = await measure("nylas_availability", () => slots(env, token, availabilityRange?.start ?? start, availabilityRange?.end ?? end));
    if (!available.includes(start)) fail("slot_unavailable", 409);
    const audio = channel === "whatsapp_audio";
    // Scheduler bookings always invite the guest. Create an organizer-only event
    // instead: iCloud ignores notify_participants=false when attendees are present.
    const body = {
      title: (audio ? "WhatsApp audio call · " : "Coaching call · ") + guest.name,
      description: audio ? "Milan calls " + phone + " on WhatsApp." : "Coaching introduction with " + guest.name + ".",
      ...(audio ? {location: "WhatsApp"} : {conferencing: {
        ...config.conferencing,
        autocreate: {...config.conferencing.autocreate, conf_settings: {
          ...config.conferencing.autocreate.conf_settings,
          settings: {...config.conferencing.autocreate.conf_settings?.settings, use_pmi: false}
        }}
      }}),
      busy: true,
      metadata: {key1: await guestKey(guest.email), key5: env.NYLAS_CONFIGURATION_ID},
      when: {start_time: start, end_time: end}
    };
    let result;
    try {
      result = await measure("nylas_booking", () => request(env, `/grants/${env.NYLAS_GRANT_ID}/events?${new URLSearchParams({calendar_id: calendarId, notify_participants: "false"})}`, {
        body,
        timeout: 12e3
      }));
    } catch {
      fail("booking_uncertain", 503);
    }
    const {response: response, data: data} = result;
    if (response.status === 409) fail("slot_unavailable", 409);
    const created = data?.data;
    if (response.status >= 500 || response.ok && (created?.status === "pending" || created?.status === "cancelled" || typeof created?.id !== "string" || !created.id || created.id.length > 1024)) fail("booking_uncertain", 503);
    if (!response.ok) fail("service_unavailable", 503);
    return {
      booking: {
        booking_id: "call_" + await fingerprint(calendarId + "\n" + created.id),
        event_id: created.id,
        status: "booked",
        conferencing: created.conferencing,
        location: created.location,
        description: created.description
      },
      calendarId: calendarId
    };
  }
  async function upcoming(env, config, email, now) {
    const day = 86400;
    const normalized = email.trim().toLowerCase();
    const taggedGuest = await guestKey(normalized);
    async function search(start, end, tagged = false) {
      let cursor = "";
      for (let page = 0; page < 10; page++) {
        const query = new URLSearchParams({
          calendar_id: config.calendarId,
          limit: "200",
          ...(tagged ? {metadata_pair: "key1:" + taggedGuest} : {
            attendees: normalized,
            start: String(start),
            end: String(end),
            select: "id,status,when,participants"
          })
        });
        if (cursor) query.set("page_token", cursor);
        const {response: response, data: data} = await request(env, `/grants/${env.NYLAS_GRANT_ID}/events?${query}`);
        if (!response.ok || !Array.isArray(data?.data)) fail("service_unavailable", 503);
        const match = data.data.find(event => event?.status !== "cancelled" && (!Number.isSafeInteger(event.when?.end_time) || event.when.end_time > now) && (tagged ? event.metadata?.key1 === taggedGuest : event.participants?.some(person => person.email?.trim().toLowerCase() === normalized)));
        if (match) return match;
        const next = data.next_cursor;
        if (!next) return null;
        if (typeof next !== "string" || next === cursor) fail("service_unavailable", 503);
        cursor = next;
      }
      fail("service_unavailable", 503);
    }
    // Keep finding older Scheduler bookings as well as private events, including
    // an event whose creation succeeded but whose response was lost.
    const matches = await Promise.all([ search(now, now + 365 * day), search(now + 365 * day, now + 367 * day), search(null, null, true) ]);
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
    if (bookingId.startsWith("wa_") || bookingId.startsWith("call_")) {
      if (!eventId || !calendarId) fail("invalid_request", 400);
      try {
        await request(env, `/grants/${env.NYLAS_GRANT_ID}/events/${encodeURIComponent(eventId)}?${new URLSearchParams({calendar_id: calendarId, notify_participants: "false"})}`, {method: "DELETE"});
      } catch {
        // Verify a lost DELETE acknowledgement before retrying cleanup.
      }
      const current = await event(env, eventId, calendarId);
      if (current && current.status !== "cancelled") fail("calendar_cleanup_pending", 503);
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
