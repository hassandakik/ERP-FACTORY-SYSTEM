# Personal Web Push controls (Phase 5)

Phase 5 provides per-user, per-company Web Push mute controls; all are off by default.

| Control | Effect |
|---|---|
| Mute all phone and desktop push | Suppress push for every event in the active company |
| Mute ERP push | Suppress push for `ERP_` events |
| Mute Factory push | Suppress push for `FACTORY_` events |

Other loading, invoice and intercompany events are unaffected by category switches.
These switches never prevent an authorized in-app notification, do not alter unread state,
and do not override company admin recipient rules. Existing users retain current push
behavior until they choose to mute.

## Operation

1. Apply reviewed migration `0018_notification_push_preferences.sql` using the standard runner.
2. Configure server-side VAPID and enable Web Push on a browser as in [Phase 2](web-push-phase2.md).
3. Open the bell, expand **Push preferences for this company**, and choose settings.
4. Switch active company to configure another company's notifications. Settings apply to
   all of this user's devices for one company only.
5. Unmute to allow future pushes. Muted jobs are not resent, but remain in the inbox.

The authenticated `GET/PUT /api/notifications/push/preferences` routes read user and
company IDs from the session, confirm active company membership, and never accept
caller-supplied IDs. PUT accepts exactly three required booleans; an atomic upsert
maintains one row per user/company.

The Web Push retry worker re-checks device revocation and account activity after claiming each
job, then verifies company membership and current preferences before the provider request.
Already-queued muted or revoked attempts are cancelled.
A provider request already in flight when a preference changes cannot be recalled.

## Verification and rollout

`tests/notification-phase5-preferences.test.ts` covers default behavior,
event classification, company-scoped API and send-time enforcement contracts.
Before release, run TypeScript, formatting, frontend/backend tests, route-access
and migration-manifest checks, Security and E2E on the final commit; test real
HTTPS desktop/Android/iOS Home Screen push with configured server-only VAPID keys.
Real-device certification requires configured server-only VAPID keys and a supported
browser installation. Code verification does not establish delivery to a physical device.
