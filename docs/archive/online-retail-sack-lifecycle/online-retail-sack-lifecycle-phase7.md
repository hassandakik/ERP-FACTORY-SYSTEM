# Online Retail sack lifecycle — Phase 7

**Status: POS source implementation committed; full integration and accounting
verification pending. Do not merge or deploy.**

## Implemented on the feature branch

- POS checkout consumes available tracked pieces in FIFO order by original
  sack receipt ID, row identity and piece offset. The shared existing variant
  barcode identifies the product, not a unique physical piece. This is a
  deterministic allocation policy, not proof that a uniquely tagged item
  was scanned. Tracked stock is consumed before the explicitly untracked
  legacy residual; historical stock is not assigned fabricated sack identities.
- The allocation records immutable sack references, original ranges, exact
  costs and booked cents on the sale stock movement in the same transaction.
  Sale COGS uses the booked cost allocation; zero-cost sacks retain zero cost.
  The sale line retains its six-decimal average cost snapshot for compatibility.
- Receiving-only pieces are excluded from POS catalog availability and barcode
  lookups and cannot be sold through checkout, even with negative-stock
  permission. Whole-piece quantities are required on tracked rows.
- Returns and cancellation restore the original allocated ranges and booked
  cost. Damaged/non-restocked returns retain original provenance and do not
  add available stock or reverse that COGS. The original sale journal is
  checked before restoring tracked pieces. Exchange uses the existing sale
  and return services.
- Stable ledger cents are derived from original offload ranges and cumulative
  rounding. A one-dollar sack split across three pieces carries 0.33, 0.34,
  0.33 in original booked costs. Returns reverse the assigned cents instead
  of rounding the current catalog average.
- POS sale and return history shows original sack identity and quantity, not
  private purchase costs. Sack inventory and relevant cached queries refresh
  after POS changes.
- Known legacy stock-edit, import and voucher correction paths have safeguards
  to refuse incompatible modifications to live tracked stock. The explicit
  batch-aware setter is used by sack submission, offload, sale and return.
  These safeguards are not a completed batch-aware implementation of
  every ordinary transfer, count, adjustment or correction workflow.

## Verification evidence

Seven committed regression test cases were executed against the exact
committed pure module using a JavaScript harness with equivalent equality,
deep-equality and exception assertions: **7 passed, 0 failed**. This was
not a full Node test-runner or repository test-suite execution.

- Module: server/services/retail/retail-sack-custody/retailSackPosAllocation.mjs
  Git blob 7f400569cdbdf5c3b88417508f5d10119bba366f
- Tests: tests/retail-sack-pos-allocation.node.test.mjs
  Git blob 25f1a63b60c5d0619eea5e83ef738d318bcb7e49

Cases cover FIFO mixed-cost sacks, receiving-stock refusal, mixed tracked
and legacy stock, historical partial returns, damage, range conservation,
zero-cost pieces and fractional-cent COGS. Eight earlier direct assertions
also passed during planner construction. Twenty-three static source
checks passed against the committed integration files.

Committed but not executed: tests/retail-sack-pos-lifecycle-db.test.ts.
Its rollback-only fixtures cover the original 200-piece/$200 receipt,
120-piece POS sale, refund/damage/cancellation, two different-cost sacks
sharing a barcode, retry, receiving-stock refusal and fractional cents.
GitHub Actions run 47194858600 ended in startup_failure with no jobs.

## Remaining gates and decisions

Full database, TypeScript build, browser and regression verification
remain outstanding. The current exact six-decimal piece cost and
two-decimal booked cost may differ by a cent in a remaining inventory
subset: e.g. the middle piece of a one-dollar sack has exact cost
0.333333 but booked cost 0.34. Phase 8 must reconcile Net Position and
inventory reporting to the booked/exact valuation basis without drift;
Phase 9 must consume the original allocation evidence rather than the
rounded sale-line average for sack profitability. Ordinary tracked-stock
transfers, counts, adjustments, all correction/deletion paths and
concurrent mutation safety still need comprehensive integration and tests.

Do not enable the existing financial confirmation, submission or offload
flags. No production changes were made. Phase 8 has not been started.
