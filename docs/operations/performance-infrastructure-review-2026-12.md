# Performance infrastructure review (December 2026)

Phase 7 of the system-wide performance project. This is a review with
recommendations only. Nothing here has been purchased, upgraded, migrated or
reconfigured by this review. Each item needs the owner's approval before anyone acts on it.

## Current platform (measured)

| Component | Current | Observed load |
|---|---|---|
| Web service "HMD SYSTEM" | Render, Oregon, one instance | CPU about 2–4 % on average, memory about 25 % |
| PostgreSQL | Render `basic_1gb` (shared vCPU), PostgreSQL 18 | Financial reads were CPU-bound in the database: per-row RLS function calls dominated |
| Session store pool | `PG_SESSION_POOL_MAX` unset (3) | No measurable session-pool wait at current traffic (Phase 1 evaluation); left at 3 |
| Deploys | `autoDeploy` on `main`; `npm start` runs `scripts/db/migrate.mjs deploy` first | Each deploy restarts the process: cold pools and caches |

## What the code changes already remove

These phases reduce database CPU and round trips without any infrastructure change:

- Phase 2: bale reference lookup 340 ms → 0.05 ms (index); readiness schema checks are cached. The single-pass cutover voucher selection is deferred until that file is split, because formatting it would break the size ratchet.
- Phase 3: company scope evaluated once per query instead of once per row. On the scaled test data, the large company's financial endpoints went from 3.47 s to 1.21 s with identical results.
- Phase 4: one fewer round trip at start-up, and a company switch no longer reloads the whole app.
- Phase 5/6: hashed files are cached without blocking the page, number formatting reuses its formatters, and the Factory account lists join the existing write-invalidated read cache.

## Recommendations

1. **No web-service upgrade.** The web service is mostly idle. A larger instance would not change response times.
2. **Database plan: re-measure first.** After this release has run for one to two weeks, compare `pg_stat_statements` with the baseline from 6 December. Consider a plan with dedicated CPU (for example `basic_4gb` or `pro_4gb`; check current Render pricing) only if both of these hold:
   - financial pages still show p95 over 2 s;
   - the remaining time is CPU-bound in the engine queries.

   It is a cost decision for the owner.
3. **CDN for `/assets` only** (immutable hashed files; never `/api` or HTML). Users in Central and Southern Africa would get JavaScript and CSS from a nearby edge. It is a DNS and configuration change: low risk, but needs approval.
4. **Region.** Users are in Lebanon, the DRC, Zambia, Mozambique, Mali and Qatar. Frankfurt is much closer to them than Oregon (estimated round trip 50–80 ms instead of 180–230 ms from Beirut).
   - The database must move with the app, which needs a planned migration window.
   - Evaluate only after measuring this release; do not migrate now.
5. **Session pool.** Keep it at 3. Revisit only if `pool wait` in the slow-request log (added in Phase 0) shows session-pool waits.
6. **Deploys.** There is no mandatory release window: urgent fixes can still deploy at any time.
   - Grouping routine merges where convenient reduces cold restarts. Phase 1's stable asset hashes already make a code-only deploy re-download almost nothing.
7. **Housekeeping (optional).** About 1.9 GB of repair-audit tables could be archived. That would speed up backups and restores, not requests.

## Update, 30 December 2026

- **CDN (3): already on.** The live web service has Render's edge caching enabled with the profile `origin-controlled`,
  which follows our `Cache-Control` headers. Hashed files are sent as `public, max-age=31536000, immutable`, so they
  are served from the edge; HTML and API answers are not marked for shared caching. Nothing to buy or change. Keep API
  answers `private` or `no-store`: a `public` one would be shared between users.
- **Deploys (6).** The live site was deployed more than ten times on 29 December. Each build downloaded over 1,100
  earlier files (about 23 MB) from the running site. They now come from the build cache
  ([`retainPreviousAssets.mjs`](../../scripts/lib/retainPreviousAssets.mjs)); the build log shows how many were
  downloaded. Grouping merges still saves the restarts.
- **Region (4).** The plan is below. Nothing has been moved.

### Plan for moving to Frankfurt (needs the owner's approval)

Render cannot change the region of an existing service or database, so both are created again and the data is copied.
Moving only one of them would make every query cross the Atlantic and must not be done.

1. **Measure first.** Run the week of figures after this release. Move only if distance is still the main delay.
2. **Prepare, with no effect on users.** Create a Frankfurt PostgreSQL with the same version, plan and disk, and a
   Frankfurt web service from the same branch with auto-deploy off and the same settings. Keep background jobs and
   WhatsApp off there: two running copies would send messages twice.
3. **Rehearse.** Restore a fresh backup into the new database as described in
   [database backup and recovery](database-backup-rollback-recovery.md). Time it, run `npm run db:verify`, and try
   sign-in, a voucher, a POS sale, a bale label and a report. The restore time sets the length of the window.
4. **Window** (a quiet hour, announced; everyone signed out and offline devices synced):
   1. Turn on maintenance mode in Oregon and wait for running work to end.
   2. Take the final backup, restore it in Frankfurt and compare row counts and the trial balance of each company.
   3. Start the Frankfurt service, repeat the checks from step 3, then move the domain names and any address that
      other systems call (WhatsApp, print agents, LAN edge, the AI connector).
   4. Turn on background jobs in Frankfurt only.
5. **Way back.** Until the first new entry in Frankfurt, point the domains back to Oregon. After that, going back means
   the same copy in the other direction. Keep the Oregon database, stopped for writes, for at least two weeks.

Two databases and services are paid for while both exist. The `onrender.com` address belongs to the old service, so
anyone using it directly must change to the company domain first.

## Migrations in this release

Merging deploys to production and runs these on the production database:

- `0096_factory_bale_numeric_reference_index`: `CREATE INDEX CONCURRENTLY` on `factory_bales`. It does not block reads or writes.
- `0097_company_scope_policies_evaluate_once`: `ALTER POLICY` on every company-scope policy in one transaction.
  - `lock_timeout` is 10 s, so it fails rather than queueing behind long transactions.
  - If it fails, the whole migration rolls back, `npm start` stops and the deploy fails while the previous version keeps serving. The next deploy retries it.
  - Policy semantics, the scope functions and their errors are unchanged.
