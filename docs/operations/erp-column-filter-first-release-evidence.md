# ERP column filters: first-release evidence

## Reconciled release basis

- Verified filter candidate: `f23ca17749af004633572f1275e3cf8c8f82fd8d`
- Retail Sack main basis: `ecfe86f46cee8332ce85f6a4835fb7e4baaaa289`
- Rollback reference: the main deployment immediately preceding the eventual release (no deployment was performed during this qualification).
- The candidate merge contains both exact heads. Main, production, and the follow-up branch were not changed.

## Conflict resolution

The merge had five conflicts. The stock-count route retained both the shared Excel-header contract and Retail Sack location authorization. The stock-count query retained the complete filter/facet SQL imports needed by the paged history contract. The access manifest was merged semantically: main's reviewed Sack policies win for shared routes, candidate-only filter routes are added, and live chains are refreshed. The raw-SQL register was regenerated from the combined runtime. The raw-SQL allowlist preserves reviewed entries from both heads and removes nine approvals whose source sites were replaced by the combined catalog/report implementation.

Two new Sack workbook routes were additionally bound to the existing `exp_excel` operational permission: location inventory and profitability. Their non-POS, active-company, and request-validation guards remain unchanged.

## Reconciliation checks

- TypeScript: passed.
- Production client/server build, bundle verification, and runtime dependency verification: passed.
- Route/access manifest and operational permissions: 2 files, 30 assertions passed.
- Raw SQL: 7,835 files scanned; 1,444 sites; 727 auto-verified; 717 reviewed; 0 outstanding.
- Disposable PostgreSQL 18: migrations 0001 through 0035 applied in order, including the maintenance-scoped 0035 label backfill.
- Retail Sack pure allocation/provenance tests: 56 assertions passed.
- Retail Sack UI and inventory compatibility: 10 files, 53 assertions passed.
- Reconciled Daybook, Factory Daybook, Retail catalog/history/count, Stock Query, stock movement, and Dispatch backend bundle: 10 files, 29 assertions passed.
- Reconciled Daybook, Retail, Stock Query, and Dispatch workbook UI bundle: 6 files, 23 assertions passed.

## Carried first-candidate evidence

Before main reconciliation, all 16 isolated frontend shards passed: 829 files and 6,503 assertions, with clean exits and no teardown failure. Supplemental backend architecture passed 58 files and 499 assertions. The authenticated disposable Dispatch browser fixture closed an eligible local-only dispatch, downloaded and reopened the workbook, verified the four permitted columns and literal barcode, and separately verified Skip produced no download. No real dispatch or external send was performed.

The no-cost Dispatch workbook remains limited to the approved quantity, kilograms, bale/item identity, and total fields; customer, cost, and price remain absent. The original feature coverage register and the separate follow-up checklist remain the sources of truth for included and deferred tables.

## Release controls

- No merge to main, deployment, production access, production mutation, or external send occurred.
- The first-batch release remains a review/merge decision outside this qualification task.
- If main changes after the basis above, reconcile and rerun the changed-area gates before release.
