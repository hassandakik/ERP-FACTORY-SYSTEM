# Shared Business Engines & System Integrity Program

Baseline: `1ad772b2c8169aaf46a9f2878b9e839dedbc8b7c` (27 November 2026).

## First delivery

- The existing architecture census now exposes `graph.sharedEngineCandidates`:
  cross-file exact or identifier-normalized function clones, their locations,
  domains and risk categories. Identical location sets are listed once; exact
  matches take precedence. Matches are review leads, not confirmed bugs.
- Live, historical and Excel net position use one rule set for every ERP
  company type (audit 3.8): `services/accounting/netPositionRules.ts` holds the
  account selection per profile, the party options and the classifier options;
  `erpNetPositionClassifier.ts` is the one account pass (it replaced the
  "standard" path and three per-report "legacy" copies). The dated snapshot and
  the Excel export read ledger-account balances from the balance engine
  (`balances/netPositionLedgerBalances.ts`). Account-selection decisions have
  stable reason codes. The figures are pinned by
  `tests/net-position-rules-parity.test.ts`, captured on the pre-change code.
- The existing authenticated Admin/Owner operational-monitoring GET exposes
  a bounded `diagnosticReport` projection in compact mode suitable for controlled
  support export. It includes build, process metrics, alert codes and recent
  correlation IDs; it omits free-form messages, paths, user IDs, arbitrary
  request identifiers and request/database payloads. Incident rows are
  filtered to the authenticated session company; aggregate metrics and alerts
  are explicitly process-wide. The compact response is requested using
  `?format=diagnostic`. No new route or permission is introduced.
- Settings → System Tools → System Diagnostics is visible to Owners. It
  loads on demand, shows process health and scoped recent events, and can
  copy or download the compact report. Company mismatches fail closed.
  The existing monitoring endpoint retains its Admin/Owner access policy.
  The report is process-local, not a durable incident store.

## Reproduce and inspect

```bash
npm run audit:architecture-census
node --test tests/shared-engine-candidates.node.test.mjs
npx vitest run --config vitest.config.frontend.ts client/src/pages/settings/SystemDiagnosticsPanel.test.tsx
npm run test:backend -- tests/erp-net-position-account-policy.test.ts tests/operational-diagnostic-report.test.ts tests/retail-net-position-stock.test.ts tests/stats-net-position-excel-behavior.test.ts tests/net-position-engine.test.ts
```

The existing census writes `artifacts/architecture-census/report.json`.
Review `graph.sharedEngineCandidates` and the existing exact/normalized
duplicates, parse failures, skipped files, unresolved imports and source
revision. The clone threshold in the existing census is 12 lines; it cannot
prove semantic equivalence or find every duplicate SQL or short predicate.

## Reconciliation gates before further convergence

| Report profile | Supplier-partner prefilter | Extra prefilter |
| --- | --- | --- |
| Live | Cash, Loan, Loans, sp_payable | company-12 management exclusion |
| Historical | Live plus sp_hadi_intercompany | company-12 management exclusion |
| Excel | Live supplier-partner list | non-SP Insurance liability exclusion |

All three exclude customer-owned ledger rows and, for non-SP companies,
sp_stock/sp_cost_clearing. Final account classification still follows
`netPositionHelper.ts`; a prefilter inclusion does not mean an account is
included in the final calculation. The Retail stock adapter introduced on
the baseline is preserved. Factory and specialized Golden Coast projections
are untouched. Do not silently align these differing rules: establish
owner-approved accounting semantics and fixture-based parity first.

## Remaining work

1. Run the clean-head census and triage every high-risk clone and repeated SQL
   business rule. Record intended differences, canonical service and callers.
2. Add cross-report characterization fixtures for rental, FX, OTW, supplier
   partner, payroll, Retail and historical accounting bases. Then migrate
   report assembly to the authoritative engines without rewriting postings.
3. Inventory remaining voucher, reversal, inventory, container, import and
   intercompany mutation paths; converge only with transaction and regression
   evidence.
4. Extend the initial Settings diagnostics UI with durable incident evidence,
   integrity checks and calculation explanations. Reuse the existing audit,
   authorization, request tracing and error infrastructure.
5. Consolidate frontend filters, downloads, exports and drafts; retain
   platform-specific behavior where required.
6. Gate future high-risk duplicate implementations using reviewed baselines,
   focused behavior tests and existing CI policies. No production repairs or
   financial data migrations are authorized by this extraction alone.

## Stock source convergence

