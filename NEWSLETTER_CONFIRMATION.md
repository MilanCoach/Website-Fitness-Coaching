# Newsletter confirmation page

The website serves a standalone page at `/newsletter/confirm`. It reuses the coaching confirmation tick and displays **You're subscribed.** followed by **You may close this window.** The second line is smaller, italic and at 75% opacity. There is no site header, footer, navigation or success-page button.

## Email button

The **Newsletter - confirm subscription** template in Plunk has been updated. Keep the confirmation button's URL set to:

```liquid
{{confirmationUrl | default: subscribeUrl}}
```

The Worker supplies `confirmationUrl` as non-persistent template data. The fallback keeps older code and ordinary Plunk previews usable during deployment. Existing emails already sent with Plunk's built-in link continue using that link.

## Runtime

The update uses the existing `PLUNK_API_KEY` secret and `ANALYTICS_DB` D1 binding. There is no additional secret to create or enter. The runtime creates its confirmation table automatically; `migrations/0004_newsletter_confirmations.sql` also records the schema for normal migration management.

Signups generate a random 256-bit confirmation token. D1 stores its hash, the requested email, processing timestamps and the provider contact ID after confirmation. Links expire after 24 hours. The token travels in the link's fragment, so it is absent from the page's HTTP request and ordinary referrer headers; the page removes it from the address bar and sends it in a same-origin POST body.

Page GET requests never subscribe anyone. A valid confirmation makes a server-side Plunk contact update and the page shows success only after the API accepts it. Reopening a used link only reads the current contact state and cannot reverse a later unsubscribe. Expired records are removed on signups and by the existing scheduled handler.

The page loads only local assets and includes no site analytics or third-party scripts. Errors and expired links show an appropriate message rather than a success tick. The normal booking, enquiry and retry flows continue using their existing templates and transport.

## Applying the patch

This update is based on repository commit `7c6fb727be2074f0a9998acab0d1af23dc85a48c`, after the earlier Plunk template patch. From an updated local checkout:

```sh
git apply --check ~/Downloads/newsletter-confirmation.patch
git apply ~/Downloads/newsletter-confirmation.patch
npm test
npm run build
```

If the check reports conflicts, stop before applying and compare against your newer source. After the tests pass, commit, push and let the normal Cloudflare deployment finish. Submit a fresh newsletter signup using your own inbox and verify the email button opens your website's confirmation page.
