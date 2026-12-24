# External penetration test — scope and rules of engagement

**Status: draft for the owner to agree with a testing firm.** Dates, names,
accounts and environment addresses are filled in when the engagement is
signed. Nothing in this document authorizes testing on its own.

## Goal

Get an independent view of how hard it is for an outsider, or a signed-in
user of one company, to reach data or actions they are not allowed. The
in-repository sweeps (route refusals, cross-company reads, write guards)
prove the declared rules are enforced. A tester looks for what the rules do
not cover.

## Environment

- **Test against a staging copy, not production.** Use a deployment of the
  release commit with its own database, restored from a recent backup and
  stripped of real customer personal data, or seeded with synthetic data.
- The staging deployment uses the same settings as production, including
  `NODE_ENV=production`, CSRF enforcement and `TWO_FACTOR_ENABLED`.
- The hosting provider's own terms for security testing apply; check them
  before the engagement starts.

## In scope

| Area | Details |
|---|---|
| Web application | The React client and every `/api` route: 2,690 declared routes in `config/route-access-manifest.json`, 2,665 of them session-authenticated |
| Authentication | Password sign-in, lockout, sessions and idle timeouts, passkeys, two-step sign-in (authenticator and recovery codes), password reset by an admin, sign-out |
| Authorization | Role boundaries (View Only, Create Only, POS, Manager, Admin, Owner, Developer, ERP Tester), per-user overrides and Permissions V2 shadow mode |
| Tenant isolation | Every company-scoped read and write; switching companies; IDs that belong to another company; row-level security behind the application |
| Public and token endpoints | `/api/health`, `/api/auth/*` public routes, `/api/user-presence/leave`, signed-token links (`/shared-stock/data`, `/api/whatsapp/fast-file/:token`) and service-token webhooks (`/api/stock-transfer-order/wa-approval/webhook`, attendance devices on `/iclock/*`) |
| File handling | Excel/CSV imports, uploads, generated exports and downloads |
| AI features | The chatbot and AI import: prompt injection that leaks another user's or company's data, or that triggers actions |
| Mobile shells | The Android and iOS Capacitor builds, against the same staging API |
| Client hardening | CSP, security headers, cookie flags, CSRF (Origin check and synchronizer token) |

## Out of scope

- Production systems and production data.
- Denial-of-service, load or volumetric tests.
- Social engineering of staff, customers or suppliers; phishing.
- Physical access to offices, factories, the factory LAN edge server or
  attendance devices. Test the attendance device protocol only on staging.
- Third-party services: the hosting provider's platform, AI providers,
  messaging providers and GitHub.

## Test accounts

The owner provides, on staging only:

- two companies, each with one user per role listed above;
- one user who belongs to both companies with different roles;
- a Developer account, used only for tests that need it and named in the
  report wherever it is used.

Testers must not create further Admin or Developer accounts through other
means except to demonstrate a finding, and must report each one.

## Rules of engagement

- Testing windows are agreed in advance. The tester announces the start and
  end of each session to the named owner contact.
- Stop and report immediately when you reach real personal data, a
  production system or another company's data in a way that suggests the
  staging copy is not isolated.
- Do not delete data you did not create. Do not change accounting periods,
  closed periods or ledger postings except where the agreed test plan needs
  it.
- Report critical findings within 24 hours, without waiting for the final
  report.
- All findings, evidence and credentials stay confidential and are destroyed
  or returned at the end of the engagement.

## Deliverables

1. A report with each finding's severity (CVSS v3.1 or v4.0), the steps to
   reproduce it, the evidence and a recommended fix.
2. A short executive summary.
3. A free retest of fixed findings within 60 days.

## After the test

- Each finding becomes a tracked issue in a private place, with an owner and
  a target date matching the disclosure policy's fix targets.
- Each fix gets a regression test in the matching sweep or a focused test.
- Record the engagement, its date and the retest result in
  [soc2-readiness.md](soc2-readiness.md) as evidence.
