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
