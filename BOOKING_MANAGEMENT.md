# Rescheduling and cancellation setup

This UI follow-up is based on commit `110f7fa9a980b768cf0bad7ba5940fc3e489aa19`, which already contains booking management. Apply `booking-ui-fixes.patch` on top of that version; do not reapply the initial booking-management patch. Configure the private Zoom credentials below before testing meeting changes.

## Set your private cancellation password

From your repository folder, run:

```sh
npx wrangler secret put BOOKING_ADMIN_PASSWORD
```

Enter a password of your choice when Wrangler prompts. Use 16–256 characters. The password belongs in this Cloudflare **secret**, never in Git, `site.config.js`, `wrangler.jsonc`, a template or this chat. The owner-only link in each new booking or rescheduling notification opens `/call/cancel`; that page requires the password before it reveals or changes the booking. Changing this secret changes the password without changing the links.

You can also add it through Cloudflare → Workers & Pages → your Worker (`milan-grubor-test`) → Settings → Variables and Secrets, with type **Secret**. Set it in the runtime/environment you actually deploy.

## Enable verified Zoom room deletion

The existing Nylas connection still creates bookings and Zoom rooms. Nylas documents its Zoom deletion as best-effort, so this patch also checks and deletes the old room directly through Zoom before it reports a completed change.

In the same Zoom account that hosts your Nylas-created meetings:

