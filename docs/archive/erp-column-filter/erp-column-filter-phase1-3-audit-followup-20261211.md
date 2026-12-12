# Phase 1–3 column-filter audit — follow-up, 2026-12-11

This supplements, not replaces, the preceding checkpoint and original 701-ID inventory. Source evidence is not application/runtime certification. All work is on `feature/filter-phase1-3-integration-20261211`. Code/test checkpoint: `75f9834c69095755ef714e1412bd2b7e29b50168`.

## Corrections committed
- e3cbaeb843beba8d78583bff3903d7cff4078cec: combine company, supplier, deletion where applicable, and optional date predicates in each broker container/payment/FX query; repeated Drizzle where() could replace earlier predicates.
- 08f195db1317d6ec4e40ca9b4b6ed9dbebd7eef8: broker voucher query retains company, supplier, journal eligibility, optional/deleted exclusions, and both date predicates.
- ffea66882bd99a47cc491a4c837974b53863a60f: four regression date scenarios, SQL compilation assertions.
- efb837f98b4b096a3a72cdcd35432c21b667e201: production supplier/container enrichment queries now explicitly constrain company_id alongside referenced IDs. No financial sum formula changed.
- 75f9834c69095755ef714e1412bd2b7e29b50168: supplier-name batch-query scope regression assertion.

No evidence of actual past unauthorized disclosure is asserted. Six static source checks passed on re-fetched committed blobs: broker loader where count, three optional date windows, voucher where/date structure, four regression scenarios, both enrichment predicates and parameters, and regression assertion presence. New tests were NOT executed. Earlier checkpoint's 73 isolated passing assertions remain historical, not a fresh full-suite run.

## Historical open-ID follow-up
Of the 17 previously unresolved IDs, 14 now have source-level dataset/boundary evidence and 3 retain open policy questions. The 44-ID historical cohort is now 35 source-evidenced, 3 open, 6 prior exclusions (44 total). No new exclusions. Runtime, role matrix, pagination/financial parity and UI behavior still require verification.

