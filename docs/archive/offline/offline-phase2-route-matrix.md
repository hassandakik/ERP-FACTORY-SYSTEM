# Offline Phase 2 route matrix

This is the preparation denominator for the 31 normal read-only routes in
`OfflineSavedWorkspace`. “Qualified” means the normal URL has a safe Phase 1
reader; it does not mean every possible filter has been prepared. Readiness is
earned per exact actor, company (or authorized company set), query and dataset
revision. A partial/capped request is never promoted.

| # | Normal route | Capture class | Phase 2 preparation contract | Options that remain unavailable offline |
|---:|---|---|---|---|
| 1 | Stock Query | exact selected variant | exact normalized query and independently labelled page | unsaved queries; cross-page totals without one revision |
| 2 | Stock Items | paginated/coherent required | verified exact search/status selection and minimized all-page projection under one atomic statement revision | scopes over 5,000 rows, group/grade/category/header filters not selected in Prepare, and unsaved filters |
| 3 | Offload Search | exact selected variant | exact minimized search result | unsaved search text, supplier/PO/container detail and editor surfaces |
| 4 | Daybook | paginated/coherent required | exact dates, order, historical-OTW option and all pages from one atomic capture | column facets, cost-center/retail variants and scopes over 5,000 rows |
| 5 | Containers | native single complete capture | complete authorized active-container list | files, attachments and editor actions |
| 6 | Inventory by Location | paginated/coherent | selected permitted location, quantity-only, all pages from one revision | costs, values and locations outside the actor scope |
| 7 | Accounts | native single complete capture | minimized authorized directory | statements not explicitly selected/prepared |
| 8 | Parties | native single complete capture | minimized customer/supplier directory | contact details and unsaved statements |
| 9 | Vouchers | derived from coherent Daybook | read-only voucher rows from the exact prepared Daybook revision | opening, editing, importing, finalizing or posting |
| 10 | Closing Stock Summary | derived from coherent paginated capture | one complete sanitized inventory generation | value/cost totals and partial inventory generations |
| 11 | Closing Stock Detail | derived from coherent paginated capture | detail derived from the same complete inventory generation | groups absent from that generation |
| 12 | Location Summary | derived from coherent paginated capture | quantity-only complete authorized inventory generation | value/cost totals and unauthorized locations |
| 13 | Combined Inventory | native single atomic capture | complete in-hand and deduplicated OTW under one server snapshot | independently combined or truncated inputs |
| 14 | Net Position | native single atomic capture | canonical basis, company, currency and as-of date | old accounting basis and raw ledger details |
| 15 | Net Profit Report | exact selected variant | canonical company/currency/date statement | differently dated statements and raw ledger rows |
| 16 | Analytics | exact selected variant | same canonical Net Profit statement | live-only analytics panels not in the saved statement |
| 17 | Supplier Profit | exact selected variant | complete supplier/group/date/grouping result | truncated detail and unselected suppliers/groups |
| 18 | Location Stock Movements | exact selected variant | exact item, location and month | other months/items/locations |
| 19 | Account Monthly Summary | exact selected variant | exact active-company account and full calendar year | other accounts/years and voucher drilldown not captured |
| 20 | Sales Summary | exact selected variant | complete authorized summary response | unsaved periods/filters |
| 21 | Sales Detail | paginated/coherent required | exact bounded filter and complete authoritative pages | bulk export and partial pages |
| 22 | Account Period Summary | exact selected variant | exact active-company account and calendar month | other accounts/months and raw voucher detail |
| 23 | POS Customers | native single complete capture | location-scoped minimized balances | personal contact data and other locations |
| 24 | POS Daybook | exact selected variant | exact permitted location and date | other dates/locations and posting actions |
| 25 | Price List | native single complete capture | authorized read-only price list | editing and unsaved price groups |
| 26 | Stock & Sales | exact selected variant | exact dates/grouping/location/group/search scope | mismatched filters and partial datasets |
| 27 | Item Market | exact selected variant | active-company-only exact dates/groups/search | multi-company mode and unselected filters |
| 28 | Transfer History | exact selected variant | exact date range under Stock Transfers permission | creation/editing and unsaved ranges |
| 29 | Opening Stock Summary | native single atomic capture | configured opening quantities and current counted closing quantities for the exact permitted location set, from one quantity-only repeatable-read summary-and-details projection | historical as-of balances, values, scopes over 5,000 items or 250 groups, and independently fetched summary/detail rows |
| 30 | Opening Stock Detail | derived from coherent Opening Stock capture | selected group from the same prepared location set and revision as the summary | historical as-of balances, absent groups, values and details fetched under a different revision |
| 31 | Sales Comparison | exact multi-company variant | exact authorized canonical company set, dates and basis | changed company sets, silent company omission and partial totals |

Current Phase 2 vertical slices cover all 31 qualified normal read-only routes.
Sales Detail
prepares the exact date/location/group/search selection as a bounded Cartesian
set of its stock-in and stock-out pages from one repeatable-read server revision,
then publishes every normal page-pair key in one browser transaction. Routes in the table keep
their Phase 1 explicit-unavailable behavior until their exact preparation
contract has completed and durable readiness has been promoted.

## Implementation and verification status

