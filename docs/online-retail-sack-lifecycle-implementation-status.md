# Online Retail sack lifecycle — implementation status and release gates

Status: **incomplete; do not merge or deploy**. The branch now contains:
- Exact cost allocation and typed interfaces.
- External pending sack receipt and draft-content persistence service using the existing stock operation store and central posting engine.
- Pending stock asset registry entry and legacy supplier-import duplicate guard.
- Transaction-owned submission, catalog receipt, inventory reclassification and initial batch metadata.
- Pure range transition planner for offload, transfer, FIFO sale, return and discard, with regression tests.
- Persisted full/partial offload transaction service and internal inventory journal.
- Exact submitted sack coverage validation and company-scoped list/detail stock query services.
- Pending asset inclusion in the shared Retail Net Position read path.
- Optional sack cost mode in the existing supplier spreadsheet reader.
- Factory-scoped immutable posted dispatch bale evidence reader (not a mirrored-payable integration).
- Controlled unopened external sack reversal using original voucher sides and an explicit settlement check.
- Sack-owned voucher generic mutation/reversal protections and regression cases.

The new services are intentionally **not registered as HTTP routes**. They have
not been database-integrated, built, or tested against the application. The
pending receipt service is for external suppliers only and does not yet verify
factory-linked payable identity. Submission deliberately refuses images until
company file validation is integrated, and refuses aggregate costing mismatches.
The movement planner is connected to the offload transaction service, but not to POS or other existing stock writers. Receiving stock must be prevented from sale by all existing stock-write paths before activation. Net Position and spreadsheet source changes remain unverified. Factory counterparty and payable matching, write/read route permissions, submitted sack reversal, POS/stock-writer integration, stock filter UI, profitability, and the complete Sack Management interface remain open. No production data changed.


## Phase 1 focused status

Source mapping and reciprocal physical-bale reservation are now implemented on the
existing operation store. The exact identity test suite passed (2 tests, 0 failures).
See [Phase 1 handoff](./online-retail-sack-lifecycle-phase1.md) for database
acceptance gates. The new database integration test has not run. No additional
phase was started in this focused pass.

## Phase 2 focused status

Sack Management intake UI, exact Factory lookup and reservation, draft history,
discard, and atomic pending confirmation are implemented in source. Eight new
API routes and their manifests are committed. Financial confirmation defaults
to disabled until real database verification. 41 static checks passed; full
typecheck, build, browser and database tests are outstanding. Existing linked
payable reuse and trip-level charge allocation remain unresolved. See
[Phase 2 handoff](./online-retail-sack-lifecycle-phase2.md). No Phase 3 work
was started during this focused pass.

## Phase 3 focused status

Manual item entry, existing supplier spreadsheet append, item editing/removal,
company-owned photos, stable row identity, duplicate and replay protection,
catalog checks, and a saved contents preview are implemented in source.
Two isolated Node tests and 18 static source checks passed. PostgreSQL, browser
and application build verification remain pending. Financial confirmation
remains disabled by default. See [Phase 3 handoff](./online-retail-sack-lifecycle-phase3.md).
No new Phase 4 activation was performed.

## Phase 4 focused status

Exact allocation review, original pending asset/payable evidence validation,
decimal receiving-stock projection, asset-only reclassification, persisted
batch coverage checks and the gated submission UI/API are implemented in source.
Four isolated projection tests and 20 static consistency checks passed.
Full database, build and browser verification remain outstanding. Submission
remains disabled pending later stock-writer protections and accounting
verification. See [Phase 4 handoff](./online-retail-sack-lifecycle-phase4.md).
No Phase 5 work was started during this pass.

## Phase 5 focused status

Location Inventory by Sack, exact source-specific remaining quantity and
original cost, current location and supplier/item/status filters, searchable
sack selector and exhausted history are implemented in source. Five isolated
projection tests and 21 static checks passed. PostgreSQL, build and browser
verification remain outstanding; the later batch-writing integrations are
not activated. See [Phase 5 handoff](./online-retail-sack-lifecycle-phase5.md).
No Phase 6 work was started during this pass.