Generic ERP live, dated and Excel projections now resolve Retail stock,
ledger-owned stock and ERP location stock through one source selector. A
Retail zero is authoritative. OTW queries and amount calculation use a shared
company-scoped service with the existing report profiles. The dated snapshot
previously tested offload-date rather than formal status, and treated a stored
zero string differently from live/Excel; Excel also previously included
supplier-partner containers. These differences remain explicit and tested,
not silently converted into accounting changes. Factory and Golden Coast
specialized projections remain outside this refactor.

## Accounting integrity integration

The existing company-scoped accounting diagnostic is available on demand in
System Diagnostics. The compact response at
`/api/accounting/integrity?format=diagnostic` carries each check's status and
count, overall status, trial-balance status, company ID and timestamp. It does
not include ledger samples, individual identities, financial amounts or raw
SQL. The original response and permission policy remain unchanged. The UI
never auto-runs these expensive checks, rejects a mismatched company, and
provides a portable JSON download. This is detection only, not remediation.

## Container tracking convergence

The ERP and Factory CMA provider chains now use one shared provider-attempt
status, success condition, tracking-check writer, common update projection and
successful response builder. The callers retain their existing quota checks,
provider order, event persistence, ETA rules, Factory progress events, and
fallback behavior. The shared functions never choose a container table or
perform an external provider request.

## Canonical engine adoption and calculation evidence

The architecture census includes `graph.sharedEngineAdoption`, a direct
runtime/type-only caller inventory of 21 existing canonical services. Its
CLI fails when a canonical module or a specifically migrated report/tracking
runtime edge is missing. General direct-import counts are review leads, not
proof of complete runtime adoption or safe mutation behavior.

The generic Net Position formula card has an expandable calculation evidence
section built from the actual returned report. It displays assets, liabilities,
explicit signed-equity contribution, reported result, formula and line-sum
reconciliation differences, reported categories and excluded memorandum
amounts. It identifies provisional currency data and does not invent missing
equity metadata. It neither adjusts the source report nor changes its values.
The default monitoring response shape remains unchanged; the portable report
is exposed only by the explicitly requested compact format.

Both Settings diagnostics now use the same company-scoped, no-store,
abortable frontend reader and existing download helper. The calculation
evidence panel treats unavailable/non-finite amounts as unknown instead of
failing the underlying report or manufacturing a zero.

## Scheduled and on-demand reconciliation integration

System Diagnostics includes a separate on-demand convergence check using the
existing company-scoped accounting/inventory reconciler. Its compact format
reports checked snapshot counts and grouped discrepancy codes, not ledger
amounts or record identities. Existing consumers retain their full response.
Scheduled reconciliation discrepancies, rejected evidence and failed runs now
also emit company-scoped operational diagnostic events. The observer cannot
stop the remaining companies from being checked. No additional scheduled
job, accounting repair or database schema change is introduced; recent
operational events remain process-local.

## Shared party-balance policy

All three generic ERP Net Position profiles now use one options builder for
the ledger balance engine and use that same policy's supplier inclusion flag
for account classification. Live and Excel retain payroll memo inclusion;
the dated profile retains its existing omission. Supplier-partner customer
exclusion and customer-ledger deduplication remain explicit. The canonical
adoption audit requires the new policy edge from all three report callers.

The manual accounting and convergence panels also reuse a common scoped
read-only check component for request state, result metrics, discrepancy rows
and downloads. Their individual labels and evidence projections remain
separate; a language switch does not rerun the reconciliation.

## Rental and dated exchange-rate convergence

The ERP live rent projection and existing rent accrual selection now use one
owned-shop/linked-lease predicate and contract deduplication helper. Each
keeps its original first/last precedence, join shape and posting behavior.
ERP rent reporting now delegates billing-day-aware sums and gross prepaid/
payable projection to focused pure calculation functions. No Factory or
Golden Coast specialized Net Position math was changed. The report's existing
CFA conversion and legacy missing-rate behavior are deliberately preserved;
a failed read is logged with company, date and a stable diagnostic code.

Exchange-rate storage and rental-payment posting now share the exact-pair,
inclusive effective-date filter and existing ordering. This does not change
payment rate precedence, historical-rate validation, or current monetary FX
translation; those distinct policy surfaces still require parity review.

## Voucher lifecycle and correction boundary

Active correction/edit/delete and exact-reversal paths reuse one company-
scoped voucher row lock/read helper. The exact reversal's persisted source
identity is now shared with the existing-reversal lookup. Posting engines,
closed-period rules, audit writes, and linked-document ownership remain as
before. The separate adapter-driven lifecycle service rejects mismatched
replay evidence, wrong locked originals and wrong-company/reused created
voucher identities before further lifecycle effects/recording. This adapter
still requires a caller-owned rollback-capable transaction and is not a new
replacement for the active correction or central posting engines. Live write
migration and database parity certification are still open.
