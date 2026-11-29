import test from "node:test";

import assert from "node:assert/strict";

import "../assets/calendar-export.js";

const base = {
  bookingUid: "confirmed-booking",
  start: "2026-11-27T12:00:00+01:00",
  createdAt: "2026-11-25T15:00:00Z"
};

const unfold = value => value.replace(/\r\n /g, "");

test("calendar download describes the confirmed 25-minute appointment in UTC", () => {
  const result = unfold(CoachCalendarExport.createFile(base));
  assert.match(result, /DTSTART:20261127T110000Z\r\n/);
  assert.match(result, /DTEND:20261127T112500Z\r\n/);
  assert.match(result, /UID:confirmed-booking@coaching-website\r\n/);
  assert.match(result, /METHOD:PUBLISH\r\n/);
  assert.match(result, /SUMMARY:Coaching call with Milan Grubor\r\n/);
  assert.match(result, /confirmation email for the Zoom link/);
  assert.ok(result.endsWith("END:VCALENDAR\r\n"));
  assert.doesNotMatch(result, /(?<!\r)\n/);
});

test("summer and winter time offsets resolve to the intended instants", () => {
  const winter = unfold(CoachCalendarExport.createFile({
    ...base,
    start: "2026-12-01T12:00:00+01:00"
  }));
  const summer = unfold(CoachCalendarExport.createFile({
    ...base,
    start: "2027-06-01T12:00:00+02:00"
  }));
  assert.match(winter, /DTSTART:20261201T110000Z/);
  assert.match(summer, /DTSTART:20270601T100000Z/);
});

test("folded calendar lines preserve Unicode and stay within the 75-byte limit", () => {
  const coachName = "Željko 💪 ".repeat(25);
  const result = CoachCalendarExport.createFile({
    ...base,
    coachName: coachName
  });
  for (const line of result.split("\r\n")) assert.ok(Buffer.byteLength(line, "utf8") <= 75);
  assert.ok(unfold(result).includes("SUMMARY:Coaching call with " + coachName));
});

test("calendar text cannot introduce extra events or properties", () => {
  const result = unfold(CoachCalendarExport.createFile({
    ...base,
    coachName: "Coach,\r\nEND:VEVENT\r\nBEGIN:VEVENT;\\name"
  }));
  assert.equal(result.split("\r\n").filter(line => line === "BEGIN:VEVENT").length, 1);
  assert.equal(result.split("\r\n").filter(line => line === "END:VEVENT").length, 1);
  assert.ok(result.includes("Coach\\,\\nEND:VEVENT\\nBEGIN:VEVENT\\;\\\\name"));
  assert.doesNotMatch(result, /ATTENDEE:|ORGANIZER:/);
});

test("invalid booking references, dates and durations cannot produce misleading files", () => {
  for (const change of [ {
    bookingUid: ""
  }, {
    bookingUid: "id\r\nSTATUS:CANCELLED"
  }, {
    start: "invalid"
  }, {
    durationMinutes: 0
  }, {
    durationMinutes: 1.5
  }, {
    createdAt: "invalid"
  } ]) {
    assert.throws(() => CoachCalendarExport.createFile({
      ...base,
      ...change
    }), TypeError);
  }
});
