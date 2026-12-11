# Operational unification — Phase 2 evidence and release gates

Date: 2026-11-23  
Branch: `feature/unification-phase1-security-parity-20261123`  
Status: **In progress, not certified.** This document records direct source findings; it does not assert production behavior or database reconciliation.

## Confirmed shared entry points

| Operation | Existing canonical source | Preservation rule |
|---|---|---|
| ERP stock transfer and offline LAN replay | `server/services/inventory/createStockTransfer.ts` | Both paths call the same transactional transfer creator, including voucher, stock lines and idempotency evidence. Preserve numbering and the existing optional/negative-stock policy. |
| Canonical inventory movement | `server/services/inventory/stockMovementIntegrityService.ts` | Retain company-scope assertion, ownership validation, balance locking, append-only movement, replay key and audit, all on the caller transaction. |
| ERP container offload | `server/services/containers/offload-lifecycle/execute.ts` | Keep offload, charge posting, valuation and transactional callback together. Never make a parallel new posting engine. |
| Factory raw-stock container receipts | `server/routes/factory/raw-stock/rawStockOffloadRoutesTx.ts` | First receipt may post financial entries. A continuation changes physical stock without repeating financial charges and retains its first locked rate. |
| Factory trip dispatch | PR #3338 and `shared/schema/factory/dispatch-financials.ts` | Reconcile the unified PR before changing dispatch; preserve trip finalized vouchers, snapshot and invoice linkage. |
| Stock adjustment reconciliation | `server/services/accounting/convergence/convergenceReconciliation.ts` | Preserve adjustment history and source evidence; report discrepancies instead of silently repairing historical vouchers. |

## Implemented on this branch

- Canonical movement validation refuses any unknown runtime operation type with `STOCK_MOVEMENT_KIND_INVALID` instead of falling through to reversal handling.
- Added a regression test for the invalid-kind refusal.

## Remaining required work before Phase 2 can be called done

1. Trace *every* stock mutation writer (ERP, Factory, POS, Retail, Supplier Partner, Properties and offline replay) to authoritative movement/valuation evidence; classify intentional specialized implementations.
2. Verify transaction boundaries, exact replay identities and concurrent retries across create, edit, void, reversal, transfer, offload and dispatch reopen.
3. Verify physical scan counts against dispatch-trip bale snapshots and invoice totals, including a closed trip reopened for correction. Ensure retries cannot post duplicates.
4. Verify container status, Tracking, Daybook and accounting links for first offload, subsequent receipt, reversal, intercompany mirror and deletion.
5. Verify all stock adjustments retain quantity, cost and historical date semantics and expose complete audit evidence.
6. Run representative real-database transactional tests, API/browser workflows and performance tests on isolated test data; no production data mutations.
7. Run all project typecheck, lint, build, security, tests and CI; independently inspect failures and certify the final exact branch SHA.

## Non-negotiable boundaries

- No mass rewrite of inventory posting or cost calculation.
- No historical production migration, reconciliation repair, voucher replacement, or automatic backfill.
- No changes to current freight, FX, accounting, supplier/customer balance, dispatch-trip, or approval semantics without owner-reviewed evidence.
- No merge or Render deploy before all release gates pass.
