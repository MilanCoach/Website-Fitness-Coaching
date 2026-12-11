# MG Coaching PWA

This release adds the existing client interface as MG Coaching. It does not
deploy itself. Apply it to the existing repository, then release to sandbox
before using the live configuration.

## Addresses

| Purpose | Live | Sandbox |
| --- | --- | --- |
| Website and installation guide | https://milangrubor.com/app | https://sandbox.milangrubor.com/app |
| Installed app and browser interface | https://app.milangrubor.com | https://sandbox.app.milangrubor.com |

Installation finishes on the app host. Main-site /client navigation redirects
there with its fragment inherited, so private setup fragments are not sent to
the server. Existing workers.dev client entry points remain available.
Administrator subdomains retain the domain preparation's navigation aliases.
The app host rejects administrator and Mac-sync routes.

## Install the code

Unzip the package. From your existing website repository, run:

```sh
node /path/to/MG-Coaching-PWA/install.mjs --check
node /path/to/MG-Coaching-PWA/install.mjs
npm ci
npm test
npm run build
```

The installer checks the patch before changing anything, backs up affected
files, and preserves unrelated local edits. A conflict stops installation.
It never changes Worker names, resource bindings, DNS, mail settings or secrets.

## Configure and deploy sandbox first

Use the exact configuration used for your domain deployment. The examples use
wrangler.test.jsonc; if you deployed wrangler.domains.sandbox.jsonc instead,
use that filename consistently. Keep reviewed PWA settings in the normal
configuration before subsequent routine deployments.

```sh
npm run setup:pwa -- --config wrangler.test.jsonc --plan
npm run setup:pwa -- --config wrangler.test.jsonc
npm run build
npx wrangler deploy --dry-run --config wrangler.test.jsonc
npx wrangler deploy --config wrangler.test.jsonc
```

The setup command requires the completed domain configuration. It verifies
existing signing-secret names, creates an environment-specific P-256 signing
key only during initial setup, uploads its private JWK as a Worker secret,
stores the matching public JWK in that configuration, and applies migration
0015 to the existing client database. It prepares DOMAIN_MIGRATION_STAGE=pwa,
CLIENT_PORTAL_ORIGIN=DOMAIN_APP_ORIGIN and assets.run_worker_first=true.
Existing database and bucket bindings, public origins and billing settings
are retained. Private setup checkpoints are ignored by Git. A signer is never
silently rotated: keep its matching public configuration and remote secret.

The domain preparation must already include each exact app hostname in its
Turnstile allowlist. Existing Cloudflare Access policies remain required on
the protected public-site administration paths. Do not put the client app
behind the coach's Access policy.

Existing test passkeys belong to the old hostname. From the protected admin
interface, verify the client's identity and issue a setup invitation on the
new app origin. Existing client data and old passkeys are retained; a new
invitation can be issued when there is no passkey on the new relying-party ID.

After sandbox acceptance, repeat setup/build/dry-run/deploy with your existing
live configuration. Keep the separate live and sandbox resources from the
domain handoff. Ordinary deployments now preserve their separate client origin.

## Behaviour

- The icon uses the exact existing monogram in white on black, with 180, 192,
  512-pixel and maskable variants. The current interface remains the baseline.
- The client inactivity limit is 60 minutes. Real activity refreshes it;
  background reads and synchronization do not. Application locking is separate
  from the server session. Reloading or terminating the app requires another
  authentication. Background concealment and resume-time checks are included.
- Online passkey login is the fallback. There is no application PIN/password.
  Lost-passkey recovery remains a coach-verified invitation, not email-only
  self-service. A revoked installation cannot restore itself.
- Offline storage is opt-in after an online passkey authentication, automatic
  installation registration and an actual airplane-mode unlock test. New
  installation notices use the existing durable client-email queue.
- Each installation receives a signed authorization lasting at most seven
  days. It is checked before local data is unlocked and renewed only after
  server authorization. Device, credential and account restrictions are
  checked on reconnection and before synchronization; commit-time SQL also
  gates writes on active client/device/passkey status.
- Offline unlocking requires WebAuthn PRF and signed assertions with mandatory
  user verification. The output wraps a random AES-GCM data key through HKDF.
  PRF results and local encryption keys are never sent to the server. A fresh
  random IV and installation-specific authenticated data protect each write.
- Personal plans, API snapshots, downloaded files, saved check-in drafts,
  attachments and the synchronization queue are stored as ciphertext. Only
  the minimal opaque credential/installation selectors, public signing key,
  salts, wrapped key, clocks and non-content status counters remain readable.
  Plaintext client APIs and uploaded files never enter the service-worker cache.
