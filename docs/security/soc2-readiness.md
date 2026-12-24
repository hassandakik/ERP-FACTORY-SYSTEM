# SOC 2 readiness assessment

**Status: draft, 2026-12-23.** This is a self-assessment against the SOC 2
Trust Services Criteria (Security, the common criteria CC1–CC9), not an audit
opinion. Only a licensed CPA firm can issue a SOC 2 report.

Legend: **Ready** means the control exists and leaves evidence. **Partial**
means it exists but is not yet run or recorded. **Gap** means it is not in
place.

## Summary

The technical controls are strong: authorization, tenant isolation, sessions,
CI gates and change control are enforced in code and tested on every pull
request. The main gaps are organizational: named owners, written policies
signed off by the business, recorded reviews and an independent reviewer for
changes. Those are what an auditor tests most, and they need people rather
than code.

A realistic path: adopt the draft policies, run the recurring controls for
three months while keeping their records, then a **SOC 2 Type I** report
(design at a point in time). A **Type II** report (operation over 3–12
months) follows once those records cover the audit period.

## Common criteria

| Criteria | Area | Status | Evidence or gap |
|---|---|---|---|
| CC1 | Control environment: ownership, roles, code of conduct | **Gap** | No named security owner or written roles. Name a security owner; adopt the roles in the [incident response plan](incident-response-plan.md). |
| CC2 | Communication: policies known to staff and customers | **Partial** | [`.github/SECURITY.md`](../../.github/SECURITY.md), the [disclosure policy](vulnerability-disclosure-policy.md) and `/.well-known/security.txt` exist. Internal policies need owner adoption and staff acknowledgement. |
| CC3 | Risk assessment | **Partial** | [security-posture.md](security-posture.md) lists controls and residual risks and is checked by `npm run audit:security-posture`. Needs a yearly risk review the owner signs. |
| CC4 | Monitoring of controls | **Partial** | CI security gates and OpenSSF Scorecard run continuously. Needs a recorded quarterly check that the recurring controls actually ran. |
| CC5 | Control activities and policies | **Partial** | Controls are enforced in code (below). The written policies are drafts in this folder. |
| CC6.1 | Logical access: authentication | **Ready** | Passwords with bcrypt, per-account lockout in PostgreSQL, passkeys, two-step sign-in with recovery codes, server-side sessions with idle and absolute expiry ([two-factor-sign-in.md](two-factor-sign-in.md)). Two-step sign-in is **off until the owner sets** `TWO_FACTOR_ENABLED=1` and `TWO_FACTOR_REQUIRED_ROLES`. |
| CC6.1 | Logical access: authorization | **Ready** | Every route declares its access in `config/route-access-manifest.json`, enforced by one boundary; refused roles are checked before any record lookup. Route-refusal, cross-company-read and write-guard sweeps run in CI. |
| CC6.1 | Tenant isolation | **Ready** | Server-owned active company; forced row-level security on the highest-risk tables. |
| CC6.2 / CC6.3 | Granting, changing and removing access | **Partial** | Admin actions are audited, and a password change signs out other sessions. Needs the [quarterly privileged-access review](security-training-and-access-review.md) to run and leave records, and a leaver checklist. |
| CC6.6 | Protection from outside threats | **Ready** | CSRF (Origin check and synchronizer token), CSP and security headers, rate limits, input validation on write routes. An [external penetration test](penetration-test-scope.md) is still to be done. |
| CC6.7 | Data in transit and at rest | **Partial** | HTTPS and secure cookies in production; authenticator secrets encrypted with `TWO_FACTOR_ENCRYPTION_KEY`. Confirm and record the hosting provider's encryption at rest for the database and backups. |
| CC6.8 | Malicious software and supply chain | **Ready** | Dependency audit and Dependency Review block high or critical advisories; secret scanning; GitHub Actions pinned to commit SHAs; code scanning. |
| CC7.1 | Vulnerability management | **Partial** | Automated scanning is in place. Needs the disclosure fix targets tracked and a penetration test once a year. |
| CC7.2 | Monitoring for anomalies | **Partial** | Account security alerts, access-denial logs and log alerts exist ([account-security-alerts.md](account-security-alerts.md)). The alert destination (`LOG_ALERTS_ENABLED`, `LOG_ALERT_WEBHOOK_URL`) must be configured and tested. |
| CC7.3–CC7.5 | Incident response and recovery | **Partial** | [incident-response-plan.md](incident-response-plan.md) (draft) and [database-backup-rollback-recovery.md](../operations/database-backup-rollback-recovery.md). Needs owner adoption, a yearly tabletop exercise and a timed restore rehearsal. |
| CC8.1 | Change management | **Partial** | Every change to `main` goes through a pull request with an aggregate CI check, a versioned release entry and an architecture ratchet. **Gaps:** the `main` ruleset does not yet require status checks ([main-ruleset-require-ci.md](main-ruleset-require-ci.md)), and there is no independent approving review, because the project has one maintainer. |
| CC9.1 | Business continuity | **Partial** | Managed database backups. Needs a recorded RPO and RTO and a timed restore drill. |
| CC9.2 | Vendor management | **Gap** | List the vendors that hold data (hosting, AI providers, messaging, email), record their SOC 2 or ISO 27001 reports, and review the list once a year. |

## What the owner needs to do

1. Name a security owner and the incident roles.
2. Adopt the drafts in this folder: incident response, disclosure, training
   and access review. Record staff acknowledgement.
3. Turn on two-step sign-in: `TWO_FACTOR_ENCRYPTION_KEY`,
   `TWO_FACTOR_ENABLED=1`, `TWO_FACTOR_REQUIRED_ROLES=Owner,Admin,Developer`.
4. Apply the `main` ruleset change so CI is required before merging.
5. Add a second reviewer, so changes get independent approval.
6. Configure and test the alert destination.
7. Run the first quarterly access review and a timed restore drill, and
   record both.
8. Commission the external penetration test.
9. Write the vendor list.
10. After three months of records, engage an auditor for a Type I report.
