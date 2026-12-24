# Security incident response plan

**Status: draft for the owner to adopt.** The roles below are placeholders
until the business names real people. Until then, the owner holds every role.

This plan covers **security** incidents: unauthorized access, data exposure,
credential leaks and tampering. Availability incidents (5xx rate, latency,
memory, failed jobs) follow
[program-1-incident-response-runbook.md](../operations/program-1-incident-response-runbook.md).
Database restores follow
[database-backup-rollback-recovery.md](../operations/database-backup-rollback-recovery.md).

## Roles

| Role | Responsibility | Named person |
|---|---|---|
| Incident lead | Declares the incident and its severity, owns decisions and the timeline | _owner until named_ |
| Technical responder | Investigates, contains, fixes and verifies | _to be named_ |
| Communications | Notifies affected companies, staff and, where the law requires it, regulators | _to be named_ |
| Scribe | Keeps the timeline and the evidence list | _to be named_ |

One person may hold several roles in a small incident. The incident lead
must not also be the only reviewer of a code fix made during the incident.

## Severity

| Severity | Examples | First response |
|---|---|---|
| **SEV-1** | Confirmed access to another company's data; a leaked production secret (`SESSION_SECRET`, `DATABASE_URL`, `TWO_FACTOR_ENCRYPTION_KEY`, AI or payment keys); an attacker-controlled admin account; tampering with ledgers or stock | Start within 1 hour, at any time |
| **SEV-2** | A working exploit that has not been used; an account takeover of a non-admin user; an access-control bug that exposes data within one company | Start the same business day |
| **SEV-3** | A suspicious pattern with no confirmed impact, such as repeated lockouts or alerts for one account; a low-impact vulnerability report | Start within 3 business days |

## Where the signals come from

- **Account security alerts** ([account-security-alerts.md](account-security-alerts.md)):
  lockouts, recovery-code sign-ins and password, passkey or authenticator
  changes, written to `audit_log` with actions `SECURITY:<kind>:<event>:<outcome>`.
- **Access denials** in the application log: `route_access_role_denied`,
  `operational_permission_denied`, `tenant_request_scope_denied`,
  `PERMISSION_V2_DENIED`.
- **Log alerts** when `LOG_ALERTS_ENABLED=true` and `LOG_ALERT_WEBHOOK_URL`
  are set ([external-alerting-checklist.md](../operations/external-alerting-checklist.md)).
- **CI security gates** and GitHub security alerts (Dependabot, code
  scanning, secret scanning).
- **Vulnerability reports** under the
  [disclosure policy](vulnerability-disclosure-policy.md).

## Response steps

### 1. Declare

Open a private record (not a public issue). Note the time, who found it, the
first evidence and the severity. Start the timeline.

### 2. Contain

Pick the smallest action that stops the harm:

| Situation | Action |
|---|---|
| One account is compromised | Deactivate the user, or reset their password. A password change signs out every other session (`server/services/security/credentialVersionService.ts`). An admin can also reset their two-step sign-in. |
| Many sessions may be stolen | Rotate `SESSION_SECRET` and restart. Every existing session becomes invalid and everyone signs in again. |
| A database credential leaked | Rotate the database password with the hosting provider, update `DATABASE_URL`, restart. |
| `TWO_FACTOR_ENCRYPTION_KEY` leaked | Treat every authenticator secret as exposed: rotate the key, then reset two-step sign-in for every enrolled user so they enroll again. |
| An AI, payment or messaging key leaked | Revoke it at the provider first, then replace it. |
| A route exposes data | Deploy a fix, or as a stopgap refuse the route (declare it Admin-only in the access manifest) and deploy. |
| Ongoing abuse from addresses | Block them at the hosting provider. |

**Keep evidence before you clean up.** Export the relevant `audit_log`
rows and application logs and take a database backup before you delete or
repair anything.

### 3. Investigate

- When did it start and when did it stop? Search the audit log and access
  logs from the first suspicious event onward.
- Which companies, users and records are affected? Every table is
  company-scoped, so start from the company IDs in the evidence.
- How did it happen? Find the root cause, not just the entry point.

### 4. Eradicate and recover

- Fix the root cause through a normal pull request, with a regression test
  and the required CI checks. Emergency changes still go through a PR.
- Repair data from the audit trail or a backup, following the backup runbook.
- Rotate anything the attacker may have seen.

### 5. Notify

- **Affected companies:** notify each company whose data was accessed,
  saying what happened, what data was involved, what was done and what
  they should do.
- **Regulators:** applicable data protection law may require notice within a
  fixed time of becoming aware (for example, 72 hours under the GDPR). The
  owner must confirm which laws apply in each country the business operates
  in. Record this decision in the private operations record.
- **The reporter**, if a researcher reported the issue: follow the
  disclosure policy.

### 6. Review

Within two weeks of closing a SEV-1 or SEV-2 incident, write a short
blameless review: timeline, root cause, what worked, what did not, and
follow-up actions with owners and dates. Track the follow-ups to completion.

## Evidence checklist

- [ ] Timeline with times in UTC
- [ ] Exported audit-log rows and application-log extracts
- [ ] Database backup taken before any repair
- [ ] List of affected companies, users and records
- [ ] Secrets rotated, and when
- [ ] Fix PR and its CI results
- [ ] Notifications sent, to whom and when
- [ ] Review document and follow-up actions

## Practice

Run a tabletop exercise at least once a year, for example "a production
`DATABASE_URL` appears in a public paste". Record what was learned and update
this plan.
