import {onboardingDatabase} from './identity-fixture.mjs';
import {verifiedBookingHandler} from './verified-booking-fixture.mjs';
import test from "node:test";

import assert from "node:assert/strict";

import worker, { createHandler } from "../server/worker.js";

import { EMAIL_TEMPLATES } from "../server/email-templates.js";

import { createEmailOutbox } from "../server/email-outbox.js";

import { memoryD1 } from "./d1-helper.mjs";

const now = Date.parse("2026-11-08T12:00:00Z");

const start = "2026-11-09T10:00:00.000Z";

const startSeconds = Date.parse(start) / 1e3;

const endSeconds = startSeconds + 25 * 60;

const details = {
  name: "Milan Grubor",
  email: "client@example.com",
  message: "A coaching enquiry.",
  website: ""
};

const bookingDetails = {
  ...details,
  start: start,
  timeZone: "Europe/Berlin"
};

const zoomUrl = "https://zoom.example.invalid/";

const joinUrl = "https://us02web.zoom.us/j/123456789?pwd=invite";

const env = () => ({
  PLUNK_API_KEY: "test-only",
  MAIL_TO: "owner@example.com",
  NYLAS_API_KEY: "nylas-test",
  NYLAS_API_REGION: "eu",
  NYLAS_GRANT_ID: "icloud-grant",
  NYLAS_CONFIGURATION_ID: "coaching-config",
  NYLAS_WEBHOOK_SECRET: "webhook-test-only",
  ANALYTICS_DB: memoryD1(),
  ONBOARDING_DB: onboardingDatabase(),
  REQUEST_LIMITER: {
    limit: async () => ({
      success: true
    })
  },
  RECIPIENT_LIMITER: {
    limit: async () => ({
      success: true
    })
  }
});

const request = (path, body, options = {}) => new Request(`https://coaching.example/api/${path}`, {
  method: "POST",
  headers: {
    Origin: "https://coaching.example",
    "Content-Type": "application/json",
    "Idempotency-Key": "test-request-1234",
    ...options
  },
  body: JSON.stringify(body)
});

const okay = (value, status = 200) => new Response(JSON.stringify(value), {
  status: status
});

const queued = () => okay({
  success: true,
  data: {
    emails: [ {
      status: "queued"
    } ]
  }
});

function mockHandler(callback, clock = () => now) {
  return verifiedBookingHandler(createHandler({turnstileVerify:async()=>true,
    now: clock,
    fetch: callback
  }), clock);
}

function providerGate() {
  let enter, release;
  const entered = new Promise(resolve => {
    enter = resolve;
  });
  const resumed = new Promise(resolve => {
    release = resolve;
  });
  return {
    entered: entered,
    release: release,
    async wait() {
      enter();
      await resumed;
    }
  };
}

function mockScheduler({slots: slots = [ {
  start_time: startSeconds,
  end_time: endSeconds,
  participants: [ "private@example.com" ]
} ], availabilityWindowStart: availabilityWindowStart, bookingStatus: bookingStatus = "booked", bookingResponseStatus: bookingResponseStatus = 200, bookingConnectionFails: bookingConnectionFails = false, bookingGate: bookingGate, eventGate: eventGate, emailGate: emailGate, configuration: configuration, eventStart: eventStart = startSeconds, confirmationFails: confirmationFails = false, upcomingEvents: upcomingEvents = [], clock: clock = () => now, emailResponse: emailResponse} = {}) {
  const calls = [];
  const sends = [];
  const eventRecord = {
    id: "event-123",
    title: "Coaching call",
    status: "confirmed",
    participants: [ {
      email: details.email
    } ],
    conferencing: {
      details: {
        url: joinUrl
      }
    },
    when: {
      start_time: eventStart,
      end_time: eventStart + 25 * 60
    }
  };
  const handle = mockHandler(async (url, options) => {
    const path = new URL(url).pathname;
    const payload = options.body ? JSON.parse(options.body) : null;
    calls.push({
      url: url,
      path: path,
      options: options,
      payload: payload
    });
    if (path === "/v3/scheduling/sessions") {
      assert.equal(options.headers.Authorization, "Bearer nylas-test");
      assert.deepEqual(payload, {
        configuration_id: "coaching-config",
        time_to_live: 5
      });
      return okay({
        data: {
          session_id: "private-session"
        }
      });
    }
    if (path === "/v3/grants/icloud-grant/scheduling/configurations/coaching-config") {
      return okay({
        data: configuration ?? {
          requires_session_auth: true,
          participants: [ {
            is_organizer: true,
            booking: {
              calendar_id: "icloud-calendar"
            }
          } ],
          availability: {
            duration_minutes: 25
          },
          event_booking: {
            title: "Coaching call",
            booking_type: "booking",
            disable_emails: true,
            notify_participants: false,
            conferencing: {
              provider: "Zoom Meeting",
              autocreate: {
                conf_grant_id: "zoom-grant"
              }
            }
          }
        }
      });
    }
    if (path === "/v3/scheduling/availability") {
      assert.equal(options.headers.Authorization, "Bearer private-session");
      assert.equal(new URL(url).searchParams.has("start_time"), true);
      if (availabilityWindowStart !== undefined && Number(new URL(url).searchParams.get("start_time")) !== availabilityWindowStart) {
        return okay({
          data: {
            time_slots: []
          }
        });
      }
      return okay({
        data: {
          time_slots: slots
        }
      });
    }
    if (path === "/v3/grants/icloud-grant/events") {
      assert.equal(options.headers.Authorization, "Bearer nylas-test");
      assert.equal(new URL(url).searchParams.get("attendees"), details.email);
      return okay({
        data: upcomingEvents
      });
    }
    if (path === "/v3/scheduling/bookings") {
      if (bookingGate) await bookingGate.wait();
      if (bookingConnectionFails) throw new TypeError("Test connection failure");
      assert.equal(options.headers.Authorization, "Bearer private-session");
      assert.deepEqual(payload, {
        start_time: startSeconds,
        end_time: endSeconds,
        guest: {
          name: details.name,
          email: details.email,
          timezone: "Europe/Berlin"
        }
      });
      if (bookingResponseStatus !== 200) return okay({
        error: {
          type: "test_booking_error"
        }
      }, bookingResponseStatus);
      eventRecord.status = "confirmed";
      eventRecord.when = {
        start_time: eventStart,
        end_time: eventStart + 25 * 60
      };
      return okay({
        data: {
          booking_id: "booking-123",
          status: bookingStatus,
          event_id: "event-123"
        }
      });
    }
    if (path === "/v3/grants/icloud-grant/events/event-123") {
      assert.equal(new URL(url).searchParams.get("calendar_id"), "icloud-calendar");
      if (eventGate) await eventGate.wait();
      return okay({
        data: eventRecord
      });
    }
    if (url === "https://next-api.useplunk.com/v1/send") {
      sends.push(payload);
      if (emailGate) await emailGate.wait();
      if (emailResponse) return emailResponse(payload, options);
      return confirmationFails && payload.to === details.email ? okay({}, 500) : queued();
    }
    assert.fail(`Unexpected provider request to ${path}`);
  }, clock);
  return {
    handle: handle,
    calls: calls,
    sends: sends,
    eventRecord: eventRecord
  };
}