## Phase 6 focused status

Full, partial and atomic bulk offload, whole-sack review, destination selection,
immutable piece ranges, paired stock movements, cumulative ledger-cent
reclassification, prior journal integrity, exact history and the UI/API
integration are implemented in source. Seven isolated Node tests passed and
29 static assertions passed. PostgreSQL, full build and browser verification
remain outstanding; GitHub Actions failed at startup. Offload is disabled by
default pending full stock-writer protections. The first offload pins its main
destination. See [Phase 6 handoff](./online-retail-sack-lifecycle-phase6.md).
No Phase 7 work was started during this pass.

## Phase 7 focused status

POS checkout and original sack allocation, receiving-stock availability
protection, historical return/cancellation costs, sale-origin display and
known legacy mutation guards are implemented in source. Seven isolated
regression cases and 23 static source assertions passed. Full database,
typecheck and browser tests remain unverified because Actions failed at
startup. Shared variant barcodes use deterministic FIFO, not unique physical
piece identity. Ordinary tracked-stock movement integration and booked-cent
Net Position reconciliation remain outstanding. See
[Phase 7 handoff](./online-retail-sack-lifecycle-phase7.md).
No production activation or Phase 8 work was performed.

## Phase 8 focused status

Phase 8 has started. Booked sack valuation is integrated into the live
inventory sub-ledger/Net Position reader; pending asset reconciliation and
guarded unopened external receipt reversal are implemented in source.
Seven pure regression cases and 19 static source checks passed. Full
PostgreSQL, build and browser verification is blocked by Actions startup
failure. Factory existing-payable adoption, paired settlement and submitted
or offloaded corrections remain outstanding. See
[Phase 8 handoff](./online-retail-sack-lifecycle-phase8.md).
No production activation or Phase 9 work was performed.

## Workflow contract

1. Factory dispatch continues unchanged. A retail receipt references a verified
   dispatched bale and its immutable source company/document/bale identity.
   An external supplier receipt may instead carry its supplier invoice identity.
2. Confirm receipt into Pending: capture supplier, receiving location, physical
   sack reference, transaction currency, rate, cost, and receipt date. Use the
   central posting engine in the same database transaction. Debit pending stock,
   credit supplier once. For an already mirrored factory transaction reuse and
   validate its exact linked payable rather than creating another one. A draft
   before confirmation has no financial effect.
3. Pending contents can be edited or appended manually or via the existing
   supplier spreadsheet parser and catalog preview. Imported line identities are
   immutable; duplicate file replay must be blocked. Confirmation of contents
   uses an expected version and an idempotency key.
4. Allocate the persisted base amount across all physical pieces with
   retailSackCostAllocation.mjs. Store exact allocation and receipt line identity
   (not only product-level average). Freeze the amount and rate at posting.
5. Submit: atomically reclassify pending inventory to receiving location
   inventory, create catalog variants and batches, and write stock movements.
   No second supplier credit. Pending items cannot be sold.
6. Offload: move specified batches/ranges to the configured main location.
   Full, partial and multiple sacks supported. Preserve source sack ID and
   original allocation. If accounts differ, post a balanced internal transfer;
   if they are shared, record stock movement without a redundant GL posting.
7. Sale: use scanned specific item provenance when available, otherwise
   deterministic FIFO. Record allocations on sale lines; restore the original
   allocation on return/cancellation. No cross-company/location consumption.
   Historical untracked inventory remains explicitly untracked, not assigned a
   fabricated sack.
8. Show true batch balances, dates, costs and history in Location Inventory;
   export the same filtered dataset. Sack reporting includes revenue net of
   returns, actual COGS, remaining inventory and adjustments.
