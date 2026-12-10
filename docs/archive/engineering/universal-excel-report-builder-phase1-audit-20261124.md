# Universal Excel Report Builder — Phase 1 source architecture audit

Date: 2026-11-24. Baseline: `46adf4618e03604cf729866ebf1d869dc29d99f2` (main).
Scope: read-only source and architecture review, not a runtime certification. No production database, credentials, customer files, financial values, or recipient details were accessed or added to this repository. The first customer-specific template must be held in private storage, not Git.

## Reuse decisions

| Area | Inspected source at baseline | Decision |
|---|---|---|
| Runtime | README.md, package.json, render.yaml | React 19 / TypeScript / Vite; Express; PostgreSQL/Drizzle; Node 24.22.2. Extend existing application, not separate accounting platform. Blueprint has web service and database; live topology not inspected. |
| Excel | shared/universal-excel/engine.ts, design.ts; docs/universal-excel-export/phase-1-audit.md, phase-2-engine.md, phase-9-appearance.md | Reuse typed ExcelJS workbook builder and styling for standard tables; add layout-preserving imported workbook adapter, not a second common style system. Existing docs describe historical branch tests, not today's certification. |
| Editor | client/src/lib/excelImport.ts, excelSync.ts; client/src/pages/spreadsheet-editor/spreadsheetEditorModel.ts | Reuse FortuneSheet editor model and adapters for visual edits. Keep uploaded XLSX and bindings as separate versioned artifacts; feature compatibility is not guaranteed by editor preview. |
| Accounts | server/services/accounting/balances/ledgerBalanceEngine.ts, ledgerBalanceEngineLiveVouchersOf.ts, ledgerBalanceEngineTypes.ts; server/routes/accounts/all.ts; server/routes/accounts/accountStatementRoutes.ts | Reuse loadBalanceRows/getPartyBalances/getPartyBalance with executor and scope; adapt request-owned presentation separately. Effective booked date is COALESCE(effective_date,voucher_date); live filter excludes deleted and optional vouchers. Validate status and pending projections per provider. Never count both a party projection and linked GL. Stable keys include company, account kind and ID. |
| FX | server/services/accounting/monetary-fx/monetaryFxValuationService.ts; account list FX overlay | Existing read-only current monetary valuation. Distinguish historical booked USD, original currency, and as-of translation; don't use today's rate for past reports or revalue posted ledger entries. |
| Tenant isolation | server/security/access/manifestAccessBoundary.ts; server/services/security/databaseScopeRuntimeContext.ts; server/db.ts; docs/security/manifest-driven-access-consolidation.md | Declare every route in manifest, enforce role, company permissions and data-level rules. Authorize explicit company set; use existing tenant runtime scopes (authorized-companies only where reviewed) and RLS. Never use unrestricted maintenance scope for reports. Background jobs reauthorize against current memberships. |
| Schema | docs/engineering/database-migrations.md | Add numbered SQL migrations and manifest changes; keep Drizzle declarations aligned. No startup DDL, schema push or production migrations in audit. |
| Scheduler | server/services/scheduler/index.ts, scheduledWhatsAppDelivery.ts, claimScheduledWhatsAppOccurrence.ts; server/services/scheduledWhatsAppMessages.ts; server/routes/scheduledWhatsAppMessageRoutes.ts | Reuse minute tick / timezone and durable claim patterns. Existing text schedule selects groups; attachment occurrence key uses local hour and one company/global key, with 15-minute leases / 36-hour retry lookback. Report scheduling needs schedule ID + exact scheduled instant and immutable version/artifact; minute-level recurrence, DST, bounded catch-up, per-recipient delivery, claim renewal and uncertain-send handling. Do not repurpose hourly keys unchanged. |
| Existing scheduled statement | server/services/propertiesAccountStatementWhatsApp.ts | Reference for daily/weekly/monthly recurrence and tenant-scoped server-side statement generation. Existing provider outcome includes uncertain; not a generic XLSX builder. |
| WhatsApp | server/services/whatsappService.ts, whatsappServiceHelpers.ts, whatsappGreenApiTransport.ts | Reuse sendGreenApiFileUpload and approved settings/recipient resolution. Preserve accepted/failed/uncertain semantics, provider message identifiers when returned; no blind retry of ambiguous outcomes. Verify provider limits and delivery-status mapping in later phases. |
| Export memory | server/helpers/exportAttachmentSource.ts; docs/engineering/file-size-limits-20261113.md | Reuse bounded file-backed attachment serialization, enforce shared size policy plus workbook ZIP expansion/row limits. Managed temp export paths are not durable 365-day archive storage. Select private durable storage in foundation phase; verify access, expiry and retention. |
| Quality | package.json; docs/README.md; scripts/audit-doc-index.mjs | Use existing check/lint/build/Vitest, route coverage, company scope, dependency and doc-index gates. Follow source line-size policy; classify phase records under archive. |

