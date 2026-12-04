# Online Retail sack lifecycle — Phase 8 accounting checkpoint

**Status: in progress. Booked inventory valuation, pending asset control,
external receipt reversal before offload, and original journal safeguards
are implemented in source. Full Phase 8 is not complete. Do not merge or deploy.**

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

## Continuation checkpoint (2026-12-04)

Implemented on the same draft branch:

- Factory confirmation refuses unallocated supplier opening balances and
  draft currency/rate that differ from the frozen USD dispatch. The existing
  credit exclusion requires a company-owned reservation, source fingerprint,
  matching supplier, original receipt voucher identity and posting request.
  This is a conservative guard, not adoption of a legacy payable.
- Immutable original pending-asset/supplier-credit evidence is now checked
  after submission too, before offload and tracked POS cost/return handling.
- External submitted receipts that have never been offloaded may be reversed
  in one transaction only with explicit stock-removal confirmation. The
  original receiving ranges are removed using exact allocated value, other
  receipts remain untouched, the submission journal and original supplier
  journal are mirrored, and original metadata/history is retained. Existing
  supplier settlement/opening balance/closed-period refusals remain. A
  partially offloaded, sold or Factory-linked sack is still refused.
- The gated Sack Management action provides the extra confirmation and shows
  the submission reversal voucher; the new journal number is protected from
  generic mutation. Related inventory, catalog and accounting caches are
  invalidated on success.

New regression fixtures were committed for opening balance/currency refusal,
missing original receipt before offload, exact submitted cancellation with
mixed stock, idempotent replay, partial-offload refusal and ownership of
the submission reversal journal. These database tests have **not** run.
At code head fb9a6ebe7e92b2eb5d71fa49ea6598b553a172dd the push workflow
47292539350 returned startup_failure; no pull-request workflow run was
returned. No full build/typecheck/database/browser certification is claimed.
The activation flags remain off. No production writes or deployment.

## Further continuation — Factory allocation and reconciliation (2026-12-04)

- Added deterministic exact-cent allocation of frozen USD billable trip
  charges by goods value (equal weights for a completely zero-goods trip)
  and discounts by gross value after charges. Cumulative integer-cent
  differences in ascending physical bale ID order guarantee that all
  per-bale payables sum to the exact original Factory customer receivable.
  Internal Factory expenses are excluded; invalid, non-USD, duplicate or
  inconsistent frozen evidence is rejected. This allocation policy is a
  proposed implementation default, shown to the operator before reservation.
- The lookup shows goods, allocated charge, discount and total payable. A
  charged sack requires a reviewed payable; the source is recomputed under
  the posted trip locks and the allocated cost is bound to both reciprocal
  claims and the receipt. Uncharged historical claims retain their original
  cost; a changed charged claim is refused, not silently migrated.
- The actual original Factory receivable and clearing journal are checked
  against frozen source totals, including live original voucher and no
  reversal evidence. Both companies require explicit unrestricted
  administrative membership.
- Added an internal read-only trip reconciliation service which verifies
  frozen bale identities, reciprocal claims, exact allocations and original
  Retail receipt journals. It separates confirmed receipts from reserved and
  unreserved bales, and reports the unreceived value. This is a gross
  receipt reconciliation only. It exposes supplier gross credits, debits
  and opening balance separately and explicitly does not certify settlement.
  The service is not yet exposed as a new UI/HTTP endpoint.
- Extended the rollback-only database fixture for real charged and uncharged
  Factory dispatch posting, review refusal, Retail receipt posting and trip
  reconciliation before/after confirmation. These DB fixtures are unrun.

Executed the five committed pure allocation test bodies using the
JavaScript assertion harness: **5 passed, 0 failed**, including 10,000
deterministic generated trips preserving every cent and order independence.
Module blob ecd297f29800e54559588dddb990ad614e50311f; test blob
31b31a4b571b670883adc3f0f30d02a4f5864da6. This is not a Node/Vitest suite,
typecheck, or database test. At head 8d988aac286416cbdaceb8ff230975763389c87e,
push workflow 47293591326 had startup_failure; no PR workflow returned.
No deployment, configuration changes or production accounting writes.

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
2. Finish the paired receivable/payable and settlement workflow: source-bound
   charge/discount allocation and gross trip-receipt reconciliation now
   exist in source, but need DB validation and an accessible reconciliation
   UI. Order-level charges outside the trip, historical/adopted payables,
   and mirrored payment/allocation/reversal remain unresolved.
3. Controlled reversals after offload or sale, coordinated Factory-linked
   reversal, batch-aware ordinary transfers, counts and adjustments, plus review of every stock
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