function mockCounters(settings = env()) {
  const writes = [];
  const tasks = [];
  const database = settings.ANALYTICS_DB || memoryD1();
  settings.ANALYTICS_DB = {
    ...database,
    prepare(sql) {
      if (!sql.includes("INSERT INTO weekly_analytics")) return database.prepare(sql);
      assert.match(sql, /ON CONFLICT \(week_start, metric\) DO UPDATE SET total = total \+ 1/);
      return {
        bind(week, metric) {
          return {
            async run() {
              writes.push([ week, metric ]);
              return database.prepare(sql).bind(week, metric).run();
            }
          };
        }
      };
    }
  };
  return {
    settings: settings,
    writes: writes,
    context: {
      waitUntil(task) {
        tasks.push(task);
      }
    },
    async flush() {
      await Promise.all(tasks);
    }
  };
}

test("strict phone metadata rejects junk, accepts valid international formatting", () => {
  const V = globalThis.CoachValidation;
  assert.equal(V.phone("+49 1512 3456789"), "+4915123456789");
  for (const phone of [ "1234567", "+12222222222", "+49 hello", "+000 12345" ]) assert.equal(V.phone(phone), null);
  assert.equal(V.validateDetails({
    ...details,
    phone: "+4915123456789",
    goals: "",
    obstacles: ""
  }, "whatsapp"), null);
  assert.equal(V.email("name+tag@example.co.uk"), true);
  for (const email of [ "a..b@example.com", "name@-bad.com", "name@example", "hello there@example.com" ]) assert.equal(V.email(email), false);
  assert.equal(V.name("Željko O’Connor"), true);
  assert.equal(V.name("12345"), false);
});

test("contact and application accept single or multiple name words and validate salutations", async () => {
  const V = globalThis.CoachValidation;
  for (const name of [ "A -", "John 123", "John\nDoe" ]) assert.equal(V.name(name), false);
  for (const name of [ "Grubor", "Anne-Marie", "Anne-Marie  O’Connor", "J. Li", "马 伟", "María García León" ]) assert.equal(V.name(name), true);
  for (const salutation of [ undefined, "", "Mr.", "Ms.", "Other" ]) {
    assert.equal(V.validateDetails({
      ...details,
      salutation: salutation
    }), null);
  }
  const handle = mockHandler(async () => assert.fail("Invalid details reached a provider"));
  for (const path of [ "contact", "application", "book" ]) {
    const single = await handle(request(path, {
      ...bookingDetails,
      name: "John 123"
    }), env());
    assert.equal(single.status, 400);
    assert.deepEqual(await single.json(), {
      code: "invalid_name",
      field: "name"
    });
    const invalid = await handle(request(path, {
      ...bookingDetails,
      salutation: "Unknown"
    }), env());
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), {
      code: "invalid_salutation",
      field: "salutation"
    });
  }
});

