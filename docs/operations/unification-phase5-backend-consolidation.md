# Unification Phase 5 — Backend service/API consolidation

Date: 2026-11-23
Branch: `feature/unification-phase1-security-parity-20261123`
Status: **Implementation in progress; comprehensive certification OPEN.**

## Scope and rules

Consolidate redundant backend validation, query/read model and route utility code where correctness is demonstrable. Preserve all externally observable behavior: status codes, error shapes, authorization, tenant selection, pagination, amounts, date interpretation, transaction boundaries, retry identity and posting. **Do not merge separate ledger, inventory, payroll or approval writers solely to reduce files.**

## Completed source change in this pass

The Retail historical sale search and the new full-coverage CSV export previously duplicated receipt-ID validation, UTC day interpretation and seven filter fields. They now share `server/routes/pos/retailSaleSearchParsing.ts`:

- `normalizeRetailReceiptNumber`: decimal receipt ID, `#` and `R-` formats, 32-bit signed range.
- `parseRetailSaleSearchDate`: UTC inclusive start/end of date-only filters, pass-through explicit datetimes.
- `retailSaleFilterSchema`: seven search/export filters.
- `retailSaleSearchSchema`: extends shared filter schema with the original 1–100 limit only for interactive search.

The public `normalizeRetailReceiptNumber` export is retained through `retailCustomerRoutes.ts`. The CSV export keeps its independent keyset page and 10k-row refusal; the UI search retains its legacy result cap and candidate matching strategy. Tests in `tests/retail-search-backend-consolidation.test.ts` assert supported receipt formats, bounds, date semantics, shared filter fields and distinct page-cap behavior; `tests/retail-sale-search-export-parity.test.ts` checks over HTTP that search and export select the same sales and that only the export is uncapped.

## Existing canonical boundaries to preserve

| Domain | Existing boundary | Do not bypass |
|---|---|---|
| Customer create/update/delete | `server/routes/customers/customerService.ts` | Company account ownership, historical opening lock, audit, PC outbox |
| Supplier create/update/delete | `server/routes/suppliers/supplierService.ts` | Company uniqueness/stock-group ownership, parent inheritance, audit and past postings |
| Inventory movement | `server/services/inventory/stockMovementIntegrityService.ts` | Replay identity, locked balance and append-only movement |
| Stock transfer | `server/services/inventory/createStockTransfer.ts` | Transaction, voucher and movement linkage |
| Container offload | `server/services/containers/offload-lifecycle/execute.ts` | ERP/Factory differences in valuation and downstream receipts |
| CSV export | `server/services/retail/retailVariantReports.ts` | Spreadsheet formula neutralization |
| Permissions | `server/services/security/activeCompanyPermissionContext.ts` | Current active company and role context |

## Continued implementation and CI evidence

- Added `scripts/audit-unification-backend.mjs` as a read-only, dependency-free scan for route signatures, possible duplicate exported functions and direct route/edge database writers. It produces a JSON report and does not modify source or production data.
- Added `tests/unification-backend-audit.test.ts` using a temporary three-file fixture to check route collision detection, writer counts and duplicate exported names. This does **not** constitute a completed production-repo census; the script still needs to be run across the full repository and its candidates manually classified.
- The prior head `923ef32e` passed Phase Contracts, E2E, Native Builds and Nightly. PR Checks still reported three failed jobs: Type-check, Lint / Format and Classified untranslated-text audit. The Type-check failures were: retired POS Daybook print prop and two Retail CSV local types; fixes committed. The ESLint error was an unused Daybook `selectedCompany`; removed.
- Earlier Prettier checks identified twelve changed files requiring formatting, and the untranslated-text audit counted eleven new actionable literals against the then-current merge base. These findings remain **unresolved until a new final-head run is green**. Do not bypass either check by changing CI policy.
- The updated HEAD has not yet produced a final green set of workflows, so the phase remains open.

## Remaining mandatory backend audit/release gates

1. Inventory all direct table writes and route registration trees by module; classify as canonical, intentionally specialized or unowned duplicate. Record dependency graph and runtime ownership for each high-risk writer.
2. Address the Factory customer direct-writer exception (Phase 4) only after disposable-DB financial/audit/restore parity tests.
3. Audit repeated Phase 9 offline role gates against online authorization; normalize only after role-matrix tests, not by global find-and-replace.
4. Verify live and replay APIs for customer, supplier, stock item, stock transfers, voucher and Factory dispatch with response snapshot tests and transaction rollback.
5. Validate data isolation, query bounds, indexes, locking, deadlocks, concurrent retries and idempotency for every writer moved to a shared service.
6. Run TypeScript/format/lint, focused and full Vitest, API/DB suites, full E2E, security and build CI on the exact SHA; fix newly introduced failures and rerun.
7. Profile actual bottlenecks before replacing services or changing query plans; maintain API contract/performance baselines.

## Safety and completion

Phase 5 cannot be certified complete from source inspection or authored tests alone. The broader codebase/backend consolidation and executed verification remain outstanding. No production data access, financial migration, `main` merge or Render deploy was performed in this phase.