9. Reversal: use linked reversal vouchers and compensating movements; prevent
   destructive editing of submitted stock with downstream events. Preserve
   audit evidence and request replay guarantees.

## Existing integration points discovered

- Supplier receipt and payable: server/services/retail/retailSupplierPurchaseService.ts,
  beginRetailSupplierPurchaseOperation.ts and parseRetailSupplierPurchase.ts.
  Existing receipt posts catalog, quantity and payable together. Refactor into
  reusable transaction-level operations; pending confirmation and submission
  must not each call this complete purchase posting.
- Import UI: client/src/pages/retail/useRetailSupplierImportForm.ts and
  useRetailSupplierImportSave.ts. Reuse existing template and validation.
  Current per-request schema limit is 5000 rows; accumulate multiple validated
  uploads without applying that limit to the whole sack.
- Stock: server/services/retail/retailStockLedger.ts currently maintains
  aggregate quantity and weighted-average cost. Introduce persisted batch
  quantities/costs and atomic event allocations; do not treat an aggregate
  row's average as the exact cost of an identified sack.
- Transfers: server/routes/pos/retailTransferWorkflowRoutes.ts supports
  dispatch/receive and in-transit accounting. Extend immediate and deferred
  movements, preserving original batch identity in transit.
- Sale and return: server/services/retail/createRetailSaleInTx.ts and
  retailSaleService.ts. Extend all stock mutation routes, returns, cancellation,
  adjustment, deletion, counts and cost correction, not just the new UI.
- Net Position: server/services/retail/retailNetPositionStock.ts switches
  between live stock subledger and historical ledger balances. Ensure pending
  sacks are included once in both reporting modes and in inventory
  reconciliation/opening logic. Historical ledger dates must not use current
  pending stock.
- Existing receipt filter: client/src/pages/retail/RetailInventoryFilters.tsx
  explicitly reports current stock of matching variants, not remaining sack
  quantities. Do not relabel it as exact stock until the batch integration
  is complete.
- Database migrations, schema manifest, route authorization, audit/write
  declarations, client query invalidation and report cost permissions must be
  integrated using repository conventions.

## Minimum end-to-end release acceptance

- Import $200 sack: pending asset $200 and supplier credit $200; no sellable units.
- Add 150 and 50 pieces: submit 200 pieces at $1; pending asset goes to zero,
  receiving inventory $200; supplier remains credited $200.
- Offload 80 and then 120 pieces: total stock stays 200/$200 and supplier stays
  $200; batch origin survives; replay each request without duplicates.
- Sell 120 at $5: revenue $600, COGS $120, remaining $80, gross profit $480.
  Return one piece: original $1 cost restored, with correct historical refund.
- Pay $200 supplier: payable zero; mirror linked factory settlement only once.
- Two sacks of identical variants with different costs: exact sack filter,
  FIFO/scanned allocation, transfer, partial returns and reversals reconcile.
- $1 across three pieces, multiple uploads above 5000 rows, zero-cost sacks,
  fractional FX conversion, invalid quantities, duplicate physical sack,
  concurrent submit/offload/sale, missing source, and repeated delivery tested.
- Cross-company/location access denied; legacy retail imports and factory
  dispatch unchanged; pending and historic reports agree with vouchers.
- Full migration, backend/frontend regression, accounting and security checks
  pass in disposable environment. No production merge before all gates pass.

## Verification evidence

The isolated movement planner was executed with eight assertions: partial offload,
quantity conservation, immutable input, sale provenance, exact return, receiving
sale rejection, oversell rejection, FIFO and specific selection, and overlapping
range rejection (some assertions cover multiple conditions). All eight passed.
Node regression cases are committed for repeatable execution. The earlier
cost allocation test suite is also committed. Full checkout, dependency
installation, TypeScript checking, repository CI and database tests were not
available in this session. Do not treat the isolated assertions as release
evidence for the transaction services.
