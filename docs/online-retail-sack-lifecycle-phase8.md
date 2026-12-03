# Online Retail sack lifecycle — Phase 8 (first accounting implementation)

**Status: started; booked inventory valuation, pending asset control and
unopened external receipt reversal implemented in source. Full Phase 8 is
not complete. Do not merge or deploy.**

## Implemented

- The shared live Retail stock valuation reads company-owned aggregate inventory,
  submitted sack evidence and offload event evidence in one SQL statement.
  Tracked pieces use their original booked-cent remaining asset value.
  Untracked stock retains the existing weighted-average residual. A fully
  tracked row does not capitalize insignificant projection dust. Material
  mismatches, missing ranges and incomplete offload history fail closed.
- Live Net Position and Retail inventory reconciliation use this shared stock
  reader. Historical Net Position remains based on dated ledger balances.
  Historical pinned inventory accounts are included in the exclusion set,
  preventing a former configured account from being counted twice.
- The existing Retail ledger panel displays exact tracked remaining value,
  booked remaining value and a separate pending-sack asset control. The latter
  compares the expected value of open pending receipts to the actual ledger
  and checks that positive-cost pending receipts have live posting evidence.
  It is a read-only diagnostic, not automatic repair or certification of
  supplier balances. Existing pending inventory remains included separately
  in Net Position, without adding it to submitted stock a second time.
- An unopened external pending receipt can be reversed using the original
  balanced voucher, original currency/rate and exact debit/credit mirror.
  Company and row locks, original posting evidence, status/version, supplier
  ownership, open period and explicit reason/confirmation are checked.
  The source record is retained as reversed, with reversal voucher ID.
  Zero-cost reversal does not create a voucher. No sellable stock is written.
- The reversal path is deliberately conservative: any nonzero supplier opening
  balance or live supplier debit requires manual settlement reconciliation.
  This includes an unrelated debit if it cannot be allocated unambiguously.
  Supplier payments are not automatically refunded or fabricated. The
  original receipt remains unchanged on refusal.
- Reversal is exposed through an active-company, unrestricted Owner/Developer
  accounting route and a guarded Sack Management action. The additional
  RETAIL_SACK_REVERSAL_ENABLED flag defaults to false. Do not turn it on
  until the full accounting and concurrent payment safety tests pass.

## Verification actually performed

Seven regression test bodies were executed against the exact committed pure
modules using a JavaScript harness with equivalent equality and exception
assertions (not a full Node or Vitest run). Initial results found a display
scale error in trackedBookedValue; fixed and rerun: **7 passed, 0 failed**.

- tests/retail-sack-book-value.node.test.mjs
  Git blob 1968f74d08a7cbc32fb270972e6bedb52571ed7f
- server/services/retail/retailSackBookValue.mjs
  Git blob 6292e23547ea8455837dcfb90b21ce25e13c269a

Cases cover ordinary inventory unchanged, $200 receipt/partial offload,
fractional-cent remaining stock ($0.34 booked versus $0.333333 exact),
sold stock exclusion, restoration of original booked cents, mixed stock
without duplication, invalid history and material quantity/cost mismatches.

19 static source and route manifest checks passed (2,567 routes). The tests
above do not establish full database, accounting, UI or concurrent-write
correctness. GitHub Actions run 47197084280 completed with startup_failure
and zero jobs.

Committed but not executed:
- tests/retail-sack-accounting-db.test.ts: original pending asset and supplier
  credit, exact reversal link, retry, opening balance refusal and zero cost.
- Extended tests/retail-sack-pos-lifecycle-db.test.ts: actual ledger and booked
  remaining stock reconcile after returning the middle piece of a $1 sack.

## Phase 8 work still required

1. Source-bound adoption/reclassification of an existing Factory-linked
   supplier payable, including proof that the original physical bale and
   liability are the same receipt. Never infer equivalence from amounts or
   party names. Preserve the existing conservative refusal until proven.
2. Factory trip charge and discount allocation, complete paired
   receivable/payable reconciliation, and verified paired payment/settlement
   and reversal behavior across both companies.
3. Controlled submitted/offloaded sack corrections and reversals, batch-aware
   ordinary transfers, counts and adjustments, plus review of every stock
   and voucher mutation path. Do not remove the fail-closed legacy guards
   prematurely.
4. Exact booked valuation of mixed tracked/untracked residuals across many
   transactions, per-location accounting reconciliation and comprehensive
   concurrency/payment allocation checks. The new company-wide valuation
   does not alone certify each supplier or location ledger.
5. Run the complete repository typecheck/build, PostgreSQL rollback-only
   fixtures, existing Net Position/retail regressions and browser tests.
   Resolve any defects before activation; do not use production for tests.

No production data, account balances, configuration, feature flags or
deployment were changed. The previous confirmation, submission and offload
flags remain off by default. Phase 9 has not been started.