| Audit ID | Disposition | Scope and evidence |
| --- | --- | --- |
| 998e4e18eedc6b | SOURCE | Admin/Owner active-company reconciliation transaction; canonical stock-transfer and adjustment documents after company-specific journal start, not all-time inventory. See server/routes/admin/convergenceReconciliationRoutes.ts and server/services/inventory/database-stock-convergence-snapshots/{databaseStockConvergenceSnapshots,databaseStockTransferConvergenceAdapter,databaseStockAdjustmentConvergenceAdapter,databaseCanonicalStockTransferEvidence}.ts. No table pagination in traced adapters; missing journal start returns empty. |
| 5eaf6f0df98758 | SOURCE | ImportCycleContainerAuditCard renders auditData.containerAudit; /api/debug/import-cycle is privileged, active-company scoped; auditImportCycleContainers.ts selects offloaded company containers; importCycleDiagnosticAnalysis.ts builds rows and company-constrained voucher matches. Not a generic all-container register. Financial/deleted-voucher semantics remain a runtime/parity question. |
| a76c7611d600d0 | SOURCE | ImportCycleReconciliationCard bucket rows are fixed computed-account reconciliation buckets; all-zero rows hidden locally. computeImportCycleAccountBalances.ts and ImportCycleReconciliationCard.tsx. No server page cap on this bucket array. |
| 81f9d7508ff3ee | SOURCE | Component audit is a fixed diagnostic array from auditImportCycleContainers.ts, rendered by ImportCycleReconciliationCard.tsx. The separate uncategorizedAccounts.slice(0,20) is not a cap on these three audited tables. |
| 6acb57bea3540a | SOURCE | GET /api/intercompany-links: config/route-access-manifest.json explicitly requires intercompany-configuration policy and Developer/Admin role. registerIntercompanyLinkListCreateRoutes.ts returns unpaginated list; intercompanyConfigurationScope.ts and intercompanyConfigurationPolicy.ts restrict Admin to links between administered companies; Developer policy differs. Runtime enforcement still to test. |
| f2aa44e33a9922 | OPEN | edgeBoundary.ts: LAN, authenticated, active company membership, Admin/Owner permission, non-POS. handover.mjs: seven fixed stream statuses, site-scoped SQL; missing streams installed=false. Site-to-active-company binding remains unproved. Do not claim tenant-safe behavior or add unrestricted filters until confirmed. |
| 14f65681f9e706 | SOURCE | baleLookupArticleRoutes.ts, storage/factory/products.ts: exact normalized article prints/company scope and direct bale lookup, no exact-result page cap; approximate name suggestions capped at 50, distinct from exact lookup. |
| b10bc9392344b6 | SOURCE | Broker operational rows company/supplier/date scoped after corrections; ledger summary intentionally as-of end date, not lower date-bound. See broker/loadBrokerVisualStatement.ts and visual-statement.ts. No ordinary list pagination. |
| 40de99f11e9a44 | SOURCE | useFactoryInvoicesData.ts does not request summary profile or pagination; registerOrderListAndCustomerChangeRoutes.ts applies company, nondeleted and selected conditions before optional pagination. listPagination.ts summary mode defaults 100, max 250; not a cap on this caller. |
| 5e1847f2414c2a | SOURCE | productionValueReportStep.ts linked batch IDs derive from period/worker-filtered bales, same-company nondeleted batches, no ordinary pagination. Linked batch may predate period; production-value-report.ts returns weight and ID. |
| c101ae858701bb | OPEN | proformas.ts and proforma-capacity/proformaCapacity.ts: company-scoped proforma and contributions including sibling loadings, not ordinary paginated rows. useProformaComparison.ts and ProformaProgressPanel.tsx: live planned-vs-loaded operational comparison. Workflow-safe eligibility and totals preservation remain open. |
| 194d1d7993cef6 | OPEN | registerOrderDetailRoutes.ts: authorized company order, child bale rows without page cap, price masking. loadedBales.ts and ProformaProgressPanel.tsx: loaded-bale summary tied to active scan workflow. Workflow-safe filtering, refresh and totals semantics remain open. |
| 396ef19760401f | SOURCE | productionValueReportStep.ts: original batches, company/date/nondeleted/non-carry-forward; computeProductionValueTotals.ts sources by batch IDs and company-locked rates; summarizeProductionValueReport.ts groups by date/supplier and enriches names with explicit company predicate after correction. Worker filter applies bale population, not original mix batches. |
| e71a7dd6b0df26 | SOURCE | Same supplier-mix source and company-scoped enrichment; useProductionComparisonModel.ts aggregates supplier and daily data locally; preserve existing same-name grouping and cost visibility. No page cap in traced source. |
| cf2b72c25c03e6 | SOURCE | useAdvancesTabData.ts, salaryAdvanceRoutes.ts, storage/employees.ts: full active-company salary advance dataset, non-POS auth; active/history UI subsets, no server page cap. |
| e4de50ace9f0df | SOURCE | Same salary advance dataset; local history subset rather than server page. |
| 45d46b688c52a5 | SOURCE | LocationInventory.tsx, useLocationDirectory.ts, locationInventoryReads.ts, server/routes/admin/repair/negative-inventory.ts: active-company non-POS negative quantity SQL, optional location, local stock group/search; no server page cap. Role/location/financial visibility remains runtime question. |

## Remaining completion gates
1. Resolve edge site-to-company binding and both loading workflow filter-eligibility decisions; no new exclusions assumed.
2. Reconcile current main. At review main was d4989531e0461e2f18cb20fd31aae332acd42b51; merge base 3edd42adb45bb5863007f66a1e5ebc72f4ce7708; candidate was 50 ahead, 1 behind. The main-only voucher account-balance source/test paths did not overlap candidate changes. No main merge performed.
3. Execute full checkout, build/typecheck, tests (including new broker and production report cases), role/tenant negative cases, UI per-column behavior across 26 eligible Phase 3 tables, server/client totals and full-dataset/pagination/export parity. Prior isolated assertions and static checks cannot substitute for these.
4. Update durable audit records and close phases only after evidence supports their exit criteria. Phase 4 remains separate and untouched.

Blocker: local git ls-remote/checkout could not resolve github.com. GitHub file API was available, but is not a runnable full application environment. No CI triggered, no main merge, no deploy, no production writes. Issues #3815, #3822, #3831 must remain open; this is a follow-up checkpoint, not completion certification.
