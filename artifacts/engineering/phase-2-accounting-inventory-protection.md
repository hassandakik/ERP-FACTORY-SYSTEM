# Phase 2 — Accounting and Inventory Behavior Protection

**Branch:** `audit/phase-1-engineering-baseline-20261123`
**Scope:** add safety characterization before refactors; no posting, stock, account, database, permission, or production-behavior changes.
**Source baseline:** `154374e9ccc23f5fe4e815f86a8bcf9c4647ef07`.

## Existing positive and failure-path tests verified by reading source

| Risk / workflow | Existing evidence | What it asserts | Coverage boundary |
|---|---|---|---|
| Central voucher validation | `tests/central-posting-engine.test.ts` | Balanced decimal entries, target shape, declared total, no unbalanced posting | Unit level, no database |
| Accounting duplicate requests | `tests/central-posting-idempotency.test.ts` | Concurrent same-key requests create one voucher, matching fingerprint, conflicting payload refused | PostgreSQL integration |
| Exact accounting reversal | `tests/accounting-cancel-reverse-phase8.test.ts` | Debit/credit legs swapped, net zero per account, one audit deletion, replay without duplicate | API + PostgreSQL |
| Stock races and retries | `tests/canonical-stock-movement-concurrency.test.ts` | Concurrent same-key transfer yields one stock effect, unique marker | PostgreSQL integration |
| Factory dispatch financial posting | `tests/factory-dispatch-trip-posting-db.test.ts` | Customer/clearing entries, billable charges, internal expense vouchers, replay, reversal, refusal paths | Transaction-scoped PostgreSQL fixture |
| Voucher posting adapter | `server/services/accounting/voucherPostingService.test.ts` | Source metadata and batch insertion, wrapper transaction, malformed identity refuses insert | Unit/mocked persistence |

These are **evidence of test implementation**, not claims that the tests are currently green, or that every production route uses these central services.

## Phase 2 changes

Extended `tests/central-posting-engine.test.ts` with rejection contracts for:

- Invalid money: negative, zero-side, malformed text, nonfinite, simultaneous debit and credit;
- Missing idempotency/source identity;
- Invalid company identifiers;
- Too few journal legs or all-zero journal;
- Invalid declared voucher totals.

Changes are tests only; no business rules changed.

## Required proof before 'complete'

1. Targeted unit test: `npx --no-install vitest run tests/central-posting-engine.test.ts`; a dedicated `.github/workflows/phase-2-behavior-protection.yml` job has been added for reproducible GitHub Actions execution.
2. Database-backed tests above, on disposable PostgreSQL with migrations: `tests/central-posting-idempotency.test.ts`, `tests/canonical-stock-movement-concurrency.test.ts`, `tests/accounting-cancel-reverse-phase8.test.ts`, `tests/factory-dispatch-trip-posting-db.test.ts`;
3. Confirm Phase 1 baseline CI and ordinary PR checks on the **latest** commit;
4. Record actual statuses and fix test-only regressions on this same branch;
5. Confirm diff excludes application money/stock code and SQL migrations.

## Remaining protection gaps to inventory in future focused work

- Import/Excel entry to posted voucher end-to-end with conflicting idempotency/retry payloads;
- Multicompany sale, return, transfer, and offload with cross-company sentinels;
- Factory production through dispatch, invoice and credit-note accounting lifecycle;
- Intercompany PO, mirrored voucher, invoice, cash settlement and deletion across both companies;
- Rental scheduling, payment posting, date correction and year-close handling;
- FX rate confirmation, historical cost and revaluation across USD/EUR and other currencies;
- Test of actual same-service money + stock atomic rollback on failure at each transaction step.

**Safety:** Existing tests contain examples but the entire listed workflow matrix has not been certified from this test-only change. Do not use a passing isolated test to claim full accounting/ERP correctness. Leave `main` unchanged.

## Verification status — 2026-11-23

The initial added zero-sided fixture was corrected to actually exercise the engine's zero-debit/zero-credit validation path. The expected error-code expression for declared totals was simplified. Both edits are **test-only**.

