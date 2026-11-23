# Runbook

Operating production: what runs where, how a release goes out, how to check it,
how to roll back, and what to do when something breaks. This page is the entry
point; each section links to the detailed procedure it summarises.

Nothing here authorises a production restore, a destructive migration or a
manual data rewrite. Those need explicit owner approval, a fresh backup and a
separately verified target database.

## What runs in production

`render.yaml` is the source of truth for the Render service and database.

| Item | Value |
|---|---|
| Web service | `erp-pos-system`, Render `starter` plan (512 MB) |
| Database | `erp-database`, plan `basic-256mb` (the PostgreSQL version is not pinned in `render.yaml`) |
| Node.js | 24.22.2 (`.node-version`) |
| Build command | `npm ci --registry=https://registry.npmjs.org/ && npm run build` |
| Start command | `npm start` |
| Health check | `/api/health/ready` |
| Auto-deploy | `autoDeployTrigger: checksPass`: only commits whose checks pass deploy |

`npm start` does two things, in order:

1. `node scripts/db/migrate.mjs deploy`, a separate release step. It adopts a
   legacy database without migration history once, then applies pending
   migrations, each in its own transaction under an advisory lock. Any failure
   exits non-zero and the server is not started, so Render keeps the previous
   release serving. `SKIP_DEPLOY_MIGRATIONS=1` skips it.
2. `node dist/index.js` with the `server/startupPreload.mjs` and
   `server/runtimeMemoryGuard.mjs` preloads. The preload runs the read-only
   schema gate, so the server refuses to start on a database that is behind,
   ahead, modified or never migrated. The server process never changes the
   schema.

### Environment

`.env.example` documents every variable the server reads; `npm run
verify:env-docs` fails CI when it drifts. Only `DATABASE_URL` and
`SESSION_SECRET` are required (the process exits without `SESSION_SECRET` when
`NODE_ENV=production`). `render.yaml` also pins `NODE_ENV=production`,
`CAPACITOR_ENABLED=true` (the mobile apps need a `SameSite=None` session
cookie), memory limits (`NODE_OPTIONS=--max-old-space-size=320`,
`MEMORY_SOFT_RSS_MB=384`, `MEMORY_HARD_RSS_MB=448`) and pool settings
(`PG_POOL_MAX=8`, `PG_POOL_MIN=0`, `PG_SESSION_POOL_MAX=2`).

Recommended logging variables are in
[operations/render-production-logging.md](operations/render-production-logging.md).
Every response carries `X-Request-Id`; use it to correlate a user report with
the logs.

## Releasing

Full checklist: [operations/production-deployment-checklist.md](operations/production-deployment-checklist.md).
Branch and merge rules: `.github/RELEASE_GOVERNANCE.md`.

1. **Merge only a green PR head.** `main` is PR-only. Do not merge with a
   pending, cancelled, skipped-required or failed check, and do not rely on
   checks from an older SHA.
2. **Wait for `Main Certification`** (`.github/workflows/main-certification.yml`)
   to succeed on the exact merged `main` SHA. Render deploys only after checks
   pass.
3. **Before a release with a non-trivial migration**, take and verify a backup
   (next section) and review the pending migrations read-only:

   ```bash
   npm run db:migrate:status
   ```

   The migrations themselves are applied by `npm start` on deploy. To apply
   them by hand instead, run
   `MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate` and then
   `npm run db:verify`.
4. **After deploy**, check:
   - Render marks the instance healthy through `/api/health/ready`, and
     `/api/health/db` reports the database ready;
   - the startup logs show no migration, pool, scheduler or bundle errors;
   - login and company selection work with a non-production test account;
   - one read-only flow per affected module (Accounts, Inventory, POS, Factory,
     Containers, Supplier Partner) loads;
   - for a release that changes writes, the affected flow produces the expected
     voucher, ledger, inventory and audit evidence, using approved test data;
   - no unexpected 5xx spike or restart loop follows the rollout.

Do not create test financial transactions in production unless the owner has
approved it and a reversal procedure is ready.

## Backups and restores

