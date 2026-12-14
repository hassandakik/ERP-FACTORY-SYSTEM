# ERP column filters — acceptance continuation, 2026-12-11

**Verified integration candidate, not full ERP certification.** Code commit `272752e8e3d19a63110f76ce426f93a9b6a40d45`, exact tested tree `f57a3ccc657be8530acfc20c40409a1d01a798d7`. No changes to main, production configuration or data, and no intentional CI dispatch. Sandbox stopped after completing these checks.

## Implementation
- Combined Inventory: group and item rate/value controls, amounts, totals, and workbook columns require a resolved grant allowing both stock and container costs. The export-cost restriction is conservatively honored on this inspection surface as well. Restricted or unresolved grants keep quantity controls usable without monetary values. The existing original whole-report/search/group workbook scope is unchanged; a header filter never changes the export's accounting scope.
- Inventory reads: preview validation requires valid distinct inventory IDs and exact paging metadata. Complete reads capture the browser company identity at the start and check every page; request cancellation and the pending company-session state prevent stale filter publication. OTW detail completeness checks the returned PO/item array shape; this does not turn a multi-request inventory read into a transactional database snapshot.
- Export: checks the company/cancellation/cost-grant fence after loading the complete dataset, before workbook construction, and immediately before the download after buffer generation. No global accounting calculation or existing backend response policy was modified; this is a client filtering/display/export permission correction, not proof that every legacy API redacts costs.
- Edge operator: both LAN sync-control and cloud conflict-decision writes explicitly require a password even when omitted from the request. The cloud read-only conflicts list retains its existing read authorization. New tests reproduced the missing-password acceptance on both paths and passed after correction. No LAN operator company has been configured.

## Fresh execution evidence
- Clean dependency install; local PostgreSQL 18 disposable schema: all 75 migrations applied and verified.
- Full TypeScript check (`GOMAXPROCS=2 GOGC=100 GOMEMLIMIT=6500MiB npm run check -- --singleThreaded`): exit 0.
- Full production build (`npm run build`): exit 0, including server artifact and runtime dependency checks.
- 25 frontend files, **183/183 tests** passing, including 6 new Combined Inventory cases (stock-rate, container-cost, export-cost, unresolved grant, allowed full workbook, and complete data beyond preview). The export checks inspect actual workbook cells before the download adapter. Existing OTW, barcode/archive, sales comparison, balance, stock item/history, transfer, revision, location/phone, universal workbook, and export-cost tests passed.
- 29 backend files, **150/150 tests** passing, including both LAN/cloud operator suites (11 cases), valuation parity, tenant/report/revision policies, pressing and broker readers, proforma isolation, shared Excel and header contract consumers, complete inventory loader and stock-flow scopes.
- Real Chromium: **6/6 cases passed** on built application using synthetic read-only API fixtures and blocked external requests. Desktop 1440×900, portrait phone 390×844, landscape phone 852×393; each with authorized and restricted cost grants. Checked filtering, visible item rows, unchanged original quantity total, and permitted/absent monetary controls. Reproduce with `node tests/e2e/column-filter-acceptance-browser.mjs` after build. Initial phone test selected the hidden desktop row; fixed the test selector to accept the actual visible renderer. This is not device/browser certification of the other 25 Phase 3 surfaces.
- `npm run check:raw-sql` and `npm run audit:inline-role-checks`: exit 0; no outstanding SQL audit errors. The prior manually reviewed allowlist remains unchanged.
- All changed source blobs transferred with exact SHA checks; GitHub candidate tree equals local verified tree.

## Phase 1 historical source reconciliation
The original revision-4 CSV contains 701 distinct table IDs referring to 567 distinct source files. The historical audit pin `8467c6ccdcc7ba7d4a561523d723addd7350e88f` was fetched. The exact sorted set of 567 paths and historical path/blob pairs were reconstructed from Git and independently checked against hashes computed from the original CSV; both SHA-256 checks matched. The accompanying [machine-readable reconciliation](../../operations/erp-column-filter-phase1-source-reconciliation-20261211.json) is pinned to `341b6e69527fc753cd5d325d658c54786b426191` (the starting revision of this pass). It stores each historical path/blob, mapped current path/blob and classification:
- 28 unchanged paths and blobs.
- 322 same paths with changed source blobs.
- 192 Git-detected renames, with destination blob recorded.
- 16 unique-basename replacement candidates requiring semantic/mount review.
- 9 unresolved historical paths.

The 542 direct paths/rename matches are exact source location evidence, not proof of a continuing rendered surface or correct filter behavior. No new exclusions were inferred from deleted paths. The new acceptance commit modifies Combined Inventory renderers and helpers; its exact tree is pinned above. The original 701 table IDs remain the audit join key, and the source-path reconciliation can be joined to them through source_file.

Unresolved historical paths: LocationInventoryLocationList.tsx; RemoveFromStockTable.tsx; four factory stock allocation V5 planner components (ContainerPlanMatrix, ContainerPlannerBaleAssignment, ContainerPlannerCustomerAllocation, ContainerPlannerReconciliation); ProductionBonusCategoryEvidencePanel.tsx; ProductionBonusCategoryPreviewPanel.tsx; LocationInventoryDialogs.tsx. These require tracing the successor workflow or confirming retirement before audit closure.

## Remaining explicit gates
- Finish semantic route/renderer review of the 16 candidate replacements and nine unresolved paths, plus current column/authorization evidence for changed historical files and reconciliation with newly mounted tables. The independent audit sign-off has not been obtained.
- Phase 2: representative shared and downstream contract regressions are green; do not confuse those with a full all-consumer release sweep.
- Phase 3: Combined Inventory's permission/paging/export and six real browser combinations now have direct passing evidence. Other 25 eligible historical surfaces still need individual all-column/device/role/export acceptance, with already approved operational exclusions retained. Existing scoped tests remain positive evidence, not a complete per-field matrix.
- LAN site-wide operator authorization: owner must explicitly designate the approved deployment company; leave disabled until approved. The password safeguard does not authorize enabling the operator console.
- No full CI or production release performed. Keep the three phase tracking issues open pending their complete acceptance requirements.
