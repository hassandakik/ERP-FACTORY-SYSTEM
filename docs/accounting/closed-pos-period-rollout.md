# Closed-period POS correction rollout

## Accounting policy
Do not post an entry merely to make a management Net Position baseline zero.
Lubumbashi's Dec 8 2026 management snapshot is a reporting origin, not a fiscal close.
A date-range report starting Dec 9 measures changes since that opening.
Do not call the fiscal closing writer to activate a management-only lock.

## This branch (first phase)
Explicit, versioned, online price-only adjustments for ordinary USD ERP sales
already covered by an actual closed period. Preserve original voucher, sales
lines, COGS and physical inventory. Post signed revenue/payment differences
in a new current-period voucher, link to the original through a deterministic
posting request, and audit it transactionally. Refuse unsupported corrections.
No company is locked, reopened, or financially adjusted by deployment alone.

## Mandatory release gates
- Confirm TypeScript and isolated real PostgreSQL integration tests pass.
- Verify positive and negative corrections in Sales Report, Daybook,
  account statements, Net Position and every Excel export. In particular,
  a negative correction's debit/credit header total is a magnitude and must
  not be treated as positive sales revenue by any report.
- Verify credit and cash settlement treatment, tenant access, stale editor
  revisions, and all deletion, reversal, optional and direct stock routes.
- No production activation until the following phases are reviewed.

## Remaining phases
1. Separate, audited, database-enforced management posting lock and immutable
   baseline snapshot, without a retained-earnings journal; guard current and
   effective dates, original stock documents, openings, and scheduled writers.
   Reuse the existing per-company lock serialization. Test forward movement,
   authorized reopen, concurrency, database guards and recovery on a restored DB.
2. Dated stock-aware corrections for quantity, item substitution, returns,
   cancellation and stock costing. Preserve the original booking and issue/
   return exactly once on the new date using the existing valuation engine.
3. Payment reclassification, expenses, salary and container/offload corrections.
   Respect paired companies, supplier/payroll subledgers and inventory cost
   basis; never use a balancing plug or disable closed-period guards.
4. Compare original and post-correction historical snapshots, live Net Position,
   sales profit, all exports and ledger movements. Run before/after reconciliation
   for Lubumbashi and all ERP companies. Activate the management lock through
   Dec 8 only after these tests pass and the actual baseline is verified.