test("contact sends separate Plunk messages with distinct keys and escaped content", async () => {
  const sends = [];
  const handle = mockHandler(async (url, options) => {
    assert.equal(url, "https://next-api.useplunk.com/v1/send");
    assert.equal(options.headers.Authorization, "Bearer test-only");
    sends.push({
      body: JSON.parse(options.body),
      key: options.headers["Idempotency-Key"]
    });
    return queued();
  });
  const response = await handle(request("contact", {
    ...details,
    salutation: "Ms.",
    message: "<b>no<\/b> {{subscribeUrl}}"
  }), env());
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    ok: true,
    confirmationEmail: true
  });
  assert.equal(sends.length, 2);
  const [notice, receipt] = sends;
  assert.equal(notice.body.to, "owner@example.com");
  assert.equal(notice.body.reply, details.email);
  assert.equal(notice.body.template, EMAIL_TEMPLATES.enquiryOwner);
  assert.match(notice.body.data.message.value, /&lt;b&gt;/);
  assert.equal(notice.body.data.salutation.value, "Ms.");
  assert.equal(notice.body.data.applicantEmail.value, details.email);
  assert.equal(notice.body.data.message.value.includes("{{subscribeUrl}}"), false);
  assert.equal(notice.body.data.isWhatsapp.value, false);
  for (const { body } of sends) {
    assert.equal("subject" in body, false);
    assert.equal("body" in body, false);
    assert.equal("from" in body, false);
    assert.equal("email" in body.data, false);
    for (const field of Object.values(body.data)) assert.equal(field.persistent, false);
  }
  assert.equal(receipt.body.to, details.email);
  assert.equal(receipt.body.template, EMAIL_TEMPLATES.enquiryReceipt);
  assert.equal("subscribed" in receipt.body, false);
  assert.notEqual(notice.key, receipt.key);
});

test("an enquiry succeeds even if Plunk rejects its acknowledgement", async () => {
  const handle = mockHandler(async (_url, options) => JSON.parse(options.body).to === "owner@example.com" ? queued() : okay({
    success: false
  }, 503));
  const response = await handle(request("contact", details), env());
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    ok: true,
    confirmationEmail: false
  });
});

test("optional WhatsApp goals and obstacle may be empty; invalid phone never reaches provider", async () => {
  let calls = 0;
  const handle = mockHandler(async () => {
    calls++;
    return queued();
  });
  assert.equal((await handle(request("application", {
    ...details,
    phone: "+4915123456789",
    goals: "",
    obstacles: ""
  }), env())).status, 202);
  const bad = await handle(request("application", {
    ...details,
    phone: "+12222222222"
  }), env());
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).field, "phone");
  assert.equal(calls, 2);
});

test("newsletter uses the saved confirmation template without changing subscription status", async () => {
  let payload;
  const handle = mockHandler(async (url, options) => {
    assert.equal(url, "https://next-api.useplunk.com/v1/send");
    payload = JSON.parse(options.body);
    return queued();
  });
  assert.equal((await handle(request("newsletter", {
    email: details.email
  }), env())).status, 202);
  assert.equal(payload.to, details.email);
  assert.equal(payload.template, EMAIL_TEMPLATES.newsletterConfirmation);
  assert.equal("body" in payload, false);
  assert.equal("subject" in payload, false);
  assert.equal("subscribed" in payload, false);
});

test("wrong origin, large bodies and exhausted rate limits stop delivery", async () => {
  let calls = 0;
  const handle = mockHandler(async () => {
    calls++;
    return okay({});
  });
  assert.equal((await handle(request("contact", details, {
    Origin: "https://other.example"
  }), env())).status, 403);
  assert.equal((await handle(request("contact", {
    ...details,
    message: "x".repeat(9e3)
  }), env())).status, 413);
  const limited = env();
  limited.REQUEST_LIMITER.limit = async () => ({
    success: false
  });
  assert.equal((await handle(request("contact", details), limited)).status, 429);
  assert.equal(calls, 0);
});

test("provider errors and missing setup never produce a success response", async () => {
  const handle = mockHandler(async () => okay({
    message: "provider detail must stay private"
  }, 500));
  for (const path of [ "contact", "newsletter" ]) {
    const response = await handle(request(path, details), env());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      code: "service_unavailable"
    });
  }
  assert.equal((await handle(request("contact", details), {
    ...env(),
    PLUNK_API_KEY: ""
  })).status, 503);
  const skipped = mockHandler(async () => okay({
    success: true,
    data: {
      emails: [ {
        status: "skipped"
      } ]
    }
  }));
  assert.equal((await skipped(request("newsletter", details), env())).status, 503);
});

test("availability opens a private Nylas session and exposes only normalized 25-minute slot starts", async () => {
  const valid = {
    start_time: startSeconds,
    end_time: endSeconds,
    private: "private@example.com"
  };
  const {handle: handle, calls: calls} = mockScheduler({
    slots: [ valid, valid, {
      ...valid,
      end_time: endSeconds + 300
    } ]
  });
  const analytics = mockCounters();
  const response = await handle(new Request(`https://coaching.example/api/availability?${new URLSearchParams({
    start: "2026-11-09T00:00:00.000Z",
    end: "2026-11-10T00:00:00.000Z",
    timeZone: "Europe/Berlin"
  })}`), analytics.settings, analytics.context);
  assert.deepEqual(await response.json(), {
    slots: [ start ],
    timeZone: "Europe/Berlin",
    durationMinutes: 25,
    windowStart: "2026-11-09T00:00:00.000Z",
    windowEnd: "2026-11-10T00:00:00.000Z"
  });
  assert.match(calls[0].url, /^https:\/\/api\.eu\.nylas\.com\//);
  assert.equal(new URL(calls[1].url).searchParams.get("start_time"), String(Date.parse("2026-11-09T00:00:00.000Z") / 1e3));
  await analytics.flush();
  assert.deepEqual(analytics.writes, [ [ "2026-11-02", "calendar_availability_requests" ] ]);
});

test("booking accepts an advertised slot when a different availability window would omit it", async () => {
  const availabilityStart = "2026-11-09T00:00:00.000Z";
  const {handle: handle, calls: calls, sends: sends} = mockScheduler({
    availabilityWindowStart: Date.parse(availabilityStart) / 1e3
  });
  const availability = await handle(new Request(`https://coaching.example/api/availability?${new URLSearchParams({
    start: availabilityStart,
    end: "2026-11-10T00:00:00.000Z",
    timeZone: "Europe/Berlin"
  })}`), env());
  assert.equal(availability.status, 200);
  assert.deepEqual((await availability.json()).slots, [ start ]);
  const response = await handle(request("book", bookingDetails), env());
  assert.equal(response.status, 201);
  assert.equal((await response.json()).confirmationEmail, true);
  assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 1);
  assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/availability").length, 1);
  assert.equal(sends.length, 2);
});

