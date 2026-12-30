# Two-step verification (authenticator app)

**Owner-approved policy (2026-12-23): authenticator two-step sign-in is disabled by default for all ERP users, including previously enrolled accounts.** Correct password authentication is still required. Passkeys and other security controls remain in place. Keep this decision when implementing future security-hardening phases (including Claude's work). Do not make two-factor compulsory again without explicit owner approval.

This is a deployment-level switch, not a client-side bypass. `TWO_FACTOR_ENABLED=1` (or `true`) explicitly restores authenticator enforcement. Existing encrypted enrollments and recovery codes are retained, not erased. Disabling MFA reduces protection against compromised passwords.

## Who is asked when two-factor is explicitly enabled

| Who | Asked for a code? |
|---|---|
| Anyone in a role explicitly listed in `TWO_FACTOR_REQUIRED_ROLES` | Yes, every password sign-in |
| Anyone who has set up an authenticator app, whatever their role | Yes |
| Everyone else | No |
| Passkey sign-in where the device checked fingerprint, face or PIN | No: that already proves two things |
| Passkey sign-in without that check, for an account that must use two steps | Refused: use password and code |

`TWO_FACTOR_REQUIRED_ROLES` changes the role list (comma-separated), or `none`
turns the role requirement off. In every environment the default is `none`.
Source: `server/services/security/twoFactorPolicy.ts`.

## What the person sees

1. **First sign-in after this is turned on:** after the password, a dialog
   shows a QR code, the key as text, and an "Open in authenticator app" link.
   They add it to their app and type the code it shows. The app then shows
   **ten recovery codes once**: each signs them in a single time if the phone
   is lost. They should save them somewhere safe.
2. **Every later sign-in:** password, then the current code. "Use a recovery
   code instead" accepts a recovery code.

The step after the password expires after ten minutes or five wrong codes; the
person then enters the password again. Ten wrong codes for one account lock its
second step for fifteen minutes, across all app instances.

## Managing it from My Settings

**Settings → My Settings → Two-step sign-in** shows whether the account has an
authenticator, when it was set up and how many recovery codes are left. Every
change first asks for the password (unless it was entered in the last five
minutes):

- **Set up authenticator app** works for anyone, before the role requires it:
  scan the QR code, type the code, save the ten recovery codes.
- **New recovery codes** takes a current code from the app; the old codes stop
  working at once.
- **Turn off** takes a current code or a recovery code. A role in
  `TWO_FACTOR_REQUIRED_ROLES` sets up a new app at its next sign-in.

Wrong codes count against the same per-account lock as the sign-in step. Each
change raises an account alert (see `account-security-alerts.md`).

## Lost phone

With a recovery code, the person signs in with it and turns two-step sign-in
off, or makes new codes, in My Settings.

Without one, an Admin (for users of the active company they may manage) or a
Developer opens **Settings → Users**, picks the person and chooses **Reset
two-step sign-in**. The authenticator and recovery codes are removed, the
person is told by an account alert, and they set up a new app at the next
sign-in that needs one. An admin cannot reset their own account this way.

An operator with database access can still reset an account directly:

```bash
DATABASE_URL=... npm run security:reset-two-factor -- <username>
```

## Keys

Authenticator secrets are stored encrypted (AES-256-GCM) with
`TWO_FACTOR_ENCRYPTION_KEY`, or a key derived from `SESSION_SECRET` when that is
not set. Recovery codes are stored only as hashes. If the key in use changes,
stored secrets can no longer be read: reset everyone with
`npm run security:reset-two-factor -- --all`, and they enrol again. Setting a
dedicated `TWO_FACTOR_ENCRYPTION_KEY` lets `SESSION_SECRET` rotate without that.

## Emergency switch

Set `TWO_FACTOR_ENABLED=0` or leave it unset to stop authenticator sign-in for everyone, even previously enrolled users and roles listed in `TWO_FACTOR_REQUIRED_ROLES`. Cancel any open challenge and sign in again with the correct password. To re-enable, set `TWO_FACTOR_ENABLED=1`. No enrollment reset is necessary unless the encryption key was lost.

## Offline copy on a PC

The desktop app's offline copy cannot use an account that must use two steps; the
sync agent reports `PC_SYNC_TWO_FACTOR_REQUIRED`. Sign in on that PC with the
staff account that works there.

## Implementation

| Piece | File |
|---|---|
| TOTP (RFC 6238) | `server/security/totp.ts` |
| Encryption and recovery codes | `server/security/twoFactorSecretBox.ts` |
| Storage (migration 0104) | `server/services/security/twoFactorStore.ts` |
| Pending step after the password | `server/routes/auth/twoFactorChallenge.ts` |
| `POST /api/auth/2fa/enroll/start`, `/enroll/confirm`, `/verify` | `server/routes/auth/twoFactorRoutes.ts` |
| `GET /api/auth/2fa/status`, `POST /api/auth/2fa/setup/start`, `/setup/confirm`, `/recovery-codes`, `DELETE /api/auth/2fa`, `DELETE /api/admin/users/:userId/two-factor` | `server/routes/auth/twoFactorAccountRoutes.ts` |
| Sign-in dialog | `client/src/pages/LoginTwoFactorDialog.tsx` |
| My Settings card and admin reset | `client/src/pages/settings/TwoFactorSettingsCard.tsx`, `client/src/pages/settings/users/ResetTwoFactorButton.tsx` |
| Tests | `tests/two-factor-totp.test.ts`, `tests/two-factor-sign-in.test.ts`, `tests/two-factor-account-routes.test.ts`, `tests/ui/login-behavior.test.tsx`, `tests/ui/settings/two-factor-settings.test.tsx` |
