# Runbook

Operating production: what runs where, how a release goes out, how to check it,
how to roll back, and what to do when something breaks. This page is the entry
point; each section links to the detailed procedure it summarises.

Nothing here authorises a production restore, a destructive migration or a
manual data rewrite. Those need explicit owner approval, a fresh backup and a
separately verified target database.

## What runs in production

The production service and database were read from the Render API on
2026-11-23. **They do not match `render.yaml`**, which describes a different
Blueprint (`erp-pos-system`, `erp-database`) and is not what is deployed; treat
`render.yaml` as unapplied until the owner reconciles it.

| Item | Live value |
|---|---|
| Web service | `HMD SYSTEM` (`srv-d6kibgtactks739u7vl0`), Render `standard` plan, Oregon |
| Database | `database` (`dpg-d75mfh0ule4c73ctksfg-a`), PostgreSQL 18, plan `basic_1gb`, login `erp_user` |
| Node.js | 24.22.2 (`.node-version`) |
| Build command | `npm ci --include=dev && node build.mjs` (runs `tests/accounting-audit.test.ts` as a gate, then builds client and server) |
| Start command | `npm start` |
| Health check | `/api/health/ready` |
| Auto-deploy | **`commit`**: every push to `main` deploys as soon as it builds, whether or not CI or `Main Certification` passed |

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
`NODE_ENV=production`). The live service's variables are set in the Render
dashboard and were not read for this runbook. `render.yaml` proposes
`NODE_ENV=production`, `CAPACITOR_ENABLED=true` (the mobile apps need a
`SameSite=None` session cookie), memory limits and pool settings; confirm in the
dashboard which of these the live service actually has.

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
   to succeed on the exact merged `main` SHA. Render does **not** wait for it:
   the live service auto-deploys every `main` commit that builds. Until the
   owner switches the service's auto-deploy to Off for the manual full-certification policy, a red
   `Main Certification` on a deployed commit means production is already
   running it: decide at once whether to roll back. After CI Checks Pass alone cannot guarantee an undispatched manual certification. The production checklist contains the exact-SHA read-only preflight and postdeploy checker.
3. **Before a release with a non-trivial migration**, note the latest Render
   managed-backup recovery point (next section) and review the pending
   migrations read-only:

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
- **Production backups are Render's managed backups** (decision 2026-11-23).
  This repository cannot take a complete `pg_dump` of production: row-level
  security needs a `BYPASSRLS` login, and Render does not make one available.
  Restore from Render's backups into a **new** database, never over production.
  The owner still has to record Render's recovery window for this plan and
  time one test restore; see the backup doc.
- The live-backup check workflow was removed on 2026-12-01 for the same
  reason (it was disabled and could not pass on Render).
- The `backup-restore-rehearsal` job in `.github/workflows/nightly-training-audit.yml`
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
| Requests queue and time out under load | Database pool exhausted. The pool defaults to `PG_POOL_MAX=10` (`render.yaml` proposes 8) with an 8-second connection timeout. Look for transactions held open across slow work before raising the limit. |
| 403 on API writes from a browser | CSRF token or origin rejected; fix the client's token attachment. In production, `CSRF_ENFORCE=0` (warn-only) is refused at startup unless `CSRF_ALLOW_WARN_ONLY_IN_PRODUCTION=1` is also set, an emergency switch only. |
| Process restarts with memory pressure | Check large responses and export buffers before raising limits; the RSS guard reads `MEMORY_SOFT_RSS_MB` / `MEMORY_HARD_RSS_MB` (defaults 1200 / 1500 MB in `server/runtimeMemoryGuard.mjs`). |

## Related runbooks

- [operations/](operations/): factory LAN, offline drills, external alerting.
- [security/permissions-control-center-activation.md](security/permissions-control-center-activation.md): activating the Create Only role.
- [accounting/historical-sales-cogs-partial-apply-runbook.md](accounting/historical-sales-cogs-partial-apply-runbook.md): historical COGS repair.