test("booking responds after Nylas confirms without waiting for the Zoom lookup or emails", async () => {
  const bookingGate = providerGate(), eventGate = providerGate(), emailGate = providerGate();
  const {handle: handle, calls: calls, sends: sends} = mockScheduler({
    bookingGate: bookingGate,
    eventGate: eventGate,
    emailGate: emailGate
  });
  const background = [];
  let responseFinished = false, backgroundFinished = false;
  const responsePromise = handle(request("book", bookingDetails), env(), {
    waitUntil(task) {
      background.push(task);
    }
  }).then(response => {
    responseFinished = true;
    return response;
  });
  try {
    await bookingGate.entered;
    assert.equal(responseFinished, false);
    assert.equal(sends.length, 0);
    bookingGate.release();
    await eventGate.entered;
    const result = await Promise.race([ responsePromise.then(response => ({
      response: response
    })), new Promise(resolve => setImmediate(() => resolve({
      blocked: true
    }))) ]);
    assert.equal(result.blocked, undefined, "a confirmed booking must not wait for its notification work");
    assert.equal(result.response.status, 201);
    assert.deepEqual(await result.response.json(), {
      ok: true,
      bookingUid: "booking-123",
      start, timeZone: "Europe/Berlin", contactMethod: "video",
      summary: {name: details.name, email: details.email, phone: null, start, timeZone: "Europe/Berlin", contactMethod: "video", durationMinutes: 25},
      confirmationEmailPending: true
    });
    assert.ok(background.length > 0);
    const backgroundWork = Promise.all(background).then(() => {
      backgroundFinished = true;
    });
    assert.equal(backgroundFinished, false);
    assert.equal(sends.length, 0);
    eventGate.release();
    await emailGate.entered;
    assert.equal(backgroundFinished, false);
    assert.ok(sends.length >= 1);
    emailGate.release();
    await backgroundWork;
    assert.equal(backgroundFinished, true);
    assert.equal(sends.length, 2);
    assert.equal(sends.find(({to: to}) => to === details.email).data.zoomUrl.value, joinUrl);
    assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 1);
  } finally {
    bookingGate.release();
    eventGate.release();
    emailGate.release();
    await responsePromise;
    await Promise.all(background);
  }
});

test("booking emails and analytics follow a provider-confirmed booking", async () => {
  const {handle: handle, calls: calls, sends: sends} = mockScheduler();
  const analytics = mockCounters();
  const response = await handle(request("book", {
    ...bookingDetails,
    salutation: "Other",
    eventTypeId: 999,
    allowConflicts: true
  }), analytics.settings, analytics.context);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    ok: true,
    bookingUid: "booking-123",
      start, timeZone: "Europe/Berlin", contactMethod: "video",
      summary: {name: details.name, email: details.email, phone: null, start, timeZone: "Europe/Berlin", contactMethod: "video", durationMinutes: 25},
    confirmationEmailPending: true
  });
  await analytics.flush();
  const bookedAt = calls.findIndex(({path: path}) => path === "/v3/scheduling/bookings");
  const detailsAt = calls.findIndex(({path: path}) => path === "/v3/grants/icloud-grant/events/event-123");
  assert.ok(bookedAt >= 2 && detailsAt > bookedAt);
  assert.equal(calls.some(({path: path}) => path === "/v3/scheduling/availability"), false);
  assert.match(response.headers.get("Server-Timing"), /booking_total;dur=\d+(?:\.\d+)?/);
  const confirmation = sends.find(({to: to}) => to === details.email);
  assert.equal(confirmation.template, EMAIL_TEMPLATES.bookingConfirmation);
  assert.match(confirmation.data.meetingTime.value, /11:00/);
  assert.equal(confirmation.data.zoomUrl.value, joinUrl);
  assert.equal(confirmation.data.durationMinutes.value, 25);
  assert.equal(confirmation.data.hasZoomUrl.value, true);
  const owner = sends.find(({to: to}) => to === "owner@example.com");
  assert.equal(owner.template, EMAIL_TEMPLATES.bookingOwner);
  assert.equal(owner.data.message.value, details.message);
  assert.equal(owner.data.bookingReference.value, "booking-123");
  assert.deepEqual(analytics.writes, [ [ "2026-11-02", "bookings_confirmed" ] ]);
});

