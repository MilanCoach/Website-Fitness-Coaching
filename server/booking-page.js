import {DEFAULT_CALL_CANCELLATION} from '../assets/coaching/call-cancellation.js';
export function bookingManagementPage(role = "guest", method = "GET") {
  const owner = role === "owner";
  const title = owner ? "Cancel a call" : "Reschedule your call";
  const document = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#F7F8FA">
  <title>${title} | Milan Grubor</title>
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/styles.css">
  <link rel="stylesheet" href="/assets/flow.css">
  <link rel="stylesheet" href="/assets/refinements.css">
  <link rel="stylesheet" href="/assets/booking-management.css">
  <script src="/site.config.js" defer></script>
  <script src="/assets/vendor/libphonenumber-max.js" defer></script>
  <script src="/assets/validation.js" defer></script>
  <script src="/assets/api-client.js" defer></script>
  <script src="/assets/calendar.js" defer></script>
  <script src="/assets/calendar-export.js" defer></script>
  <script src="/assets/booking-summary.js" defer></script><script src="/assets/booking-management.js" defer></script>


  <script src="/assets/turnstile.js" defer></script>

<link rel="stylesheet" href="/assets/public/design.css"><link rel="stylesheet" href="/assets/public/implementation.css"><link rel="stylesheet" href="/assets/public/management.css"><script src="/assets/public/appearance.js"></script><script src="/assets/public/shell.js" defer></script><script src="/assets/public/management.js" defer></script><script type="module" src="/assets/public/i18n.js"></script></head>
<body class="mg-public-page mg-flow booking-management-page" data-booking-role="${role}">
  <main class="booking-management-card" id="booking-management-card" aria-busy="true">
    <section id="booking-status" class="booking-status" role="status" aria-live="polite">
      <h1 id="booking-status-heading">${owner ? "Cancel a call" : "Opening your booking…"}</h1>
      <p id="booking-status-note">${owner ? "Enter your cancellation password to continue." : "One moment, please."}</p>
    </section>
    <form id="booking-unlock" class="booking-unlock" ${owner ? "" : "hidden"}>
      <label for="booking-password">Cancellation password</label>
      <input id="booking-password" name="password" type="password" autocomplete="current-password" required maxlength="256">
      <p id="unlock-feedback" class="booking-feedback" role="alert" hidden></p>
      <button class="button button-primary" type="submit">Continue</button>
    </form>
    <section id="booking-editor" hidden aria-labelledby="booking-heading">
      <h1 id="booking-heading">${title}</h1>
      <p id="booking-person" class="booking-person" ${owner ? "" : "hidden"}></p>
      <p id="booking-current" class="booking-current"></p>
      <div id="reschedule-editor" ${owner ? "hidden" : ""}>
        <div id="reschedule-calendar" class="booking-calendar"></div>
      </div>
      <form id="cancel-editor" ${owner ? "" : "hidden"}>
        <div class="contact-field">
          <label for="cancellation-reason">Message to the guest</label>
          <textarea id="cancellation-reason" name="reason" maxlength="2000" rows="5" aria-describedby="cancellation-default-note"></textarea>
          <p id="cancellation-default-note" class="booking-hint">Leave blank to send: ${DEFAULT_CALL_CANCELLATION}</p>
        </div>
        <label class="booking-switch-row" for="invite-reschedule">
          <span><strong>Invite them to reschedule</strong><small>Include a link to choose another time.</small></span>
          <span class="booking-switch-control"><span id="invite-value">Yes</span><input id="invite-reschedule" name="invite" type="checkbox" role="switch" checked><span class="booking-switch-track" aria-hidden="true"></span></span>
        </label>
      </form>
      <p id="booking-feedback" class="booking-feedback" role="alert" hidden></p>
      <div class="booking-management-actions"><button id="booking-change-submit" class="button button-primary" type="button" ${owner ? "" : "disabled"}>${owner ? "Cancel call and send email" : "Book"}</button></div>
    </section>
    <section id="booking-complete" class="booking-complete" hidden role="status" aria-live="polite">
      <div class="confirmation-icon" aria-hidden="true"><svg viewBox="0 0 120 120" fill="none"><circle cx="60" cy="60" r="48" stroke="currentColor" stroke-width="2"/><path class="confirmation-tick" d="m36 60 17 17 34-36" pathLength="1" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <h1 id="booking-complete-heading" tabindex="-1">Check your email!</h1>
      <p id="booking-complete-time"></p>
      <p id="booking-complete-note"></p>
      <a id="booking-calendar-download" class="button button-primary" download="coaching-call.ics" hidden>Add to calendar</a>
    </section>
    <noscript><p>Please enable JavaScript, then reopen the link in your email.</p></noscript>
  </main>
</body>
</html>`;
  return new Response(method === "HEAD" ? null : document, {headers:{
    "Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store", "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff", "X-Robots-Tag":"noindex, nofollow",
    "Content-Security-Policy":"default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self'; font-src 'self'; connect-src 'self' https://challenges.cloudflare.com; img-src 'self';"
  }});
}
