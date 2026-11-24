# Universal Excel Report Builder — Phase 4 data source engine

Date: 2026-11-24. Feature branch only; no production deployment or database writes.

Implemented the shared validated source request/result contracts, fixed source catalog, canonical ledger balance adapter, bounded operational record readers, and server-owned authorization boundary. All reads run in a repeatable-read, read-only transaction, limited to explicitly authorized companies. No raw SQL from templates, no arbitrary table names, no write-side route calls, no tracking refresh. The source permission callback is mandatory and must be supplied by a trusted future route/worker using the actual permission evaluator, including field and account restrictions. The engine rejects unscoped, maintenance and pinned writable contexts. No route or schedule exposes the engine yet.

## Implemented sources

Canonical posted account balances (seven existing party kinds), posted voucher lines, ERP-owned containers, Factory-owned containers, supplier-partner containers/prepayments/offloads, transporter due-date overrides and stored allocations, retail completed sale records, property contracts/posted payments, stock item master and factory bale records. Monetary values are decimal strings; no conversion, no guessing missing values and no invented zero. Raw operational values are explicitly labelled and are not canonical financial summaries. Distinct record selections per company are supported and must exist; legitimate empty datasets remain distinguishable from missing mappings. A row budget overflow fails rather than truncating output. Current-state sources reject historical date requests; dated sources use explicit as-of dates and do not promise historical knowledge reconstruction.

## Handoff / limits

- Phase 5: shared report-wide snapshot, read transaction lifecycle, time and date cutoff semantics, cross-source budget/cancellation, immutable provenance. Current implementation only guarantees a single source read transaction.
- Phase 11–13: account picker, mixed-account-kind group composition, saved groups, native currencies, dated FX, intercompany elimination and linked-account checks. Balance adapter intentionally uses canonical posted USD only; linked customer GL without an independent row fails closed.
- Phase 14–15: full GIT destination projection and cost parity, canonical duty allocation and transporter statements, all actual payment records, offload counts, production and inventory reconciliation, project statements. Stored raw allocations, container amounts, bale records and stock item masters do not claim those semantics. Extend the source catalog only after source-specific authorization and canonical calculation review. Additional modes use authorized sources; not all domain reports are implemented.
- Phase 22: integrate effective permissions, principal reauthorization, field-level and location/account access. The current mandatory grant contract is not itself an end-user permission implementation.
- Phase 24: private workbook-specific mappings, live reconciliation and missing source decisions.
- Phase 25–26: full CI, PostgreSQL fixtures, TypeScript, lint/build, security and deployment gates. User requested consolidated CI certification at final phase. Regression tests are committed but not executed here. Never merge or deploy before successful gates.

Phase 4 core source engine implemented; full domain adapters, permission integration and executable certification remain later work. No confidential workbook or company-specific mappings committed.