test("a background confirmation failure is persisted without changing the confirmed booking", async t => {
  const errorLog = t.mock.method(console, "error", () => {});
  const {handle: handle, calls: calls, sends: sends} = mockScheduler({
    confirmationFails: true
  });
  const settings = env();
  const background = [];
  const response = await handle(request("book", bookingDetails), settings, {
    waitUntil(task) {
      background.push(task);
    }
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    ok: true,
    bookingUid: "booking-123",
      start, timeZone: "Europe/Berlin", contactMethod: "video",
      summary: {name: details.name, email: details.email, phone: null, start, timeZone: "Europe/Berlin", contactMethod: "video", durationMinutes: 25},
    confirmationEmailPending: true
  });
  await Promise.all(background);
  assert.ok(background.length > 0);
  assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 1);
  assert.equal(sends.length, 2);
  assert.ok(errorLog.mock.calls.some(({arguments: args}) => args[0] === "Booking email submission deferred for retry"));
  const pending = settings.ANALYTICS_DB.sqlite.prepare("SELECT * FROM email_outbox WHERE status = 'pending'").all();
  assert.equal(pending.length, 1);
  assert.equal(JSON.parse(pending[0].payload).wire.key, "booking-confirmation-booking-123");
});

test("confirmed booking survives confirmation email failure and returns private fallback details to the applicant", async () => {
  const {handle: handle} = mockScheduler({
    confirmationFails: true
  });
  const response = await handle(request("book", bookingDetails), env());
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    ok: true,
    bookingUid: "booking-123",
      start, timeZone: "Europe/Berlin", contactMethod: "video",
      summary: {name: details.name, email: details.email, phone: null, start, timeZone: "Europe/Berlin", contactMethod: "video", durationMinutes: 25},
    confirmationEmail: false,
    contactEmail: "owner@example.com",
    zoomUrl: joinUrl
  });
});

test("pending, taken or misconfigured bookings produce no confirmation email or confirmed count", async () => {
  for (const [fixture, status, created] of [ [ {
    bookingStatus: "pending"
  }, 503, true ], [ {
    bookingResponseStatus: 409
  }, 409, true ], [ {
    configuration: {
      requires_session_auth: false
    }
  }, 503, false ] ]) {
    const {handle: handle, calls: calls, sends: sends} = mockScheduler(fixture);
    const analytics = mockCounters();
    const response = await handle(request("book", bookingDetails), analytics.settings, analytics.context);
    assert.equal(response.status, status);
    assert.equal(calls.some(({path: path}) => path === "/v3/scheduling/bookings"), created);
    assert.equal(sends.length, 0);
    await analytics.flush();
    assert.deepEqual(analytics.writes, []);
  }
});

test("booking errors do not trigger a different availability query or confirmation emails", async () => {
  for (const bookingResponseStatus of [ 400, 401, 403, 422, 429 ]) {
    const {handle: handle, calls: calls, sends: sends} = mockScheduler({
      bookingResponseStatus: bookingResponseStatus,
      slots: null
    });
    const response = await handle(request("book", bookingDetails), env());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      code: "service_unavailable"
    });
    assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 1);
    assert.equal(calls.some(({path: path}) => path === "/v3/scheduling/availability"), false);
    assert.equal(sends.length, 0);
  }
});

test("an uncertain booking write is not retried or followed by confirmation emails", async () => {
  for (const fixture of [ {
    bookingResponseStatus: 500
  }, {
    bookingConnectionFails: true
  } ]) {
    const {handle: handle, calls: calls, sends: sends} = mockScheduler(fixture);
    const response = await handle(request("book", bookingDetails), env());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      code: "booking_uncertain"
    });
    assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 1);
    assert.equal(sends.length, 0);
  }
});

test("the same email cannot book a second upcoming call, including case and whitespace changes", async () => {
  const settings = env();
  const {handle: handle, calls: calls, sends: sends} = mockScheduler();
  assert.equal((await handle(request("book", bookingDetails), settings)).status, 201);
  const again = await handle(request("book", {
    ...bookingDetails,
    email: "  CLIENT@EXAMPLE.COM  "
  }), settings);
  assert.equal(again.status, 409);
  assert.deepEqual(await again.json(), {
    code: "booking_exists"
  });
  assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 1);
  assert.equal(sends.length, 2);
  const row = settings.ANALYTICS_DB.sqlite.prepare("SELECT * FROM booking_guards").get();
  assert.match(row.email_hash, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(row).toLowerCase().includes(details.email), false);
});

test("booking limits survive a new handler instance", async () => {
  const settings = env();
  const first = mockScheduler(), second = mockScheduler();
  assert.equal((await first.handle(request("book", bookingDetails), settings)).status, 201);
  const again = await second.handle(request("book", bookingDetails), settings);
  assert.equal(again.status, 409);
  assert.equal(second.calls.some(({path: path}) => path === "/v3/scheduling/bookings"), false);
});

test("simultaneous requests for the same email create at most one booking", async () => {
  const settings = env();
  const bookingGate = providerGate();
  const first = mockScheduler({
    bookingGate: bookingGate
  }), second = mockScheduler();
  const pending = first.handle(request("book", bookingDetails), settings);
  try {
    await bookingGate.entered;
    const again = await second.handle(request("book", bookingDetails, {
      "Idempotency-Key": "another-request-1234"
    }), settings);
    assert.equal(again.status, 409);
    assert.deepEqual(await again.json(), {
      code: "booking_in_progress"
    });
    assert.equal(second.calls.some(({path: path}) => path === "/v3/scheduling/bookings"), false);
  } finally {
    bookingGate.release();
    assert.equal((await pending).status, 201);
  }
});

test("a cancelled call allows the same email to book again", async () => {
  const settings = env();
  const {handle: handle, calls: calls, eventRecord: eventRecord} = mockScheduler();
  assert.equal((await handle(request("book", bookingDetails), settings)).status, 201);
  eventRecord.status = "cancelled";
  assert.equal((await handle(request("book", bookingDetails), settings)).status, 201);
  assert.equal(calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 2);
});

