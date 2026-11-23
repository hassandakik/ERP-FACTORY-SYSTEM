# Phase 5 — Database safety and query performance baseline

**Branch:** `audit/phase-1-engineering-baseline-20261123`, PR #3418.
**Safety:** static inspection and test execution only; no production database connection, migrations applied, financial changes, inventory changes, role changes or deployment.

## Verified existing safety architecture

- `server/schema/migrationRegistry.mjs` validates numbered migration filenames, contiguous order, SQL content, transaction directives and SHA-256 checksums. `reconcileHistory` fails closed on unknown, duplicate, changed, or out-of-order applied migrations.
- `scripts/db/migrate.mjs plan` is documented as read-only and works without a database connection. **Never use `deploy`/`apply`/`adopt --apply` for an audit.**
- `scripts/verify-raw-sql-allowlist.mjs` checks source-bound review of dynamic SQL sites, stale approvals and missing scan roots.
- `scripts/audit-program6d-database-query-risks.mjs` scans backend source for potential N+1, broad selects and unbounded reads; this is static candidate identification, not runtime confirmation.
- `scripts/database-performance-core.mjs` and `tests/database-performance-audit.node.test.mjs` distinguish sequential-scan candidates from proven indexing needs and explicitly avoid automatically dropping constraint-backed indexes.
- `scripts/audit-database-integrity.mjs` is separately covered by `tests/database-integrity-audit.node.test.mjs`; tests assert read-only transactions and anomaly warnings.

## Phase 5 verification gates

Dedicated `.github/workflows/engineering-phase5.yml` runs on this branch:
1. `node scripts/db/migrate.mjs plan` (no database access).
2. `node scripts/verify-raw-sql-allowlist.mjs` (source-only).
3. `node scripts/run-program6d-query-review.mjs --report=artifacts/engineering/phase-5-query-risk-report.json` (source-only; uploads full report).
4. `node --test tests/database-performance-audit.node.test.mjs tests/database-integrity-audit.node.test.mjs tests/db/migration-runner.node.test.mjs` (unit/fixture coverage; CI job must not supply `DATABASE_URL`).
5. `npm run audit:query-risks:validate` if current classifications are available and validated against actual report (explicitly inspect CLI contract first).

The Phase 5 workflow explicitly blanks DB URLs so the audit does not accidentally connect to a production database. The workflow uses no write-capable migration command.

## Findings and limitations

The migration and static query checks provide a trustworthy **code/schema contract baseline**, not information about a running PostgreSQL service. Actual index efficiency, dead tuples, query plans, transactional lock pressure, RLS under test users and production-scale read latency require a **disposable test database** and real measurement. Do not infer any of these from static scanner findings.

Phase 5 is considered complete at the **bounded source-only baseline** level once the dedicated CI workflow is green and generated candidate findings are reviewed. Actual SQL optimization and schema changes are deferred until isolated database profiling demonstrates a benefit and migration tests prove correctness.

**CI evidence:** to be recorded from latest branch SHA; do not assume green until observed.
