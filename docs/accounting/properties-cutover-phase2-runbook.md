# Phase 2 — supplier centralization audit

## Implementation
Use Properties → Import PO → Review existing POs → select Hadi LSHI → Phase 2 historical audit. Developer-only because historical supplier entries can be posted in any authorized company, even inactive ones. The API obtains company IDs itself, requires coverage, and performs evidence collection in one PostgreSQL REPEATABLE READ, READ ONLY transaction. The first API returns a SHA-256-bound JSON snapshot. The mapping-preview endpoint recaptures the same scope/date and refuses changed evidence. It validates explicit supplier mappings (merge/create/hold) and exact signed projected totals. The downloaded baseline and preview are evidence, not authorization; do not treat a client file or hash as a persisted server approval. No accounting or configuration changes are performed.

## Evidence
Supplier master identity/opening side/native opening, complete original voucher lines with currency/rate, optional/deleted/reversal records, PO groups and stock IDs, freight invoices/payments and offload evidence, existing intercompany trades/receipts/payments/allocations, durable parent-journal posting identity, global and explicit parent topology, related credit account candidates and opening balances, canonical ledger balances, P&L ledger movements, current inventory by item/location and relevant canonical stock movements. Supplier balances are recomputed by posting company using supplier attribution priority and historical base amounts. Future-dated rows and closed periods are explicitly held. Group supplier totals and proposed mapping projections are exact; the preview does not deduplicate automatically.

## Required manual and test gates
- Verify all real source supplier identities and existing Properties supplier IDs against original evidence. Name/code/tax ID suggestions are not a decision. Hold internal Properties supplier and deleted master exceptions, resolve with accountant.
- Reconcile legacy parent journals with no durable marker and review multi-party journal, shared creditor, third-party freight and payment allocations. Do not use aggregate supplier balance to infer a PO payment.
- Compare snapshot financial controls with the canonical ERP Net Position and consolidation reports (report-engine reconciliation is a separate gate; the snapshot includes ledger/P&L/stock inputs, not a certified report replay). Snapshot current stock is not a historical stock reconstruction.
- Verify source/target balances and all cash/stock/COGS invariants on a disposable restored database. Confirm an approved cutover date and verified backup. The signed external supplier total may not change except independently authorized duplicate correction.
- Run TypeScript check, formatting, route/access manifest tests, HTTP tenant isolation, backend/DB fixture and UI regression. GitHub Actions returned startup_failure on commit 294451c2; no test suite was executed by that run. Do not claim certification or execute the later migration.
- Current protective evidence caps fail closed (50,000 rows per evidence set; group maximum 80 companies; source/target supplier IDs maximum 4,000). If real data exceeds them, implement partitioned immutable capture before proceeding, not truncation.

## Release status
Draft PR only. Audit code is not deployed. No production records, parent setting, opening balance, journal or PO has changed. The real Hadi LSHI audit has not been executed. Phase 2 is not certified until the complete accounting evidence and test gates above pass.