1. Open [Zoom App Marketplace](https://marketplace.zoom.us/) and select **Developers** to open **Created Apps**.
2. Select the **+** button beside Developer, then **Build an app**. Choose **Server-to-Server OAuth app** and create it. A name such as **Website meeting cleanup** is sufficient.
3. Fill in the required app information. Event subscriptions can remain off.
4. Under **Scopes**, add the two granular scopes below.
5. Open **Activation** and activate the app.

Required scopes:

- `meeting:read:meeting:admin`
- `meeting:delete:meeting:admin`

Then enter its credentials privately with these prompts:

```sh
npx wrangler secret put ZOOM_ACCOUNT_ID
npx wrangler secret put ZOOM_CLIENT_ID
npx wrangler secret put ZOOM_CLIENT_SECRET
```

Use **App credentials** in that new Zoom app to map the values:

| Zoom field | Cloudflare secret |
| --- | --- |
| Account ID | `ZOOM_ACCOUNT_ID` |
| Client ID | `ZOOM_CLIENT_ID` |
| Client Secret | `ZOOM_CLIENT_SECRET` |

Add the values to the Worker that serves your website (or use the prompts above). Keep the existing Nylas/Zoom integration. Reopen the link from the latest booking email after saving the secrets and redeploying if your Cloudflare workflow requires it.

The values come from the new Server-to-Server app, not the existing OAuth app used by Nylas. No Zoom credential is committed or included in the browser or email. Keep the Nylas Zoom connection's existing create, update and delete permissions. The code refuses to delete personal or recurring rooms; bookings must use unique scheduled Zoom meetings, with `use_pmi` disabled.

Until these Zoom secrets and scopes are set, existing booking creation still works, while meeting changes fail before changing the original appointment. This prevents a false success that leaves an old room usable.

References: [Zoom Server-to-Server OAuth](https://developers.zoom.us/docs/internal-apps/s2s-oauth/), [Zoom Meetings API](https://developers.zoom.us/docs/api/meetings/), [Nylas Zoom behavior](https://developer.nylas.com/docs/provider-guides/zoom-meetings/).

## Apply and deploy

```sh
git apply --check ~/Downloads/booking-ui-fixes.patch
git apply ~/Downloads/booking-ui-fixes.patch
npm test
npm run build
```

Commit and push the changes, then deploy your Worker through your normal Git/Cloudflare process. For a direct deployment from this repository, `npm run deploy` builds and deploys it. The existing `ANALYTICS_DB`, rate-limit bindings and five-minute scheduled trigger are reused. The new tables are created automatically; `migrations/0005_booking_management.sql` records the same schema for migration management.

## What guests see

- New booking confirmations contain a private link to `/call/reschedule`. It displays the same calendar and time buttons as the application page, plus **Book**. It does not ask them to re-enter contact details.
- Successful changes create a replacement appointment and unique Zoom room before deleting the old room and cancelling the old Nylas booking/calendar event. The green confirmation tick appears only after cleanup is verified. Guest and owner then receive the new time and Zoom link.
- Each successful guest change uses one of three reschedules for the normalized email address. Failed or repeated requests do not use another allowance. The count survives new bookings with the same email address.
- The third successful reschedule's latest email link displays: “You've rescheduled 3 times already, please E-Mail or message me at +49 152 04380224 on WhatsApp for further rescheduling.”
- Each completed change rotates the management links. Use the link in the latest email; older emails cannot change the current appointment.
- Active links expire at the end of the call. A new invitation after an owner cancellation expires after 30 days.

## What you see

The **Cancel this call** link in your booking or rescheduling email opens your password-protected page. It shows the guest and appointment, an editable cancellation message, and an **Invite them to reschedule** switch set to **Yes**.

The initial message, also used if the field is empty, is:

> I apologize, but I must cancel due to availability. Can you please reschedule?

Turning the switch off changes an untouched default to:

> I apologize, but I must cancel our call. Thank you for your understanding.

Custom text stays as you typed it. **Yes** sends a new calendar link and resets that email's count to zero. Choosing their replacement after your cancellation does not consume a guest reschedule. **No** omits the link and disables the old guest link. It does not permanently ban the person from submitting a new application.

The final button says **Cancel call and send email**. Both the calendar event and Zoom room are removed. A separate receipt records your reason and invitation choice in your inbox. The password is kept only in the open page's memory and cleared on completion; it is never saved in browser storage or sent to Plunk.

## Plunk templates

These four transactional templates have already been created in your Plunk account and their IDs are in `server/email-templates.js`:

| Template | Recipient |
| --- | --- |
| Booking - rescheduled confirmation | Guest |
| Booking - rescheduled owner notification | You |
| Booking - cancellation confirmation | Guest |
| Booking - cancellation owner receipt | You |

The original booking confirmation and owner notification were also updated to include their respective management links. Edit the wording/design in Plunk while keeping the dynamic fields and conditional blocks. The API supplies template variables per send without persisting them as contact fields. Plunk may warn that a contact field does not exist when previewing those operational variables; real sends supply their values.

Keep `hasRescheduleUrl`/`rescheduleUrl` on guest booking emails, `hasCancelUrl`/`cancelUrl` only on owner emails, and the `inviteToReschedule` condition around the cancellation invitation. Already-sent emails are unchanged; these features apply to bookings made after deploying the patch.

## Zoom setup error codes

The API distinguishes setup failures without returning credential values. The owner page explains these errors when a cancellation is attempted; guests keep a general contact message.

| Code | Meaning |
| --- | --- |
| `zoom_credentials_missing` | At least one of the three Zoom Cloudflare secrets is missing or blank. |
| `zoom_auth_failed` | Zoom rejected the account/client credentials; check the app type, credentials and activation. |
| `zoom_permissions_missing` | The access token lacks the required meeting read/delete scopes. |
| `zoom_provider_unavailable` | Zoom could not be reached or returned a temporary/malformed response. |

The reschedule counter is enforced on the server but is no longer displayed next to the calendar.

## Retry and recovery behavior

Changes are stored before provider mutations. If removing a room or cancelling a calendar event temporarily fails, the page shows processing and the existing five-minute cron resumes the saved change. A replacement is reused instead of created again. Outdated queued notifications are discarded, and completed changes notify through the existing durable email queue.

If a new meeting creation times out with an unknown outcome, the code deliberately does not repeat that creation or delete the original call. The page asks the guest to contact you; further bookings for that email are held until you verify the calendars. This rare state requires an operator check because Nylas has not returned the new booking ID.

For that specific **uncertain creation** case:

1. In Nylas/calendar and Zoom, check whether a replacement was created. Remove any replacement event/room, and verify that the original appointment and room are still intact before releasing the hold. Do not retry the creation blindly.
2. In your private Cloudflare D1 console, identify the operation with `SELECT id, managed_id, desired_start, created_at FROM booking_change_operations WHERE status = 'uncertain';`.
3. Only after the check above, replace `OPERATION_ID` below with the identified operation ID and run:

```sql
UPDATE booking_change_operations
SET status = 'failed', error_code = 'service_unavailable'
WHERE id = 'OPERATION_ID' AND status = 'uncertain';

UPDATE managed_bookings
SET operation_id = NULL
WHERE operation_id = 'OPERATION_ID'
AND EXISTS (
  SELECT 1 FROM booking_change_operations
  WHERE id = 'OPERATION_ID' AND status = 'failed'
);
```

Do not use this reset for a cleanup already in progress: those operations must finish their stored cleanup. Fix missing Zoom permissions/secrets and let the scheduled retry run.

The phone number was already correct in the legal notice. The main footer now also displays it immediately after Privacy policy as a blue telephone link without an underline, with the same typography and spacing; the application footer is unchanged. The privacy notice describes the new booking-management storage and retention.

## Live check after deployment

Book a call with your own inbox. Open the guest link, change its time, and confirm the old calendar appointment and Zoom room are gone. Use the latest owner email's cancellation link, enter your chosen password and cancel with **Yes**; confirm that the email opens the calendar again. Finally, test **No** on another self-booking and confirm the cancellation email has no rescheduling link and the old link is closed. No live customer email or appointment was used during development; automated checks use mock providers.
