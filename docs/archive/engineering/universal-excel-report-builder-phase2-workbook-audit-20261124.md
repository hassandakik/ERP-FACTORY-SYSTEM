# Universal Excel Report Builder — Phase 2 workbook audit

Date: 2026-11-24. Architecture baseline: `46adf4618e03604cf729866ebf1d869dc29d99f2`.
Status: workbook structure and source-code candidate mapping audit completed; live binding and reconciliation remain unverified.

This public-repository record intentionally omits customer workbook names, worksheet names, company/account/agent names, data, identifiers, exact contractual rates, raw formulas, workbook hashes and source assets. Detailed per-cell inventory and worksheet mapping were delivered privately outside Git. Never place uploaded business workbooks or their unredacted inventories into source control.

## Generic report contracts derived from the audit

| Component | Required capabilities | Candidate source inspected |
|---|---|---|
| Container detail and grouped summaries | Stable physical container ID, owner/destination scope, selected amount basis, ETA, transport/plate/location/border, deadline, agent/duty, documentation, freight and safe carrier link. Counts and fee summaries independent. | server/storage/containers-store/containers.ts; server/services/containers/enrichContainerListOffloadingCost.ts; shared/schema/containers.ts; shared/schema/sp.ts |
| Multi-section goods-in-transit | Multiple independent vertical and horizontal bands, grouped destinations/companies, linked container fields, prepaid amounts, agent cost subsets, auxiliary lists and reconciliation counts. | server/routes/git/gitReportRoutes.ts; server/routes/git/buildAgentsForCompanyStep1.ts; shared/schema/sp.ts; shared/schema/runtime/agents.ts |
| Financial analysis | Independently defined account groups, cash/bank subtotals, specific payable subsets, full versus current balances, signed differences and cross-sheet metrics. Manual inputs only where explicitly approved. | server/services/accounting/balances/ledgerBalanceEngine.ts; server/routes/accounts/all.ts; server/services/accounting/monetary-fx/monetaryFxValuationService.ts |
| Tracking and historical counts | Dynamic year/month buckets, distinct offload count, stored tracking fields, cost basis, licence/duty breakdown and totals. | shared/schema/factory/suppliers-containers.ts; shared/schema/sp.ts; server/storage/containers-store/containers.ts |
| Agent duty payments | One obligation to many payments, group merged rows, allocated versus actual payment distinction, signed balances and agent/status joins. | server/routes/git/_helpersBuildAgentsForCompany.ts; server/routes/git/buildAgentsForCompanyStep1.ts; shared/schema/runtime/agents.ts |
| Transporter statements | Chronological entries, debit/credit, opening/current/full balances, plate/container linkage, due dates, individually classified extra charges. | server/routes/registerTransporterStatementRoutesPart3.ts; shared/schema/runtime/agents.ts; canonical ledger service |
| Other statements | Linked container/offload dates, explicit commission records, separate transaction types. | server/routes/accounts/accountStatementRoutes.ts; canonical ledger service |
| Project statements | Versioned project budget/opening figure, posted payments, signed running balances, optional period targets and auxiliary manual calculations. | Canonical ledger service; project-specific budget fields not confirmed, use mapped manual input until verified. |

All candidate sources are source-code observations, not evidence of production records or exact user-approved account mappings. Do not call allocation rebuild POST routes or tracking persistence writers during report generation. Read-only APIs or extracted canonical read services must preserve company access, existing ledger behavior, FX provenance and snapshot cutoff.

## Layout and formula contracts

- Preserve original theme, fixed style references, number formats, borders, wrapping, row/column dimensions, merges, panes and print settings where supported. Validate retained-workbook round trips against private fixtures; use synthetic public fixtures only.
- Conditional formatting may have disjoint and full-column ranges. Rebase to generated regions, avoid enumerating a million empty rows, and preserve rule precedence. Inspect differential styles and resolve theme/indexed colors correctly.
- Independently expanding bands require collision detection and stable section anchors. Never use a static maximum row or fixed closing-balance cell as the data contract.
- Shared formula groups, legacy indirect and full-column references, lookup functions, date-relative functions, newer LET/SWITCH functions, hyperlinks and aggregation must be classified for safe evaluation or replacement. Compute supported financial values on the server, export compatible formulas/caches, reject unsupported required constructs.
- Replace lookup-by-display-string with stable scoped IDs. Handle duplicates and unmatched references explicitly. A genuine zero, valid empty dataset and missing value are different.
- Imported historical literals and text notes are not automatically reusable template data. Categorize static labels, system bindings, computed fields, versioned manual inputs and legacy unconfirmed values separately.
- Preserve per-section sign conventions and subtotal scope; do not simplify distinct current/full, subset/all or old/new balances into one generic closing balance. Do not treat report-only values as ledger entries.
- Hidden worksheets and chart parts are excluded by default; remove excluded data, chart caches and dangling names/references. Cached formula errors in the source are not acceptable output. Required unresolved mappings block publish and automatic delivery.

## Phase 2 deliverables and verification

- Exact original workbook opened and audited at OOXML level, including all visible and hidden tabs, sheet ranges, cell addresses/types/style IDs, explicit and shared-formula descriptors, cached error locations, conditional-format definitions, merge ranges, dimensions, and original style/theme definitions.
- Private worksheet-by-worksheet mapping specification and machine-readable workbook inventory delivered outside Git. Inventory excludes numeric and cached formula values, but labels/formulas remain sensitive.
- Source-level mapping candidates checked against actual repository files at the architecture baseline. No raw workbook, historical rows or company/account IDs committed.
- Outstanding before publishing: resolve selected company/account/agent IDs with authorization; approve amount/currency and balance-sign definitions; confirm actual versus allocated payment records; validate project opening/target rules and missing document fields. No live data was queried or reconciled.
- Future verification: structural round-trip fixture, independent table growth, recalculation and cached value tests, hidden-data exclusion, canonical accounting and currency parity, no-write checks and permission tests.
- Phase 2 is documentation-only. No database writes, schema migration, production deployment, WhatsApp delivery or CI test execution claimed.

## Roadmap

Phase 1: source architecture audit recorded.
Phase 2: workbook structure and candidate mapping audit recorded; live bindings remain a later publishing gate.
Phase 3: additive database foundation and private artifact metadata, using the numbered migration contract.
Phases 4–26: not started.