- Decrypted keys remain in memory while unlocked. Authentication failures do
  not delete encrypted data. Three failed offline verifications require online
  authentication; cancelled/aborted prompts do not consume that counter. Native biometric or PIN retries are controlled by the authenticator. WebAuthn does not consistently distinguish cancellation, timeout and unsuccessful native prompts, so those ambiguous NotAllowedError results do not count as completed failed app verifications.
- The persistent synchronization queue supports food-diary entries, personal
  nutrition plans, saved meal/recipe changes and coach-review requests.
  Idempotency receipts are committed atomically with their writes. Conflicts
  preserve the offline copy and require an explicit keep-local/use-server choice.
  Coach-issued master plans are never replaced by client synchronization.
- Current training/nutrition plans, earlier plan versions, food catalogue,
  current plan PDF/Excel files and the current available check-in context are
  downloaded. Other submitted document files become available offline after
  downloading them once. Previously downloaded diary days can be read offline;
  an undownloaded day is visibly labelled as a new local draft.
- The existing check-in form opens within the app. Its draft and attachments
  use the PRF-protected vault when offline storage is enabled, and memory only
  in online-only mode. Final check-in submission and uploads require a
  connection, the existing security check and valid server authorization.
  Passkey/device changes, preferences, external WhatsApp/Strong links and new
  server data also require connectivity. These actions are not falsely marked
  as completed offline.
- Removing local data warns about pending synchronization and check-in drafts.
  Signing out preserves encrypted pending work and discards the in-memory key.
  Requesting persistent browser storage reduces eviction risk where supported.

## Compatibility and acceptance

Compatibility recommendations and provider caveats are in
assets/pwa/compatibility.json. Update that file and redeploy to change the
guide without editing its HTML. Safari with Apple Passwords on current iOS
and Chrome with Google Password Manager on current Android are recommended.
Dashlane, NordPass, Bitwarden and unverified browsers such as DuckDuckGo have
explicit caveats; no provider is declared universally incapable based only
on its name. The actual test on that installation decides offline eligibility.

Use an actual owner-controlled phone and a fictional client in sandbox:

1. Install from the app host and complete passkey setup.
2. Enable offline access. Turn off both Wi-Fi and mobile data while the test
   screen is open, then complete the native passkey prompt.
3. Reconnect, refresh plans, then go offline again. Read training and nutrition
   plans, edit a diary entry, close the app completely and reopen it. Unlock
   again; the saved local changes must still be present.
4. Reconnect with valid server authorization. Check synchronization and the
   coach's view. Repeat a retry and check for duplicates.
5. Change the same personal item on another client session to check conflict
   resolution. Check check-in drafts and attached files across app closure.
6. Verify the 60-minute lock, cancellation handling, three failed verification
   limit, online fallback and expired offline authorization.
7. Revoke a test installation in admin. Reconnect it and verify it cannot
   continue; restore it only through the coach's explicit identity check.
8. Confirm a new-device email is received and Devices lists the registration,
   last online time and authorization expiry in client and admin settings.

Automated tests cover cryptographic signatures, UV/origin/challenge validation,
encrypted persistence, cancellation/attempt handling, signed authorization
expiry, device revocation/manual restore, duplicate prevention, conflicts,
offline application state and reconnection. The full Chromium end-to-end test
is tests/pwa-browser.mjs. Run it with a compatible local Chromium installation:

```sh
CHROMIUM_PATH=/path/to/chrome npm run test:pwa-browser
```

Real browser/provider acceptance is still required. The execution environment
had an incomplete Chromium installation and its official browser download
returned HTTP 403, so that end-to-end script could not run here. Automated
crypto/storage/DOM tests do not certify Apple Passwords or a client's provider.

Offline revocations are delayed until reconnection or authorization expiry.
Clock checks detect ordinary rollback and active-session clock jumps, but a
PWA cannot establish a tamper-proof offline clock. OS app-switcher snapshots
and browser storage eviction cannot be guaranteed away. Synchronization runs
when the app is open/unlocked or resumes; closed-app synchronization cannot
decrypt the queue because no decryption keys are persisted in usable form.
These are the accepted offline limitations, not promises of stronger protection.

## Rollback

Keep the previous deployed Worker version and pre-PWA configuration checkpoint.
Restore that reviewed configuration/deployment to return to the public-stage
aliases and previous client origin. Retain the database, bucket, new signing
secret and encrypted browser data. Migration 0015 is additive; do not drop its
tables or delete local data as a routine rollback. Previously enrolled app
passkeys remain tied to the app hostname.