At the time of this update, latest-commit CI was still pending or queued; previous green checks on older commits do **not** certify the new tests. The dedicated Phase 2 unit workflow has been committed, but its result is not yet verified. Database-backed suites require a disposable PostgreSQL instance with the correct migrations and must not be pointed at production. **Phase 2 completion is blocked until the relevant jobs actually pass.**

## Latest-SHA evidence update — 2026-11-23 21:29 Beirut time

**Observed head:** `990b9e36dffb3f9641c949522970a979347293cf`. Draft PR #3418 remains unmerged. No production database or application behavior changes were made by this review.

- **PASS:** Phase 2 Behavior Protection run [45234233815](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45234233815), exact head `990b9e36dffb3f9641c949522970a979347293cf`. The `central-posting-unit` job succeeded, including dependency installation and `npx --no-install vitest run tests/central-posting-engine.test.ts`. This proves the new negative validation and mocked replay tests passed.
- **PASS:** Phase 1 Baseline run 45234233354, Phase 3 run 45234233211, Phase 4 run 45234233570, Phase 6 gate-test run 45234233131, E2E run 45234233153, Security run 45234233128, Nightly run 45234233260, Phase Contracts run 45234233181, Native Builds run 45234233540 on this SHA.
- **NOT YET VERIFIED:** PR Checks run 45234233340 was still in progress.
- **SEPARATE FAILURE:** Phase 5 Database Safety run 45234233511 failed on this SHA; it is not a Phase 2 unit failure, but blocks full PR/release certification.
- **MISSING REQUIRED EVIDENCE:** `tests/central-posting-idempotency.test.ts`, `tests/accounting-cancel-reverse-phase8.test.ts`, `tests/canonical-stock-movement-concurrency.test.ts`, and `tests/factory-dispatch-trip-posting-db.test.ts` were reviewed as implemented PostgreSQL integration suites, but the dedicated Phase 2 workflow currently runs **only** the central posting unit test. No successful disposable-PostgreSQL run of all four suites at this exact SHA was established. Their source uses real database transactions, setup/cleanup, and in one case rollback-only fixtures. Do not execute them against a production database or infer green from source inspection.

**Decision: Phase 2 unit coverage contract PASSED, full Phase 2 behavior-protection certification BLOCKED** pending an isolated migrated database and successful four-suite integration execution. No speculative changes to accounting/stock logic or test expectations were made merely to force a green result. Keep the PR draft.


## Phase 2 final targeted verification — 2026-11-24

**Exact verified commit:** `bcc16f22e24b85ac3fab253410c9bee670e69f55`. PR #3418 was draft and unmerged at inspection. This section supersedes the earlier pending database-integration status above.

- **PASS:** [Phase 2 Behavior Protection run 45261449739](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45261449739), exact SHA; central-posting validation/negative-path unit suite.
- **PASS:** [Phase 2 Disposable PostgreSQL Contracts run 45261449405](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45261449405), exact SHA. The job successfully installed locked dependencies, built the application for migration boot, applied migrations **to disposable PostgreSQL only**, then completed both `Execute accounting idempotency and reversal contracts` and `Execute canonical stock concurrency and dispatch posting contracts`. All listed steps and job conclusion are success. The earlier run 45261440168 at the same SHA also succeeded.
- **PASS:** [Phase 1 Baseline run 45261449534](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45261449534), exact SHA.
- **SEPARATE PR FAILURES:** [PR Checks run 45261449702](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45261449702) failed in Lint / Format, Repository Audits (Script inventory), and Backend / Database Tests shards 4/8, 7/8 and 8/8. This means the **full PR is not green**, and these failures require independent triage; do not describe Phase 2's targeted pass as full repository certification.
- **SEPARATE PHASE FAILURE:** [Engineering Phase 5 run 45261449691](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45261449691) failed. Phase 5 is not certified.

**Phase 2 targeted behavior-protection contract: COMPLETE at the above SHA.** All requested focused unit and disposable-database suites passed. No production database was used by the Phase 2 workflows; no accounting/stock production code change was required for Phase 2. Existing untested business lifecycle gaps listed above remain limitations, not assertions of total ERP correctness. Any subsequent commit requires a fresh exact-SHA run to preserve this certification. Keep the audit PR draft and `main` untouched.
