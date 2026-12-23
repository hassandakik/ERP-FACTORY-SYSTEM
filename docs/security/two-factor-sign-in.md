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

## Lost phone, no recovery codes

An operator with database access resets the account; the person sets up a new
app at their next sign-in:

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

## Connect this PC (offline mode)

A PC cannot be connected with an account that must use two steps; the sync
agent reports `PC_SYNC_TWO_FACTOR_REQUIRED`. Connect PCs with the staff account
that works there.

## Implementation

| Piece | File |
|---|---|
| TOTP (RFC 6238) | `server/security/totp.ts` |
| Encryption and recovery codes | `server/security/twoFactorSecretBox.ts` |
| Storage (migration 0104) | `server/services/security/twoFactorStore.ts` |
| Pending step after the password | `server/routes/auth/twoFactorChallenge.ts` |
| `POST /api/auth/2fa/enroll/start`, `/enroll/confirm`, `/verify` | `server/routes/auth/twoFactorRoutes.ts` |
| Sign-in dialog | `client/src/pages/LoginTwoFactorDialog.tsx` |
| Tests | `tests/two-factor-totp.test.ts`, `tests/two-factor-sign-in.test.ts`, `tests/ui/login-behavior.test.tsx` |
