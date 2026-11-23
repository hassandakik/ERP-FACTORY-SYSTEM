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

## CI findings — 2026-11-23, exact SHA `42aa04fafc6b6a3c21ca97386a4d753b291ebf94`

The read-only database workflow first passed on `83069f2e76fd372fa27c7fc75970c304e40af8f7`, including migration plan, raw SQL allowlist, scanner, and fixture/unit tests. Adding **strict** classification verification exposed an unresolved source-review backlog:

- Raw SQL allowlist: **6,145 files scanned**, **713 auto-verified**, **583 manually reviewed**, **0 outstanding** (source-bound gate succeeded).
- Query-risk scanner: **3,355 server files**, **6,928 heuristic findings**, **82 high-severity possible N+1 candidates**.
- Existing `docs/engineering/program-6d-query-classifications.json` matches only **5 current finding IDs**; **6,923 unclassified findings**, including **all 82 high-severity candidates**. The old classification register is substantially stale.
- The strict classification step **failed**, correctly; it must not be bypassed, suppressed by synthetic approvals or represented as a successful Phase 5 certification.
- Raw scanner category totals: 2,945 possibly-unbounded reads; 1,915 broad selects; 1,207 sequential-query candidates; 569 looped database operations; 210 SELECT-star; 82 possible N+1. They are heuristic source matches, not verified query defects.
- Major high-severity concentrations include `server/routes/sp/spMigrationPhase4VerificationVerifyContainers.ts` (6), `server/edge/phase9FactoryRequestApply.ts` (5), `server/services/accounting/fxRevaluationPosting.ts` (4), `server/routes/admin/repair/rebuild-inventory.ts` (3), `server/services/scheduler/maintenancePurgeOldSoftDeletes.ts` (3), and `server/storage/company-deletion.ts` (3).
- Examples needing careful review: stock-transfer chat drafts reading inventory inside an item loop; edge replay inspecting cloud row/digest state within a sequence where order may be intentional; admin inventory rebuild reading PO line items per offload; FX revaluation paths where sequential reads may be required by transaction semantics. Do not parallelize/merge these queries without transaction and company-scope characterization.

**Live database profiling was explicitly not run.** This workflow never connects to production, creates indexes, executes migrations or modifies data. A genuine close-out requires careful classification of all 82 candidates with source-specific evidence, plus controlled disposable-DB query-plan measurements for confirmed optimization candidates. The persistent strict gate is a deliberate block on premature completion.

**Evidence:** [successful initial Phase 5 static workflow](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45227092853), [strict classification failure](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45227998571); the latter's `engineering-phase-5-query-risk-review` artifact contains the full findings.

## Continued Phase 5 work — 2026-11-23

**Read-only query optimizations committed; full database behavior not yet certified:**

1. `server/chat/draftBalanceBatchReads.ts` batches company/location-scoped stock quantity lookups, and company-scoped voucher-entry debit/credit lookups for draft IDs. `buildStockTransferDrafts.ts` and `voucherAndStockDrafts.ts` now call the helpers instead of one SQL query per draft line. Missing rows continue to display zero; unit tests are in `server/chat/draftBalanceBatchReads.test.ts`.
2. `server/routes/erp-payroll/loadUpdatedEmployeeBalances.ts` batches post-commit balance reads for bulk bonus, withdrawal and employee deposit responses. It filters to the active company, preserves response order and absent-row zero defaults. Tests are in `server/routes/erp-payroll/loadUpdatedEmployeeBalances.test.ts`.

**Manual review:** 39 additional source-reviewed high-severity candidate IDs were added to `docs/engineering/program-6d-query-classifications.json`, describing bounded retries, fixed-schema reference checks, transaction locks, FIFO, ordered repairs, and company-scoped stock protection. No EXPLAIN evidence or synthetic optimization claims were invented.

**Outstanding:** The initial scanner baseline had 82 potential N+1 findings, including only five matching existing reviewed IDs. The new read-only changes remove six previously flagged read-loop call sites by construction, but the exact remaining count must come from a new scanner run. Potential issues remain in migration verification, inventory rebuilding, edge replay, rental accounting and container costing. This report does NOT certify them as resolved.

**Verification:** `.github/workflows/engineering-phase5.yml` runs isolated mocked regression tests and TypeScript before strict risk classification, so a backlog failure does not hide a code defect. Phase 5 is NOT finished if strict classification, integration tests or disposable-DB measurements are still missing. No production database, migrations, or main merge are touched.
