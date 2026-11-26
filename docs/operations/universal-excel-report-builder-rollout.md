# Universal Excel Report Builder: controlled rollout

The implementation is default-off. This runbook is an operator checklist, not authorization to enable delivery, apply migrations, or disclose reports.

## Private storage and recovery

- Provision a persistent POSIX directory outside all public/static roots, owned by the service UID, with mode 0700. Use an absolute canonical path, not a symlink or the filesystem root. Set `REPORT_BUILDER_STORAGE_ROOT` to that directory. The private volume marker `.report-builder-volume` must be a service-owned regular file (0600) containing `report-builder-private-v1`.
- Provision a 32-byte encryption key as 64 hexadecimal characters through the deployment's secret manager (`REPORT_BUILDER_STORAGE_KEY_HEX`). Never put a key, real account identifiers, chat IDs, or source workbooks in the repository or CI logs.
- Verify shared volume semantics for every instance serving reports or running workers; do not assume instance-local disks are shared. Record capacity, monitoring, backup frequency, recovery ownership and a successful encrypted-artifact restore with the corresponding key in an authorized nonproduction environment. Verify archive downloads against their recorded digest.
- Review retention settings and active deliveries. Expiry must not remove an artifact needed by a nonterminal delivery. A successful metadata tombstone followed by a failed unlink must be retried safely.

## Approval policy

The operator-owned `.report-builder-automation.json` control file lives at the private storage root, is a regular service-owned file with mode 0600, and should be replaced atomically. A missing file grants nothing; an invalid file fails closed. The valid empty policy is:

```json
{"version":1,"owners":[]}
```

Each entry in `owners` has exactly `companyId`, `sender`, `maintenance`, and `grants`. The company ID and sender settings ID are positive integer IDs. The sender is either null (only when no recipients are approved) or an object with `settingsId` and the explicitly approved numeric-string `instanceId`. Credentials remain in the existing WhatsApp settings store. There is no implicit fallback to another sender.

Each grant has exactly `principalUserId`, `templateId`, `versionId`, `sourceCompanyIds`, `expiresAt`, and `recipients`. The principal, template and version are canonical lowercase UUIDs. Source IDs are the exact authorized company set of the reviewed version, not a wildcard. Expiry is a UTC ISO timestamp including milliseconds. A recipient entry pins the canonical `recipientId` UUID, valid `chatId`, and `approvedRevision` timestamp (the recipient's current update revision). A recipient edit, disablement, changed version, membership loss, expiry, or policy removal requires new approval or stops the affected work. Maintenance is a separate boolean owner authorization. Limits are enforced by `automationPolicy.ts`: 64 KiB file, 50 owners, 200 total grants, up to 50 source companies and 50 recipients per grant.

## Acceptance sequence

1. Require passing CI for the exact candidate and verify the migration catalog in a disposable database. Keep all production flags off during verification.
2. In authorized staging, provision storage as above. Enable only `REPORT_BUILDER_ENABLED`, then turn on "Report Builder access" for each pilot user in Settings > Users (the `reports.builder.use` permission, granted per company by an administrator holding `security.permissions.manage`). The switch is required in the company that owns the report; the user also needs a current unrestricted Developer or Admin membership in the owner and every source company. Turning the switch off takes effect on the next request and also stops that user's scheduled work. Open `/report-builder`. Do not broaden roles to circumvent sensitive-field review.
3. Privately import and map the original workbook. Confirm the actual account identities, source-company scope, dates, units, currency and sign conventions, formula semantics and visual layout. Compare generated workbook values, formulas, styles and totals to the approved baseline, reconcile financial results to authoritative ledger data, and obtain the report owner's acceptance. Historical snapshots must be genuinely available, not inferred from current operational data.
4. Enable `REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED` only after validation acceptance. Confirm manual generation, archive, history, digest-verified download, isolation, revocation and a blocked invalid report.
5. Prepare an expiring version-pinned approval for the actual principal and reviewed scope. Enable `REPORT_BUILDER_SCHEDULER_ENABLED` only after staging scheduler, concurrency, recovery, and archive tests. `ENABLE_SCHEDULERS=false` disables automation. Confirm that unapproved versions, missing policy, and revoked memberships deny work.
6. Verify explicit sender association and recipient identity/audience with the owner; use a controlled test recipient and approved synthetic report for the delivery acceptance test. Only then consider enabling `REPORT_BUILDER_DELIVERY_ENABLED`. Accepted provider requests are not delivered until matching receipt evidence is available; uncertain outcomes must not be resent automatically.
7. Record approvals, exact commit, checks, nonproduction evidence, operational owners, and rollback decision before production activation. Any unresolved acceptance item blocks full rollout.

## Pause and rollback

Disable scheduler and delivery flags first, revoke the relevant approvals, turn off "Report Builder access" for affected users, and if needed disable the master and validated-output flags. Confirm workers stop admitting new work. In-flight external requests cannot be recalled; reconcile their receipts without automatically resending uncertain deliveries. Preserve audit/history and encrypted artifacts plus their key. Use the repository's approved migration rollback/recovery process; never drop report tables or delete the private volume to disable the feature.
