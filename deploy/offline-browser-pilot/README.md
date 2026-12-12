# Synthetic offline phone preview

This harness is for a temporary, synthetic-only Phase 3 phone test. It does not import the ERP server, connect to a database, or expose any business write API. It must not be used with production data.

## Local build and verification

Build the normal flagged application first:

```sh
VITE_OFFLINE_PAGE_READS_ENABLED=1 \
OFFLINE_BROWSER_PAGE_READS_ENABLED=1 \
VITE_OFFLINE_POS_CASH_ENABLED=0 \
npm run build
```

Create the separate gated static copy. The source `dist/public` tree is not modified:

```sh
node deploy/offline-browser-pilot/prepareAssets.mjs \
  dist/public dist/offline-phone-preview-public
```

The copy changes only the two `prepareOfflineShell` requests in `sw.js` from omitted credentials to same-origin included credentials. This lets the private preview cache its shell behind the signed cookie. The copy step fails closed if the expected worker contract changes.

Run the contract and browser checks:

```sh
node --test \
  tests/offline-phone-preview-server.node.test.mjs \
  tests/offline-phone-preview-assets.node.test.mjs

CHROME_BIN=/path/to/pinned/chrome-headless-shell \
node scripts/verify-offline-phone-preview-browser.mjs
```

## Pending hosted-preview configuration

Do not apply this configuration until the owner approves temporary replacement of the old free pilot.

- Build command: `npm ci && node build.mjs`, with the required read-only build flags below. The start wrapper creates the separate gated asset copy and fails before listening if that exact transformation is not possible.
- Start command: `node deploy/offline-browser-pilot/start.mjs` (read-only synthetic preview). The separate database-backed POS pilot uses `startPosPilot.mjs` through its own Blueprint; never interchange these configurations.
- No database, Redis, production API, scheduler, or background worker attachment.
- Remove any inherited `DATABASE_URL`, `PGHOST`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD`; startup rejects them.
- Required fixed flags:
  - `OFFLINE_PILOT_ISOLATED=1`
  - `VITE_OFFLINE_PAGE_READS_ENABLED=1`
  - `OFFLINE_BROWSER_PAGE_READS_ENABLED=1`
  - `VITE_OFFLINE_MODE_ENABLED=0`
  - `VITE_OFFLINE_POS_CASH_ENABLED=0`
  - `OFFLINE_BROWSER_POS_CASH_ENABLED=0`
  - `OFFLINE_BROWSER_SYNC_ENABLED=0`
  - `ENABLE_SCHEDULERS=false`
- Required secrets, set only in the host secret store:
  - `OFFLINE_PILOT_ACCESS_HASH`: a locally generated scrypt hash; never put the password or hash in a URL.
  - `OFFLINE_PILOT_COOKIE_SECRET`: an independent random value of at least 32 characters.
- Optional `OFFLINE_PILOT_SESSION_TTL_MS` is constrained to 1–30 minutes and defaults to 15 minutes.
- Keep auto-deploy off. Health check: `/api/health/ready`.

Only health is public. Unauthenticated application navigation redirects to `/pilot-access`; unauthenticated API calls return 401. The gate uses a short-lived `__Host-` Secure, HttpOnly, SameSite=Strict cookie. Every business write is 405; the only accepted POSTs are preview login and assigned synthetic-company selection.

Before disconnecting, the gated `/api/phone-preview/version` response must report `offline-phone-preview-v1` and both `ALPHA-G1-PAGE-2` and `BETA-G1-PAGE-2` for the current session. A missing marker or either missing sentinel means the phone is not using the intended two-company preview.

## Rollback

The previously observed pilot deployment was commit `cc51c366` on `dot/browser-offline-render-pilot-dec10`, with auto-deploy off. If a later approved preview test is stopped:

1. Disable or roll back the preview deployment to that exact prior deployment/commit.
2. Remove or rotate the preview access hash and cookie secret.
3. Confirm no database variables or connections were added; this harness has no migrations or persistent server-side data to reverse.
4. Do not restore the old pilot's POS-sync/write mode without separate explicit approval.

Physical Safari remains a manual acceptance step. Start in a clean storage context for this pilot hostname so the old one-company service worker cannot satisfy the test. If the hostname is reused, remove website data for that pilot hostname only; do not clear HMD or unrelated site data. Use one storage context only: the same Safari tab or the same installed Home Screen web app for prepare and reopen, with airplane mode on and both Wi-Fi and cellular actually off.