test("a definite booking failure releases the reservation for a retry", async () => {
  const settings = env();
  const failed = mockScheduler({
    bookingResponseStatus: 400
  });
  assert.equal((await failed.handle(request("book", bookingDetails), settings)).status, 503);
  const retry = mockScheduler();
  assert.equal((await retry.handle(request("book", bookingDetails), settings)).status, 201);
});

test("an uncertain booking blocks another create attempt without extending its hold", async () => {
  const settings = env();
  const failed = mockScheduler({
    bookingConnectionFails: true
  });
  assert.equal((await failed.handle(request("book", bookingDetails), settings)).status, 503);
  const previous = settings.ANALYTICS_DB.sqlite.prepare("SELECT uncertain_until FROM booking_guards").get().uncertain_until;
  const retry = mockScheduler();
  const response = await retry.handle(request("book", {
    ...bookingDetails,
    start: "2026-11-10T10:00:00.000Z"
  }), settings);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    code: "booking_uncertain"
  });
  assert.equal(retry.calls.some(({path: path}) => path === "/v3/scheduling/bookings"), false);
  assert.equal(settings.ANALYTICS_DB.sqlite.prepare("SELECT uncertain_until FROM booking_guards").get().uncertain_until, previous);
});

test("bookings made before the guard was installed are included in the email limit", async () => {
  const upcomingEvents = [ {
    id: "existing-event",
    title: "Coaching call",
    status: "confirmed",
    when: {
      start_time: startSeconds,
      end_time: endSeconds
    },
    participants: [ {
      email: "CLIENT@EXAMPLE.COM"
    } ]
  } ];
  const {handle: handle, calls: calls, sends: sends} = mockScheduler({
    upcomingEvents: upcomingEvents
  });
  const response = await handle(request("book", bookingDetails), env());
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    code: "booking_exists"
  });
  assert.equal(calls.some(({path: path}) => path === "/v3/scheduling/bookings"), false);
  assert.equal(sends.length, 0);
});

test("booking is unavailable when the persistent guard cannot be used", async () => {
  const settings = env();
  delete settings.ANALYTICS_DB;
  const {handle: handle, calls: calls} = mockScheduler();
  const response = await handle(request("book", bookingDetails), settings);
  assert.equal(response.status, 503);
  assert.equal(calls.some(({path: path}) => path === "/v3/scheduling/bookings"), false);
});

test("page counters use the actual HTML responses and retain weekly totals only", async () => {
  const analytics = mockCounters({
    ASSETS: {
      fetch: async request => {
        if (new URL(request.url).pathname === "/index.html") return Response.redirect("https://coaching.example/");
        return new Response("page", {
          headers: {
            "Content-Type": "text/html; charset=utf-8"
          }
        });
      }
    }
  });
  const {settings: settings, context: context} = analytics;
  const handle = mockHandler(() => assert.fail("Page load made a provider request"));
  for (const path of [ "/", "/?retry=1", "/application/", "/faq.html", "/privacy-policy", "/legal-notice.html", "/index.html", "/assets/styles.css" ]) {
    await handle(new Request(`https://coaching.example${path}`), settings, context);
  }
  await handle(new Request("https://coaching.example/", {
    method: "HEAD"
  }), settings, context);
  await analytics.flush();
  assert.deepEqual(analytics.writes, [ "home", "home", "application", "faq", "privacy_policy", "legal_notice" ].map(page => [ "2026-11-02", `${page}_page_requests` ]));
});

test("unavailable analytics cannot interrupt a WhatsApp submission", async () => {
  const settings = {
    ...env(),
    ANALYTICS_DB: {
      prepare() {
        throw new Error("offline");
      }
    }
  };
  const tasks = [];
  const {handle: handle} = mockScheduler();
  const response = await handle(request("application", {
    ...details,
    phone: "+4915123456789"
  }), settings, {
    waitUntil(task) {
      tasks.push(task);
    }
  });
  assert.equal(response.status, 202);
  assert.equal(tasks.length, 1);
  await Promise.all(tasks);
});

test("authenticated Nylas reminder forwards the correct guest and skips cancelled or moved calls", async () => {
  const path = "https://coaching.example/api/nylas/reminders";
  const notification = JSON.stringify({
    type: "booking.reminder",
    data: {
      grant_id: "icloud-grant",
      object: {
        configuration_id: "coaching-config",
        booking_id: "booking-123",
        booking_info: {
          event_id: "event-123",
          organizer_calendar_id: "icloud-calendar",
          start_time: startSeconds,
          organizer_email: "organizer@example.com",
          guest_timezone: "Europe/Berlin",
          location: zoomUrl,
          participants: [ {
            email: "organizer@example.com"
          }, {
            email: details.email,
            name: details.name
          } ]
        }
      }
    }
  });
  const key = await crypto.subtle.importKey("raw", (new TextEncoder).encode(env().NYLAS_WEBHOOK_SECRET), {
    name: "HMAC",
    hash: "SHA-256"
  }, false, [ "sign" ]);
  const signature = Buffer.from(await crypto.subtle.sign("HMAC", key, (new TextEncoder).encode(notification))).toString("hex");
  const webhook = (provided = signature) => new Request(path, {
    method: "POST",
    headers: {
      "x-nylas-signature": provided
    },
    body: notification
  });
  const {handle: handle, sends: sends} = mockScheduler();
  assert.equal(await (await handle(new Request(`${path}?challenge=ready`), env())).text(), "ready");
  assert.equal((await handle(webhook("0".repeat(64)), env())).status, 401);
  assert.equal((await handle(webhook(), env())).status, 200);
  assert.equal(sends.length, 1);
  assert.equal(sends[0].to, details.email);
  assert.equal(sends[0].template, EMAIL_TEMPLATES.bookingReminder);
  assert.equal(sends[0].data.zoomUrl.value, joinUrl);
  const moved = mockScheduler({
    eventStart: startSeconds + 3600
  });
  assert.equal((await moved.handle(webhook(), env())).status, 200);
  assert.equal(moved.sends.length, 0);
});

