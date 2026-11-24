# Web Push notifications (Phase 2)

This feature extends the existing tenant-scoped notification inbox. Push is disabled
unless the three server-only VAPID environment variables are configured.

## One-time Render environment configuration

Generate your own key pair offline:

```sh
node scripts/generate-web-push-vapid-keys.mjs
```

Set `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, and
`WEB_PUSH_VAPID_SUBJECT` (a real `mailto:` or `https://` contact) as
**server-side environment variables** on the Render web service. Keep the
private key out of Git and out of any `VITE_*` client variable. Use the same
VAPID key pair across deploys or existing subscriptions will require renewal.
Do not print these variables in application logs.

## How to use

1. Apply reviewed migrations `0016` (Phase 1) and `0017` (Phase 2) through
   the normal database migration runner, never runtime DDL.
2. Sign into the HTTPS ERP app, open the bell menu, and choose **Enable** under
   Phone and desktop push. A browser permission prompt appears only after a click.
3. On iOS 16.4+, add the PWA to the Home Screen, then enable it from that app.
4. Disable on the same device from the bell menu. Users may also revoke all
   devices via `POST /api/notifications/push/disable-all`.

Subscriptions are bound to users, *not* active-company tabs. Every delivery
re-checks both active-user status and access to the notification's company.
The locked-screen payload intentionally contains only a short title; full
details require normal authenticated, company-scoped API access.

The service worker does not auto-refresh an active page on a push message. Taps
focus an existing ERP window or open the PWA, then open its notification center.
A message from another company prompts the user to switch companies rather
than switching automatically.

## Delivery behavior and limitations

Every new committed notification from configured event rules enqueues a delivery
for each active subscription. Support-ticket inbox messages use a separate delivery
path and are not included in this Web Push event catalogue. A database-backed retry
worker checks pending jobs once per minute, retries transient failures with
exponential backoff for at most five delivery attempts, and retires
expired endpoints (HTTP 404/410). Network losses between a successful send
and its database acknowledgement may rarely result in a repeat push; the
notification tag groups these on-device. The authoritative inbox remains
the source of truth.

On sign-in and account changes, the browser confirms that its current subscription
belongs to the authenticated account. The server returns an endpoint fingerprint,
never the endpoint or encryption keys. Previous-account and remotely revoked
subscriptions are removed locally. Enabling a replacement still requires the user's
explicit Enable action and browser permission. View Only and Create Only users can
manage their own push devices, preferences and read state without gaining permission
to change company notification rules or business records.

Browser permission and device-provider push availability must be tested on
actual supported iOS/Android/desktop installations. Phase 2 does not include
every future accounting/Factory event; those are Phases 3 and 4.

## Verification gates

- TypeScript typecheck, lint, build, migration catalog and repository audits
- `tests/notification-web-push-phase2.test.ts`
- Unauthorized, malformed, cross-user and revoked-subscription API tests
- Real HTTPS iOS Home Screen and Android subscription/delivery smoke checks

Never deploy or merge this branch until the relevant checks are green.
