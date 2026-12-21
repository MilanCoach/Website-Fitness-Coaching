const document = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#F7F8FA">
  <title>Newsletter confirmation | Milan Grubor</title>
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/styles.css">
  <link rel="stylesheet" href="/assets/flow.css">
  <link rel="stylesheet" href="/assets/newsletter-confirmation.css">
  <script src="/assets/newsletter-confirmation.js" defer></script>
  <script src="/assets/theme.js"></script>
  <link rel="stylesheet" href="/assets/theme.css">
  <link rel="stylesheet" href="/assets/brand.css">
<script type="module" src="/assets/public/i18n.js"></script></head>
<body class="newsletter-confirmation-page">
  <main class="subscription-confirmation" id="subscription-confirmation" data-state="pending" role="status" aria-live="polite" aria-busy="true">
    <div class="confirmation-icon" id="subscription-check" aria-hidden="true" hidden>
      <svg viewBox="0 0 120 120" fill="none"><circle cx="60" cy="60" r="48" stroke="currentColor" stroke-width="2"/><path class="confirmation-tick" d="m36 60 17 17 34-36" pathLength="1" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
    <h1 class="subscription-heading" id="subscription-heading">Confirming your subscription…</h1>
    <p class="subscription-note" id="subscription-note" hidden>You may close this window.</p>
    <button class="button button-secondary subscription-retry" id="subscription-retry" type="button" hidden>Try again</button>
    <noscript><p>Please enable JavaScript, then reopen the confirmation link from your email.</p></noscript>
  </main>
</body>
</html>`;

export function newsletterConfirmationPage(method = "GET") {
  return new Response(method === "HEAD" ? null : document, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self';"
    }
  });
}