test("failed booking mail resumes in a fresh handler without recreating the call or changing the saved message", async t => {
  t.mock.method(console, "error", () => {});
  const settings = env();
  let clock = now;
  const first = mockScheduler({
    clock: () => clock,
    confirmationFails: true
  });
  assert.equal((await first.handle(request("book", bookingDetails), settings)).status, 201);
  const saved = JSON.parse(settings.ANALYTICS_DB.sqlite.prepare("SELECT payload FROM email_outbox WHERE status = 'pending'").get().payload).wire;
  assert.equal(JSON.parse(saved.body).template, EMAIL_TEMPLATES.bookingConfirmation);
  settings.MAIL_FROM_NAME = "Updated display name";
  clock += 6e4;
  const second = mockScheduler({
    clock: () => clock
  });
  const tasks = [];
  const response = await second.handle(new Request("https://coaching.example/api/status"), settings, {
    waitUntil(task) {
      tasks.push(task);
    }
  });
  assert.equal(response.status, 200);
  await Promise.all(tasks);
  const sends = second.calls.filter(({url: url}) => url === "https://next-api.useplunk.com/v1/send");
  assert.equal(sends.length, 1);
  assert.equal(sends[0].options.body, saved.body);
  assert.equal(sends[0].options.headers["Idempotency-Key"], saved.key);
  assert.equal(second.calls.some(({path: path}) => path === "/v3/scheduling/bookings"), false);
  assert.equal(settings.ANALYTICS_DB.sqlite.prepare("SELECT COUNT(*) AS total FROM email_outbox WHERE status = 'accepted' AND payload IS NULL").get().total, 2);
  assert.equal(typeof worker.scheduled, "function");
});

test("an email prepared before the template update retains its body and key when retried", async () => {
  const settings = env();
  const wire = {
    body: JSON.stringify({
      from: { email: "coach@example.com", name: "Previous sender" },
      to: details.email,
      subject: "Previously prepared confirmation",
      body: "<p>A confirmation already stored before deployment.</p>"
    }),
    key: "booking-confirmation-legacy-booking"
  };
  const queue = createEmailOutbox({ now: () => now, deliver: () => assert.fail("Enqueue must not deliver") });
  await queue.enqueue(settings, [{
    id: "booking-confirmation:legacy-booking",
    expiresAt: now + 60 * 60 * 1e3,
    payload: {
      kind: "confirmation",
      wire,
      event: { id: "event-123", calendarId: "icloud-calendar", startSeconds }
    }
  }]);
  const fixture = mockScheduler({ clock: () => now + 6e4 });
  assert.equal((await fixture.handle.retryEmails(settings)).accepted, 1);
  const requests = fixture.calls.filter(({url}) => url === "https://next-api.useplunk.com/v1/send");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.body, wire.body);
  assert.equal(requests[0].options.headers["Idempotency-Key"], wire.key);
  assert.equal(fixture.calls.some(({path}) => path === "/v3/scheduling/bookings"), false);
});

test("a lost email acknowledgement is resolved through the original idempotency key", async t => {
  t.mock.method(console, "error", () => {});
  const settings = env();
  let clock = now, delivered = 0;
  const claimed = new Set;
  const fixture = mockScheduler({
    clock: () => clock,
    emailResponse(payload, options) {
      const key = options.headers["Idempotency-Key"];
      if (claimed.has(key)) return okay({
        error: {
          code: "IDEMPOTENCY_KEY_REUSED",
          details: {
            originalStatusCode: 200
          }
        }
      }, 409);
      claimed.add(key);
      if (payload.to === details.email) {
        delivered++;
        throw new TypeError("Acknowledgement lost");
      }
      return queued();
    }
  });
  assert.equal((await fixture.handle(request("book", bookingDetails), settings)).status, 201);
  clock += 6e4;
  assert.equal((await fixture.handle.retryEmails(settings)).accepted, 1);
  assert.equal(delivered, 1);
  assert.equal(settings.ANALYTICS_DB.sqlite.prepare("SELECT COUNT(*) AS total FROM email_outbox WHERE status = 'pending'").get().total, 0);
});