Full procedure: [operations/database-backup-rollback-recovery.md](operations/database-backup-rollback-recovery.md).

- Never test a restore by overwriting production. Restore into a new, disposable
  database; check the target first with `npm run db:restore:preflight`.
- `.github/workflows/backup-restore-verification.yml` is meant to dump the live
  database every week, restore it into an isolated scratch database and compare
  row-count fingerprints of the critical tables. **It is currently disabled in
  GitHub (checked 2026-11-23)**, so nothing is verifying the production backup
  automatically. The backup doc says how to set it up and re-enable it.
- The `backup-restore-rehearsal` job in `.github/workflows/nightly.yml`
  rehearses backup and restore on a disposable database every Sunday.
- Keep the pre-incident database unchanged until a restored copy is verified.

## Rolling back

**Code rollback** (behaviour is wrong, schema is still compatible):

1. Stop further deploys and record the failed commit and symptoms.
2. Roll Render back to the previous known-good deploy.
3. Leave additive database changes in place unless they actively harm the old
   version. A code rollback does not undo migrations.
4. Verify `/api/health/ready`, login and the affected workflow.
5. Fix forward on a branch; never edit production by hand.

Do not roll code back past a migration that removed or renamed something the
old version needs. Restore compatibility first.

**Failed migration or readiness 503:** keep the previous deploy serving, read the
readiness response for the exact missing objects, rehearse the fix against a
restored disposable database, then redeploy. Do not change the health check
path to bypass readiness.

## Incidents

Full runbook: [operations/program-1-incident-response-runbook.md](operations/program-1-incident-response-runbook.md).

1. Open `/api/health/performance` with an Admin or Developer account.
2. Record the deployed version, first-seen time, a request ID, the affected
   route and the company mode.
3. Preserve logs before restarting anything.
4. Do not retry accounting repairs, offloads, voucher posting, stock transfers
   or exports until the scope of the failure is understood.
5. Never disable company isolation, permission checks, accounting guards or
   idempotency controls to get traffic flowing.

Alert evaluation is off until `OBSERVABILITY_ALERTS_ENABLED=true`; thresholds
and the optional webhook are configured through the `OBSERVABILITY_ALERT_*`
variables in `.env.example`.

**Data corruption.** Freeze affected writes if continued use makes it worse,
take a second backup of the current state, build a dry-run diagnostic with
exact before/after values, review it with the owner, then apply the repair in
one transaction with audit evidence and re-run reconciliation. Restore from
backup only when a guarded in-place repair is unsafe.

## Common failures

More symptoms and fixes: [operations/troubleshooting.md](operations/troubleshooting.md).

| Symptom | Cause and fix |
|---|---|
| Server exits at boot mentioning `SESSION_SECRET` | Not set in production. Set a strong, stable value; it signs sessions across instances. |
| Startup refuses: "Database schema does not match this release" | The schema gate found pending or modified migrations or no history. Run `npm run db:migrate:status` and `npm run db:verify`, then apply or adopt (see [engineering/database-migrations.md](engineering/database-migrations.md)). |
| Requests queue and time out under load | Database pool exhausted. The pool defaults to `PG_POOL_MAX=10` (8 in `render.yaml`) with an 8-second connection timeout. Look for transactions held open across slow work before raising the limit. |
| 403 on API writes from a browser | CSRF token or origin rejected; fix the client's token attachment. In production, `CSRF_ENFORCE=0` (warn-only) is refused at startup unless `CSRF_ALLOW_WARN_ONLY_IN_PRODUCTION=1` is also set, an emergency switch only. |
| Process restarts with memory pressure | Check large responses and export buffers before raising limits; the RSS guard limits are in `render.yaml`. |

## Related runbooks

- [operations/](operations/): factory LAN, offline drills, external alerting.
- [security/permissions-control-center-activation.md](security/permissions-control-center-activation.md): activating the Create Only role.
- [accounting/historical-sales-cogs-partial-apply-runbook.md](accounting/historical-sales-cogs-partial-apply-runbook.md): historical COGS repair.
