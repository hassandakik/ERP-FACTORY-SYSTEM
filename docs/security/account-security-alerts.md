# Account security alerts

Status: **enforced** (release 3.38.0). Code: `server/services/security/accountSecurityAlerts.ts`.

## What raises an alert

| Event | Audit action | Notification title |
|---|---|---|
| Ten wrong passwords lock an account | `SECURITY:authentication:ACCOUNT_LOCKED:denied` | Account locked |
| Ten wrong authenticator or recovery codes after a correct password lock the second step | `SECURITY:authentication:TWO_FACTOR_LOCKED:denied` | Wrong sign-in codes |
| A recovery code is used to sign in | `SECURITY:authentication:RECOVERY_CODE_USED:allowed` | Recovery code used |
| An authenticator app is set up | `SECURITY:authentication:AUTHENTICATOR_ENROLLED:allowed` | Authenticator app set up |
| A user turns their authenticator app off in My Settings | `SECURITY:authentication:AUTHENTICATOR_REMOVED:allowed` | Authenticator app removed |
| A user makes new recovery codes | `SECURITY:authentication:RECOVERY_CODES_REPLACED:allowed` | Recovery codes replaced |
| An admin resets someone else's two-step sign-in | `SECURITY:privileged-operation:AUTHENTICATOR_RESET_BY_ADMIN:allowed` | Two-step sign-in reset by an admin |
| A passkey is added or removed | `SECURITY:authentication:PASSKEY_ADDED:allowed` / `PASSKEY_REMOVED` | Passkey added / Passkey removed |
| A user changes their own password | `SECURITY:session:PASSWORD_CHANGED:allowed` | Password changed |
| An admin resets someone else's password | `SECURITY:privileged-operation:PASSWORD_RESET_BY_ADMIN:allowed` | Password reset by an admin |
| The emergency master password is used (never in production) | `SECURITY:privileged-operation:MASTER_PASSWORD_SIGN_IN:allowed` | Emergency password used |

## Who is told

- The **account's own user**, always, in every company they belong to. They cannot be removed as a recipient; muting all push notifications only silences the push, not the inbox entry.
- Anyone an Admin chooses for **Account Security Alert** (group *Security*) in Notification Settings, per company. Recipients must be active and assigned to that company at delivery time.

Each event also writes one append-only security audit record per company the account belongs to (an account with no company gets one record without a company). These records feed the existing security anomaly report (`GET /api/admin/security-anomalies`), so a lock or a burst of them shows up there with the other denied events.

## Guarantees and limits

- Alerts run just after the request that raised them. They never block, slow or fail a sign-in, and a failed alert is only logged. Sign-in for an unknown username raises nothing and does no extra work, so timing does not reveal which usernames exist.
- An alert names the account, never a password, code or secret. The audit record keeps the address and browser of the request.
- Alerts are in-app and Web Push only. There is no email or SMS channel yet; an attacker who already controls the only signed-in device of an account can read and dismiss its alert, so the chosen admin recipients are the independent check.
- Wrong passwords below the lock threshold do not alert; the anomaly report counts them.

## HMD connector

Reviewed non-tool exclusion: this adds no route, permission or API contract. It adds one notification event type (`SECURITY_ACCOUNT_ALERT`) to the existing notification rules and inbox, and audit records with the existing `SECURITY:` format. No connector operation is added or enabled.