## Integration design

1. Template versions store normalized workbook bindings, layout references, formatting rules, formulas and scope; publish only after mappings and authorization checks. Imported historical values are not live bindings. No customer-specific template assets in source control.
2. Data catalog provides typed, bounded, read-only adapters for balances/statements, ERP and Factory containers/tracking/transport/customs, and additional supported modes. Phase 2 identifies every required field and maps actual provider functions and source gaps; manual inputs are versioned report-only values. Data catalog support is not inferred merely from a screen name.
3. Report run captures reporting cutoff, timezone, immutable template version and authorized scope. Use transaction-aware reads with a consistent PostgreSQL snapshot where feasible; do not claim cross-service consistency without proof. Release the DB transaction before long XLSX rendering or network I/O. Mark unavailable required values, distinguish zero/empty, reconcile against canonical accounting reads.
4. Account aggregation supports explicit selection, per-company detail and consolidation. Preserve original currencies separately; USD translation uses configured dated rate policy. Intercompany elimination is report-only and requires a verified matched pair; unmatched lines are visible. Do not treat all intercompany accounts as safely eliminable merely because net position has an exclusion.
5. Excel rendering uses standard engine for new tables and retained-workbook layout adapter for imported layouts. Test merges, styles, row insertion, formulas, hidden dependency handling, multiple side-by-side tables and cached results. ExcelJS does not itself recalculate general formulas. Use vetted calculation functions and tested formula results, with unsupported constructs rejected before publish. Scan uploads and reject macros, external links and unsafe formulas. Do not assume charts or arbitrary Excel objects round-trip.
6. Preview and actual XLSX download use the same populated artifact. Authorized validation-failure previews are visibly marked and cannot be sent; never allow download of unauthorized data. Generated and archived files need scoped access, checksums, expiry and per-recipient eligibility. Recheck authorization before download, send and resend.
7. Scheduler claims durable runs, separates generation from delivery, records per-recipient outcomes, and shares one immutable validated artifact for retries. No sending until all required validations pass. Ambiguous provider outcome is investigation/reconciliation, not ordinary retry. Owner alerts contain no confidential financial payload.
8. Existing production accounting, stock, security and deployment behavior remains unchanged. New capabilities are initially disabled; no main merge or release until approved.

## Phase handoff and verification limits

- Source-level architecture inventory: complete for the named components above.
- Runtime confirmation: pending; Render blueprint inspected, live service/worker configuration and private storage not certified. No production access needed to design this feature.
- Detailed per-worksheet data dictionary, exact field provenance and sample reconciliation: Phase 2; provider contracts and missing-field checks in Phases 4–5 and 24.
- Validate effective role names and full cross-company policy against actual routes and test fixtures; verify all authorized system modes explicitly.
- Confirm durable storage backend, quotas, encryption, retention and provider upload limits before delivery implementation. Existing temp paths cannot meet archive requirements.
- Required future test coverage: scoped account and statement parity, snapshot consistency, FX/rounding, unauthorized company denial, excluded data, Excel roundtrip, validation gates, DST/duplicate prevention, uncertain sends, report archive access and retention.
- This is a documentation-only audit. No runtime code, schema, workflow, provider messages or ledger entries changed. No local build/test or production execution claimed. Existing CI results must be checked independently; do not equate this source review with a green full test suite.

## Roadmap status

Phase 1: source audit documented; runtime and CI confirmation not performed here.
Phase 2: workbook structure, mappings and private template assessment next.
Phases 3–26: not started. All implementation stays on the dedicated feature branch.
