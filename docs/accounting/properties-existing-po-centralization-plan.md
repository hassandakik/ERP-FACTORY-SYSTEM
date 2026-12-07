# Existing purchase orders → Hassan Properties central purchasing

Status: Phase 1 development only. No production data write, merge, deployment, or accounting conversion is authorized by this branch.

## Business outcome
Properties is the central external purchaser and resells containers to the ERP companies. The default destination is the current ERP owner. Keep the original supplier invoice, original PO identity, physical container identity, full confirmed charges, native currency/rate evidence, stock and actual payments. The operator must explicitly confirm the resale and posting date. The current at-cost importer is the initial pricing model; markup requires a separate explicit pricing/valuation policy before enabling it.

## Existing code and constraints
- `server/services/intercompany/postIntercompanyImportDocuments.ts` creates a new physical container and new source/destination POs. Do not invoke this function or the Excel import endpoint against an existing container.
- `server/services/intercompany/getTradingSetup.ts` is the authority for eligible Properties-to-ERP pairs and trusted company scope.
- `server/services/intercompany/containerDestinationPosting.ts` credits the Properties supplier subledger once, never both that subledger and a separate payable.
- `server/services/intercompany/technicalProfitNetting.ts` eliminates technical at-cost Sales/COGS in Properties. Preserve this invariant and use the central posting engine.
- Existing lifecycle, stock receipt, and linked delete services assume particular provenance and pristine new imports. Historical conversion must not pretend to be a fresh import, use fabricated workbook rows, re-offload a container, or permit physical deletion of historical evidence.

## Phase 1: inventory discovery (read only)
- Expose a paginated, owner/developer-only Properties inventory of purchase orders in active, authorized ERP companies, including already linked and held rows.
- Group execution by canonical container, not independent PO row. A container may have more than one original supplier PO.
- Report supplier, PO amount (historical USD columns), voucher date/amount, original currency, container status, line count, linked-trade evidence and offload evidence.
- An unreceived-review row is only a candidate for deeper review, not eligible to post. A missing receipt is not proof that no inventory or COGS exists.
- Existing supplier payments, advances, opening balances, parent intercompany postings, third-party charges, fiscal closure, native FX and reversals must be investigated before any posting. No per-PO payment balance can be inferred from a supplier's aggregate balance.
- Initial review panel lives on the existing Properties Import PO screen; dedicated navigation, filtering, selection, Excel export and detailed accounting preview follow in Phase 2.

## Phase 2: evidence, mappings and dry-run
For every selected canonical container, freeze the IDs and versions of all POs, original lines, supplier records, purchase and payment vouchers/allocations, stock receipt/movements, freight/charge documents, inventory and historical COGS, posting dates, FX, parent-accounting markers, and any linked trades. Reconcile supplier identity by verified ID mappings, not name. Preserve all source PO numbers; flag collisions rather than guessing.
Separate groups: already linked, OTW/unreceived and unallocated, partially/fully settled, received/offloaded (including goods already sold), canceled/reversed/deleted, split/multiple supplier invoices, non-USD/native rates, legacy parent postings and other exceptions.
Show before/after supplier balances, intercompany pairs, GIT, inventory valuation/quantity, cash/bank, COGS, revenue, net position, and consolidation. Show all proposed vouchers and block any unresolved issue. Group and control totals must be exact. Persist an immutable dry-run fingerprint; re-read it under lock at confirmation.

## Phase 3: atomic conversion of verified unreceived POs
Start with one open, unreceived, unpaid USD container, not all companies.
Reuse original canonical container ID. Create source Properties PO records with original supplier line identity and evidence; preserve destination PO ID and references where legal and safe. Implement a dedicated migration provenance and link format accepted by database constraints and existing read/lifecycle paths. No synthetic external import records. Preserve original vouchers and use balanced append-only adjustments under open-period rules. Ensure legacy original supplier liability is reversed/reclassified once, destination Properties payable credited once, Properties external payable credited once, and Properties intercompany receivable debited once. Existing GIT and quantity unchanged.
Illustrative at-cost case (no prior payment, full USD 10,000 external liability, correct GIT): ERP Dr external supplier 10,000 / Cr Properties supplier 10,000; Properties Dr intercompany receivable 10,000 / Cr verified external supplier 10,000. This is a net accounting illustration; the implementation must use the actual central-engine accounts and preserve document provenance. Do not duplicate GIT, Purchases, supplier balance or cash.
Owner/Developer confirmation with permission in both companies; validated relationship, real supplier mapping, transaction lock, per-container unique provenance, idempotency key, stable fingerprint, closed-period checks, audit, rollback on any error, no fake cash, no silent startup conversion.

## Phase 4: paid and historical transactions
A settled invoice is not a new unpaid external liability. Establish who actually paid whom and how the payment was allocated, preserving actual historic cash/bank vouchers and rate. Build explicitly reviewed non-cash intercompany reclassification or documented legal settlement/novation; do not automatically carry company credits across pairs. For received or sold goods, reconcile stock receipts and movements, local duties/transport, historical inventory and COGS without a new offload or receipt. If ownership cannot safely be migrated, use historical provenance linkage without rewriting stock history. Closed periods require approved open-period correction policy, not backdating. Native FX, third-party charges and markup require exact separate models; block unsupported cases.

## Phase 5: user workflow and lifecycle
Properties → Containers → Transfer Existing POs. Company/supplier/date/status filters, all-authorized selection, grouped checkboxes by container, clear held reasons, Excel evidence export, dry-run, explicit approval, per-company progress/result, retry safely. Link destination to original company by default; other destination only where goods are genuinely unreceived and reassignment is supported. Keep normal future Properties Import PO flow unchanged; add a controlled future purchase-centralization policy only after rollout. Update tracking, container lists, supplier statements, payment mirror and edit/reversal rules. A converted historical trade must never be deleted through the pristine physical-delete path.

## Phase 6: release and rollout
Full tests: access isolation (including forged company IDs), duplicate/canceled/link history, multi-PO grouping, stale data, transaction rollback, concurrent confirmation, exact balances, partial/full payments, native currency, local charges, offloaded/partially sold inventory, period locks, no duplicate GIT or stock, unchanged cash, no accidental physical deletion, report reconciliation, rerun no-op, reversal. Run TypeScript, route/access manifests, i18n, backend/frontend, disposable PostgreSQL rehearsal and compare before/after balance sheets and supplier statements. Backup verified. Release read-only discovery first; activate write feature only after independent review and operator-approved small batch. Expand company by company with signed control totals and reconciliation. Do not merge or execute historical writes simply because the branch exists.

## Implementation ledger
- Phase 1: read-only discovery code, classification tests, and a review panel planned/implemented on this branch; certification pending.
- Phase 2–6: not implemented; no data migration or resale has occurred.