test("an ambiguous provider duplicate stays pending and expires before its key can be reused", async t => {
  t.mock.method(console, "error", () => {});
  for (const originalStatusCode of [ null, 500 ]) {
    const settings = env();
    let clock = now;
    const fixture = mockScheduler({
      clock: () => clock,
      emailResponse(payload) {
        return payload.to === details.email ? okay({
          error: {
            code: "IDEMPOTENCY_KEY_REUSED",
            details: {
              originalStatusCode: originalStatusCode
            }
          }
        }, 409) : queued();
      }
    });
    assert.equal((await fixture.handle(request("book", bookingDetails), settings)).status, 201);
    clock += 6e4;
    assert.equal((await fixture.handle.retryEmails(settings)).pending, 1);
    const pending = settings.ANALYTICS_DB.sqlite.prepare("SELECT * FROM email_outbox WHERE status = 'pending'").get();
    assert.ok(pending.expires_at < now + 24 * 60 * 60 * 1e3);
    const attempts = fixture.sends.length;
    clock = now + 24 * 60 * 60 * 1e3;
    assert.equal((await fixture.handle.retryEmails(settings)).expired, 1);
    assert.equal(fixture.sends.length, attempts);
    assert.equal(settings.ANALYTICS_DB.sqlite.prepare("SELECT payload FROM email_outbox WHERE status = 'expired'").get().payload, null);
  }
});

test("cancelled and rescheduled calls discard old pending confirmations", async t => {
  t.mock.method(console, "error", () => {});
  for (const change of [ "cancelled", "moved" ]) {
    const settings = env();
    let clock = now;
    const fixture = mockScheduler({
      clock: () => clock,
      confirmationFails: true
    });
    assert.equal((await fixture.handle(request("book", bookingDetails), settings)).status, 201);
    if (change === "cancelled") fixture.eventRecord.status = "cancelled"; else fixture.eventRecord.when.start_time += 3600;
    clock += 6e4;
    assert.equal((await fixture.handle.retryEmails(settings)).discarded, 1);
    assert.equal(fixture.sends.length, 2);
    assert.equal(settings.ANALYTICS_DB.sqlite.prepare("SELECT payload FROM email_outbox WHERE status = 'discarded'").get().payload, null);
  }
});

test("a confirmed call survives an outbox storage failure before or after commit", async t => {
  t.mock.method(console, "error", () => {});
  for (const committed of [ false, true ]) {
    const settings = env();
    const database = settings.ANALYTICS_DB;
    const outboxStatements = new WeakSet;
    let broken = true, clock = now;
    settings.ANALYTICS_DB = {
      ...database,
      prepare(sql) {
        const statement = database.prepare(sql);
        if (!sql.startsWith("INSERT INTO email_outbox")) return statement;
        return {
          bind(...values) {
            const bound = statement.bind(...values);
            outboxStatements.add(bound);
            return bound;
          }
        };
      },
      async batch(statements) {
        if (!broken || !statements.some(statement => outboxStatements.has(statement))) return database.batch(statements);
        if (committed) await database.batch(statements);
        throw new Error("Outbox write failed");
      }
    };
    const claimed = new Set;
    let deliveries = 0;
    const fixture = mockScheduler({
      clock: () => clock,
      emailResponse(_payload, options) {
        const key = options.headers["Idempotency-Key"];
        if (claimed.has(key)) return okay({
          error: {
            code: "IDEMPOTENCY_KEY_REUSED",
            details: {
              originalStatusCode: 200
            }
          }
        }, 409);
        claimed.add(key);
        deliveries++;
        return queued();
      }
    });
    assert.equal((await fixture.handle(request("book", bookingDetails), settings)).status, 201);
    assert.equal(deliveries, 2);
    broken = false;
    settings.MAIL_FROM_NAME = "Changed sender";
    clock += 6e4;
    await fixture.handle.retryEmails(settings);
    assert.equal(deliveries, 2);
    assert.equal(fixture.calls.filter(({path: path}) => path === "/v3/scheduling/bookings").length, 1);
  }
});

test("duplicate reminder webhooks share one durable retry record", async t => {
  t.mock.method(console, "error", () => {});
  const settings = env();
  let clock = now, failing = true;
  const fixture = mockScheduler({
    clock: () => clock,
    emailResponse() {
      return failing ? okay({}, 503) : queued();
    }
  });
  const notification = JSON.stringify({
    type: "booking.reminder",
    data: {
      grant_id: "icloud-grant",
      object: {
        configuration_id: "coaching-config",
        booking_id: "booking-123",
        booking_info: {
          event_id: "event-123",
          organizer_calendar_id: "icloud-calendar",
          start_time: startSeconds,
          organizer_email: "organizer@example.com",
          guest_timezone: "Europe/Berlin",
          participants: [ {
            email: "organizer@example.com"
          }, {
            email: details.email,
            name: details.name
          } ]
        }
      }
    }
  });
  const key = await crypto.subtle.importKey("raw", (new TextEncoder).encode(settings.NYLAS_WEBHOOK_SECRET), {
    name: "HMAC",
    hash: "SHA-256"
  }, false, [ "sign" ]);
  const signature = Buffer.from(await crypto.subtle.sign("HMAC", key, (new TextEncoder).encode(notification))).toString("hex");
  const webhook = () => new Request("https://coaching.example/api/nylas/reminders", {
    method: "POST",
    headers: {
      "x-nylas-signature": signature
    },
    body: notification
  });
  assert.equal((await fixture.handle(webhook(), settings)).status, 200);
  assert.equal((await fixture.handle(webhook(), settings)).status, 200);
  assert.equal(fixture.sends.length, 1);
  clock += 6e4;
  failing = false;
  assert.equal((await fixture.handle.retryEmails(settings)).accepted, 1);
  assert.equal((await fixture.handle(webhook(), settings)).status, 200);
  assert.equal(fixture.sends.length, 2);
  assert.equal(settings.ANALYTICS_DB.sqlite.prepare("SELECT COUNT(*) AS total FROM email_outbox").get().total, 1);
});
