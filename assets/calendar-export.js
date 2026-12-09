(() => {
  "use strict";
  const encoder = new TextEncoder;
  function text(value) {
    return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[,;]/g, "\\$&");
  }
  function fold(line) {
    let output = "", length = 0;
    for (const character of line) {
      const bytes = encoder.encode(character).length;
      if (length + bytes > 75) {
        output += "\r\n ";
        length = 1;
      }
      output += character;
      length += bytes;
    }
    return output;
  }
  function stamp(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new TypeError("Invalid calendar date");
    return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  }
  function createFile({bookingUid: bookingUid, start: start, coachName: coachName = "Milan Grubor", durationMinutes: durationMinutes = 25, createdAt: createdAt = Date.now(), contactMethod='video'}) {
    if (typeof bookingUid !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(bookingUid)) throw new TypeError("Invalid booking reference");
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) throw new TypeError("Invalid call duration");
    const begins = new Date(start).getTime();
    if (!Number.isFinite(begins)) throw new TypeError("Invalid calendar date");
    const description=contactMethod==='whatsapp_audio'?coachName+' will call you on WhatsApp at the confirmed time. Use your confirmation email to reschedule.':"Your coaching call is confirmed. Use your confirmation email for the Zoom link. Reply to that email to change or cancel the call.";
    const lines = [ "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Coaching Website//Bookings//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT", "UID:" + bookingUid + "@coaching-website", "DTSTAMP:" + stamp(createdAt), "DTSTART:" + stamp(begins), "DTEND:" + stamp(begins + durationMinutes * 6e4), "SUMMARY:" + text("Coaching call with " + coachName), "DESCRIPTION:" + text(description), "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR" ];
    return lines.map(fold).join("\r\n") + "\r\n";
  }
  globalThis.CoachCalendarExport = Object.freeze({
    createFile: createFile
  });
})();