`Prepared` means the normal Prepare panel has a bounded contract and the normal
route has been exercised after a disconnected browser restart. `Derived` means
the route reads only the named complete prepared generation and never promotes
its own independently captured totals. `Pending` retains the Phase 1 reader but
does not claim Phase 2 readiness.

| Routes | Status | Evidence / remaining gate |
|---|---|---|
| Stock Items | Prepared | coherent all-page selected search/status capture; disconnected later page |
| Daybook, Vouchers | Prepared | one exact date/filter revision; atomic all pages; voucher view derived from it |
| Inventory by Location | Prepared | selected permitted location; atomic quantity-only all pages |
| Sales Detail | Prepared | exact bounded filters; one repeatable-read page-pair revision; disconnected later page |
| Containers | Prepared — browser | selected `/api/containers/active`; complete array only; minimized read-only fields; disconnected normal URL |
| Accounts | Prepared — browser | selected complete ledger directory; balances and statements excluded; disconnected normal URL and minimized payload |
| Parties | Prepared — browser | suppliers and customers publish together or not at all; contacts and balances excluded; disconnected normal URL |
| POS Customers | Prepared — browser | existing endpoint permission/location scope; contact and ledger linkage excluded; disconnected normal URL |
| Price List | Prepared — browser | exact selected authorized location; no implicit all-location capture; disconnected normal URL and minimized payload |
| Combined Inventory | Prepared — browser | existing Stock OTW permission; one native atomic in-hand/canonical-OTW response for all resolved permitted locations; disconnected normal URL |
| Net Position | Prepared — browser | existing Analytics plus Dashboard guards; exact USD as-of date on canonical v2-3858 basis; disconnected normal URL and stale-basis rejection |
| Net Profit Report, Analytics | Prepared — browser | one canonical company/USD/exact-date statement; both normal routes reuse the same minimized capture; disconnected normal URLs and no generation mixing |
| Supplier Profit | Prepared — browser | exact supplier, optional group, date range and grouping; rejects truncated datasets; disconnected normal URL |
| Sales Comparison | Prepared — browser | exact ordered authorized company set and date range on `sales-comparison-exact-v1`; missing/partial companies fail closed; disconnected normal URL |
| Sales Summary | Prepared — browser | active company; exact dates, grouping, merge mode, profit filter, search, permitted locations and stock groups; minimized canonical response; disconnected normal URL |
| Closing Stock Summary, Closing Stock Detail, Location Summary | Derived — browser | same complete prepared paginated Inventory generation; every page must share revision, page shape and total, with no missing/duplicate row; normal Prepare plus disconnected normal URLs proved the full source generation is actually available; no values or cross-generation totals |
| Opening Stock Summary, Opening Stock Detail | Prepared — browser | exact permitted location selection; one quantity-only repeatable-read revision atomically publishes the normal summary plus every grouped detail; cancelled replacement preserves the prior complete generation; both normal URLs reopen after a disconnected restart |
| Transfer History | Prepared — browser | exact selected start/end date under the existing `erp.stock_transfers:view` screen permission; minimized read-only transfer rows; cancelled replacement preserves the prior generation and a successful replacement switches all saved data to the new generation; disconnected `/sales-tools?tab=transfers` normal URL |
| Stock & Sales | Prepared — browser | exact dates, grouping, permitted location IDs, stock group IDs and search; one complete server-authorized summary response; cancelled replacement preserves the prior generation and disconnected `/stock-in-sales-report` reopens only the final selected capture |
| Item Market | Prepared — browser | exact dates, stock-group names and search, bound to the active company as the only requested and returned company; multi-company mode stays unavailable; cancelled replacement preserves the prior generation and disconnected `/item-market-analysis` reopens the final minimized capture |
| Stock Query | Prepared — browser | dedicated offline-only `page_stock_query` projection captures one exact normalized page/search; it never claims whole-dataset readiness or cross-page totals; disconnected normal Stock Query URL reopens the final saved generation |
| Offload Search | Prepared — browser | dedicated offline-only `page_stock_items` projection captures one complete bounded search with only rendered item/quantity/rate/line/container/date fields; supplier, PO and contact data never enter the encrypted payload; disconnected normal Offload Search URL reopens the final generation |
| Location Stock Movements | Prepared — browser | dedicated offline-only `page_location_inventory` projection requires the exact permitted location and item/month, persists quantity-only movement rows, rejects extra date/filter scope, and reopens the normal monthly URL after a disconnected restart |
| Account Monthly Summary, Account Period Summary | Prepared — browser | dedicated read-only repeatable-read projections require runtime auth, non-POS, `mod_accounting`, `page_accounts`, and active-company ownership of the selected account; only displayed base-currency aggregates for the exact full year or calendar month are encrypted, with no voucher rows; both normal URLs reopened after a disconnected restart and a cancelled replacement preserved the prior generation |
| POS Daybook | Prepared — browser | dedicated minimized projection preserves `mod_pos`, terminal/assigned-location limits, and `page_pos_daybook` for non-POS users; only posted sales/transfers for one exact permitted location/day are encrypted; the normal date URL reopened after a disconnected restart and a cancelled replacement preserved the prior generation |

Phase 2 count at this checkpoint: **31 of 31 routes prepared or safely derived**.
This count means each listed normal route has a bounded exact preparation
contract and browser evidence. It does not turn unsaved, expired, unauthorized,
oversized, or unsupported filter variants into ready data; those continue to
fail closed and require reconnecting.
