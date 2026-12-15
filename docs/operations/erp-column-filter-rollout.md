# Excel-style header filters: rollout register

Status: incomplete; do not merge this branch to main yet. The entries below are verified starting points, not a complete route inventory.

| Surface                                                       | Data boundary                                                                                                   | Branch coverage and verification                                                                                                                                                                                                                                                                              | Production                                    |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| ERP → Stock → Stock Items (`/stock?tab=items`)                | Paginated `/api/stock-items`; server-scoped facets, list and export                                             | Existing Name, Group, Grade, Category, Aliases and Status. Shared contract preserves existing query format.                                                                                                                                                                                                   | Already live via #3667, prior to this branch. |
| ERP → Inventory → By Location → View All Stock (`/inventory`) | `useLocationInventoryQueries` collects every authorized inventory API page before exposing the combined result. | Item Name and Category only, full row filtering and sorting. Table, card view and export share the final rows; filtered footer uses those rows. Component wiring and export inputs tested with fixtures, not in a deployed browser. Dynamic location, quantity, value and cost headers remain to be assessed. | Not deployed.                                 |
| ERP Tracking → Containers OTW (`/tracking`)                   | `usePaginatedGITContainers` consumes a company-scoped cursor chain from `/api/git/containers`.                  | Container #, Supplier, ETA DAS, Truck # and Location. Header criteria apply after existing toolbar rules and before snapshot/paging. Desktop/mobile share the query; single-company Excel uses the complete result and only these visible fields. Other headers and live verification remain unqualified.     | Not deployed.                                 |

Additional surfaces to inventory include per-location inventory/group/stock movement reports, containers and imports, ERP Daybook/vouchers/account ledgers, Factory location inventory/Bale Explorer/tracking/production/dispatch, POS and Retail, Properties, and settings lists. Expand this register with one row per distinct data surface (including tabs that use different datasets), recording role, mobile, supported columns, pagination, export and grouped totals. Exclude entry forms, selection/action controls and summary tiles; document reasons for any excluded data columns.

## Release gate

- Do not expose fields denied to the user's role or rows outside its company/access scope, including in the picker or exports.
- Apply filters before any pagination or row windowing. Filtering browser-loaded data is only appropriate after the entire authorized result has arrived.
- Verify blank selection, multiple selected values, clear, sorting, and same row IDs/order in export. Numeric/date columns need their actual values and suitable filter controls. Do not compare formatted currencies as text.
- On ledger-like pages, retain original opening/closing and running balances. If subset totals are shown, label them as filtered; filtering cannot revalue inventory or mutate transactions.
- Confirm no partial deployment. Once coverage and regressions pass, use the normal release path. On the deployed commit, check each registered route with a permitted account and verify restricted roles do not gain access.

## Condition and scope follow-up (branch only)

- View All Stock consumes the shared condition menu for Item Name, Category (literal, case-insensitive Contains or Equals) and Total Quantity (numeric Equals, At Least, At Most, inclusive Between, and numeric sort). Existing checkboxes remain; a condition replaces the checkbox selection on the same column. The table, cards and Excel continue to use the same final rows. Cost and dynamic per-location headers remain unqualified.
- Tracking now opts into literal case-insensitive Contains/Equals on its four text headers and strict ISO calendar date On/On or Before/On or After/Between on ETA DAS. Stock Items now opts in to Name text conditions on the branch.
- The new Tracking header-row export is unavailable in All Companies mode because the generic export permission only covers the selected company. Single-company export still uses the existing permission gate and waits for complete rows. Existing unrelated export paths were not changed.
- The [page discovery baseline](erp-column-filter-page-discovery.md) inventories permission entries and literal route candidates. It is a starting checklist, not proof that every table is wired or verified.

## Distinct table candidates reviewed in source

- **ERP Inventory, location and group.** [All Items](../../client/src/pages/location-inventory/AllItemsView.tsx) has a pre-existing quantity filter and feeds the [shared inventory rows/footer](../../client/src/pages/location-inventory/InventoryTable.tsx). Keep it distinct from the combined location grid above; qualify its separate query and output path.
- **Factory Location Inventory, selected location.** [Book and available stock](../../client/src/pages/factory/factorylocationinventory/useFactoryLocationStockQueries.ts) use different queries, and the [product table](../../client/src/pages/factory/factorylocationinventory/FactoryLocationInventoryProductTable.tsx) separates regular and special stock. Its [server-generated Excel](../../client/src/pages/factory/factorylocationinventory/FactoryLocationInventoryProductView.tsx) needs equivalent filters and existing field visibility. Do not substitute a client subset or change the book/proforma scope.
- **POS Container Tracking.** [RowsExportMenu currently takes visibleContainers](../../client/src/pages/pos/POSContainerTracking.tsx). Confirm whether this result is complete under each role/location, then keep the same rows and order in desktop, mobile and Excel.
- **POS Daybook.** [The results component](../../client/src/pages/pos/POSDaybookDaybookResultsSection.tsx) paginates searched vouchers. Confirm upstream scope and apply filters before the page slice without changing accounting totals or posting behavior.
- **Retail Inventory catalog.** [The grid/table catalog](../../client/src/pages/retail/RetailInventoryCatalog.tsx) receives paginated product groups and computes quantities and pricing from visible variants. Apply filter semantics at the catalog API before pagination, and test group/variant and location parity.
- **Properties rental payment logs and voucher ledger.** [Rental Payments](../../client/src/pages/properties/RentalPaymentsLog.tsx) refuses unverified-currency export and incomplete-history totals; keep those guards. [Ledger vouchers](../../client/src/pages/properties/PropertiesLedgerVouchers.tsx) wrap the shared ERP ledger but require their own company/permission and running-balance verification.

All six entries are discovery only. This list adds real table boundaries to the broader route checklist; it does not qualify those tables for release.

## Factory dispatch Excel in this release

After a successful **End Dispatch** on a Factory truck trip, users with the existing Factory Invoicing Excel permission can choose **Download Excel** or **Skip**. The download requires the particular saved closure revision, reconciles the archived bale count and weight, and contains only Barcode, Item Name, Qty, and KG with total Qty and KG. It does not send anything or alter financial posting, inventory, or the frozen record.

Ten focused component tests (plus 27 pure builder tests, 2026-12-14) use fixture HTTP and a permission/UI harness with the actual close/manifest path and XLSX writer. They reopen the resulting file to verify the four columns, totals, literal barcode text and exclusion of price and private fields. Skip, denied export, refused close, malformed close response, failed manifest read, wrong revision and incomplete manifest are covered. No live dispatch was closed for testing.

## Tracking ETA and related routes

- [ETA is stored as a database DATE](../../shared/schema/containersCore.ts). The criterion, picker, numeric-free date sort and Excel column preserve the exact calendar day without converting it to an instant. The ETA picker still includes blank values; an active range excludes blanks. The existing toolbar's ETA filter continues to intersect the new header rules.
- The [OTW route](../../server/routes/git/gitReportRoutes.ts) composes the rules after existing company scope and toolbar filters and before cursor creation. The [at-port subset](../../server/routes/git/registerGitSummaryRoutes.ts) and the [truck-location subset](../../server/routes/git/gitReportRoutes.ts) use the same handler but are separate coverage entries: their own UI, access and export paths are not qualified here. The summary-only route is not a table; do not treat its aggregate counts as row-level filter coverage.
- Focused tests covered typed syntax, blank ETA, desktop/mobile criteria state, visible export values and mixed-company export gating. A local HTTP harness using the real route and snapshot logic plus fixture authorization and rows matched 174 sorted rows across six cursor pages versus the full response, and checked exact dates, bad requests and wrong-query/company cursors in two timezones. No browser, production or complete suite claim.

## ERP Inventory: selected location, All Items

- The current-stock **All Items** table now supports Item, Category, and Quantity header filters and sorting, including signed fractional quantities, text conditions and blank categories. The existing item search and zero/negative/quantity controls remain and run before header rules.
- [The selected-location list route](../../server/routes/location/registerLocationInventoryListRoutes.ts) returns the entire location dataset without pagination, using the active company and POS location access checks. The new view additionally discards any mismatched location rows before building rows or facets. Changing locations remounts the filters.
- Desktop and phone use the same rows and filtered totals. **Displayed location inventory (no cost)** uses the existing export permission gate and exports the same ordered set, with stock code, item, category, quantity and quantity total. It passes a cost-free projection to the export layer. The original full-location download, group drilldown and historical movement view are unchanged and are not qualified by this step.
- Six focused fixture tests passed, including rendering the actual table and export inputs together with 514 location rows, switching to phone controls, excluding stale-location rows, retaining the historical view, and reopening a real generated workbook with the expected order, numeric totals and no cost data. Full suite, browser and production verification remain open.

## POS Containers OTW

- The [POS list endpoint](../../server/routes/pos/posContainerTrackingRoutes.ts) serves the complete active assigned-location list after its existing company and location scope checks. No new endpoints or permission changes. The client rejects a mismatched location, duplicate IDs or a response whose count does not match the returned rows, instead of filtering or exporting an incomplete list.
- Added Excel-style rules for all twelve existing operational columns. Dates stay calendar dates, and Days Since uses the same display calculation. Missing dates can be selected as blanks. Existing toolbar rules apply before header rules, hiding a column removes its active header rule, and a different company or location cannot reuse header state.
- Desktop, phone and the existing permission-gated Excel use one filtered and sorted row array. Active totals and the other status cards still report the whole authorized location, with the displayed subset separately labeled.
- Six focused fixture tests passed, including real page/table/phone rendering with 530 rows, export input order, rule reset and the actual list request rejecting missing rows or a wrong location. This did not exercise live permissions, an actual download from the POS page or a deployed browser.

## Factory Transporters

- [The directory route](../../server/routes/factory/transporter/factoryTransporterRoutes.ts) returns the entire active list for the Factory company, without a page limit. Before using the result, the directory checks every row against the selected company and rejects duplicate, malformed or page-shaped payloads. Only fields already displayed in the directory reach the filter and export adapter.
- All five headers now use the shared loaded-data menu: Transporter, Phone, Total Charged, Total Paid and Outstanding. Names and phones support literal conditions; amounts support numeric rules, including signed outstanding balances. The same selected rows and order drive desktop, phone and the existing permission-gated Excel. Company-wide summary cards retain their original totals. Individual statements, posting actions and balances were not changed.
- Five focused fixture tests passed, including the actual page/table/export-input wiring with 525 rows, phone and desktop state, unchanged accounting totals, and stale-company rejection. No live-role, workbook download, deployed browser or full-suite claim.

## Properties → Rentals → Shops and Warehouses

- The [rental directory read](../../server/routes/rental/units-contracts/units-read.ts) returns the complete authorized units list for the selected company and type, including its permitted shared and internal references. The Properties unit table and phone cards now have shared Unit, Dimensions and Tenant filters, with blanks for vacancies. Filters run over the whole list; sorting stays within location groups. Factory and ERP rental tabs are unchanged.
- Bulk selection uses only the displayed eligible contracts; changed filters clear earlier selections. Shared/internal reference rows remain ineligible. Rename still applies to the original group, not to a filtered subset. Totals, rent currency rules, individual statement exports and Payments Log are unchanged. The unit list has no separate Excel export.
- Four focused fixture tests passed, including desktop and phone components with 525 units, group order, cross-scope reset, hidden/reference selection, and unchanged amounts. No live posting or browser checks.

## Factory Bale Explorer → Bale Products

- `/factory/bale-products` contains two distinct tables: the active product catalog and the optional hidden-product list. The Factory endpoint returns the complete non-deleted catalog for the session Factory company without pagination. The client only treats it as filterable after `/api/factory/my-access` confirms that the active company is the same Factory company; company changes get separate query and header-filter scopes.
- The active table now filters and sorts Article Code, displayed MHD Name, Arabic Name, Category, Source and Weight. Production Price and Selling Price controls are only mounted when the existing role/settings rules allow those cells. Existing toolbar search/category/source/weight/zero-price/no-color predicates run first. The active table retains its MHD default order until a header sort is chosen. The hidden table separately covers its raw Article Code, Name, Category and Source cells.
- Desktop and phone expose the same rules over the complete loaded catalog. Changing any header rule clears bulk selection, so an invisible prior selection cannot be hidden or restored. Inline price/color editing, category management, totals, the currently unreachable condensed implementation, and all existing order/source/template exports retain their original scope; the filters do not add cost facets to denied users or change a signed/exported workbook.
- Focused local verification passed the existing ten-page behavior tests, plus complete-list rules over 530 rows (late Arabic-name match, signed production prices, numeric sorting and blank hidden categories), shared loaded-column regressions and TypeScript. No deployed browser, live role transition, actual workbook download or full suite was run for this chunk.

## Parallel release compatibility

- [Performance PR #3656](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/pull/3656) is the Phase 6 draft. Its [separate Phase 7–10 stack](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/tree/feature/system-wide-performance-optimization-phases-7-10) and this branch both edit the shared Location Inventory table. The later release must apply filters before row mounting, preserve the chunked renderer, and use the complete matching set for exports and signed fractional totals. Run one 1,200-row fixture for a late match, desktop/phone last-row scrolling, export ID order, signed totals, and unchanged print/historical behavior. Check Properties Rental Payments separately if both branches touch it.
- For the Dispatch close prompt, stage a disposable trip on a staff-role device, then open the file from Downloads. Verify leading-zero text, the four allowed columns, and the exact quantity and weight totals. Fixture workbook tests are not a substitute for that device handoff.

### Release gates: dispatch close workbook and performance collision (2026-12-14)

- **Factory Dispatch close workbook.** All fixture data is disposable. No dispatch was closed and no file was sent. `loading-dispatch-close-excel.test.tsx` mounts the real trip page, close flow, manifest read and XLSX writer. It now also covers a close response with no valid saved revision (no prompt and no manifest read), a refused manifest read (the error stays in the prompt and nothing downloads), a manifest marked unavailable, and an incomplete bale record. The new `dispatch-close-manifest-workbook.test.ts` covers the target parser and the builder: only a CLOSED, positive, safe revision for the selected company. It refuses a live report, another order/dispatch/closure/revision, a reopened trip, an empty manifest, missing or invalid fields, a repeated barcode and count/weight mismatches. It reopens the four-column `Dispatch` sheet to check literal leading-zero and `=`-prefixed barcodes, the TOTAL row and the absence of price, customer, audit and destination fields. 37 tests pass; no product change was needed.
- **Location Inventory and Factory Daybook performance collision.** No separate performance branch remains: the chunked renderer is on `main` and in this branch. In the current code, ERP All Items (`AllItemsView` → `InventoryTable`), Factory owned stock (`FactoryLocationInventoryProductTable`) and the expanded Factory Daybook group (`FactoryDaybookTable`) all receive already-filtered complete rows in `DirectoryChunks`. Rule scopes include the company (`factory-daybook:<companyId>`, the owned-stock JSON scope). ERP All Items is keyed by location, and a company switch closes it. New fixtures:
  - `tests/ui/inventory/location-inventory-all-items-large.test.tsx`: 1,200 items plus a stale other-location row. A Category rule matches the last 200 and the list stays chunked (40 mounted, then all 200 and the last row). The signed fractional filtered total is 25, and the reopened no-cost workbook keeps displayed order, the TOTAL of 25 and no stale or cost data.
  - `tests/ui/factory/stock/location-inventory-large.test.tsx`: a desktop and a phone case on 1,200 products with a late 200-row Category match. Rows stay chunked, the totals are 200 products, 600 bales and 2,475 KG, and the last match is reachable. The full-location Excel notice is unchanged.
  - `tests/ui/factory-daybook-complete-reads.test.tsx`: 301 entries. A Type rule removes the EUR group from the date separator and keeps $750. The expanded 300-entry group mounts 40 rows, then all 300.
  - `tests/ui/factory-company-switch-reset.test.tsx`: in Factory Daybook and Factory Location Inventory, a rule set in company A does not survive a switch to company B.
- Re-run evidence: the collision fixture set passes: 56 frontend files with 464 tests, and `tests/shared/location-items-header-filters.test.ts` with 2 tests. The set covers the Loading Dispatch folder, Location Inventory (ERP and Factory), Factory Daybook, the company-switch suite and the DataTable windowing tests. The server Daybook and dispatch route suites were not re-run because the local Postgres was unavailable and no server code changed. The staff-device Downloads check for the dispatch file is still required; this fixture evidence does not replace it.

## ERP Stock Items: Name conditions across pages

- The Name header now offers literal case-insensitive Contains and Equals on desktop and phone, in addition to existing selections and sorting. The condition replaces the Name checkbox selection, and other headers continue to combine. Percent signs and underscores are literal characters, not patterns.
- The [first paginated handler](../../server/routes/location/commonInventoryPerformanceRoutes.ts), its fallback and the facet path share one [parameterized predicate](../../server/services/inventory/stockItemHeaderQuery.ts). The predicate runs inside the authorized company/nondeleted scope before row count, pagination and export. The Name facet excludes its own condition; other facets retain it. Export still uses the same criteria on every page and preserves existing price permissions.
- Nine focused local checks passed, including the actual first HTTP handler backed by disposable PostgreSQL-compatible PGlite: one condition returned 513 distinct scoped names across three pages, and the existing all-page export loader returned the same IDs in the same order. Tested literal punctuation, equality, other header rules, picker scope, wrong-company exclusion, desktop/phone state, and backward compatibility. Added a repository DB regression for its usual disposable-server suite; full suite and live rollout were not run in this step.

## Retail → Physical Stock Count → finalized variance

- The [variance read](../../server/routes/pos/registerRetailStockCountSessionRoutes.ts) uses the Retail company and selected session. [The query](../../server/services/retail/retail-stock-count/retailStockCountQueries.ts) returns every line for that session without paging. The table only exposes a matching finalized session with its complete line count and unique IDs. Stock-count read caches now include the company, and switching companies clears the selected count.
- Added shared filter controls for Product and all five number columns. The product uses the report's actual product name (with legacy name fallback), and count blanks, zeros and signed movements remain distinct. Desktop and phone use the same complete filtered array; counting, posting, amount calculations, and the separate session-history CSV stay unchanged. No new export entitlement.
- Five local fixture tests passed, including the real variance table with 540 rows, a match near the end of the result, mobile/desktop state, signed movement, and refusal of stale or incomplete results. The existing UI fixture now includes every line declared by its session. No live finalization or full suite claim. The current performance stack left the Retail Stock Count page and state untouched.

### Finalized and canceled count-session lines

- The opened-session endpoint is company/session authorized and returns every count line without pagination. The Product, Color, Size, Barcode, Expected, Counted, Difference, Status and Notes headers now share loaded-row filters and sorting on desktop and phone, but only for finalized or canceled sessions.
- Draft, counting and review sessions intentionally keep their original plain headers and full mutable line list so scanning, quantity/notes entry, recount selection and lifecycle actions cannot be hidden by a column rule. Session line/count/variance summary cards and the separate full stock-count history CSV remain full-scope and unchanged.
- The session card list and History & Variance table now use a shared company/location-authorized paged read endpoint instead of the legacy 50/200 display limits. Session, Status, Location, Lines, Counted and Variance Units are shared scalar headers; Created is additionally exposed on the card list and Finalized on the report table. Rules, complete facets and stable sorts run before 20/25-row page slicing. Report summary cards remain the full toolbar scope, not the header-filtered page, and the original legacy array/report and CSV endpoints remain unchanged for workflow and export consumers.

### Retail server-paged gaps

- Live stock uses `/api/retail/products-page` at 60 rows per page. Product/brand identity, Variants, Units and Location have one allowlisted server contract: selection/conditions affect count before paging, sort has an ID tie, and facets apply every other rule. The three aggregate fields reuse the same exact-variant predicate as product eligibility, including company, receipt/barcode search, color, size, selected location, photo, price, archive and stock status. Units retain signed zero/negative stock; Location is the stable sorted set of authorized positive-stock locations, with company joins preventing foreign-location leakage. Phone and desktop share the query; changing a rule clears bulk selection. Selling price is intentionally excluded because it is inline-editable and permission-sensitive.
- Focused check (delayed catalog request): `tests/ui/retail/retail-catalog-delayed-company-switch.test.tsx` holds company A's filtered `/api/retail/products-page` answer. It checks that the prior rows stay read-only for selection, bulk selection, reprint and paging while the rule loads, and that a company switch clears A's rows, totals, facets and bulk actions at once and ignores A's late answer.
- Retail Sales History uses the distinct `/api/pos/retail/sales/search-page` read contract. Company, validated location, customer, date, receipt and item criteria run before `count` and the 25-row server page; item/barcode matching is a correlated company-scoped `EXISTS`, so it has neither the legacy 500-ID preselection cap nor the legacy 50-sale result cap. Receipt, browser-time-zone Date, displayed Customer (including Walk-in), and Status now have allowlisted selection/condition/facet/sort expressions before paging, with sale ID as every custom sort's stable tie. Facets retain every other toolbar and column rule. The legacy array endpoint remains intact for return/exchange lookups.
- Retail surface audit: `/retail/products/:id` is the same catalog/detail projection with product/variant edit, archive, photo and price actions rather than an independent read table; its qualified catalog identity/aggregate headers remain the applicable coverage. Retail POS cart/checkout and return/exchange item grids are transaction editors/selectors and are intentional workflow exclusions. The dashboard low/out/slow-stock and ranking tables are genuine bounded analytics widgets (server top-N, maximum 50), and the Stock by Variant / Sales by Variant tables are genuine complete authorized report arrays; these belong to the separate analytics/report family and remain explicit table-level work, not hidden Retail-operational completion. Their original dashboard KPI scope and CSV exports must remain unchanged when qualified.

### ERP/Properties stock movement monthly summaries

- The shared all-location/location Stock Movement dialog and the full item monthly-summary route both receive the complete authorized period (at most the requested month buckets) before display. They now share Month plus Opening, Stock In, Stock Out and Closing Qty/Rate/Value selection, conditions and stable sorting. POS users receive only Month and quantity controls; cost/value facets never enter their UI.
- Stock Out Qty/Rate/Value use the same displayed sales projection as the cells: when the movement response supplies sold quantity/value, Rate is the actual weighted selling price (`soldValue / soldQty`) and non-sale outward units are not misrepresented as sales. Opening/inward/closing cost and values continue to use their original server values; signed and zero quantities remain distinct.
- The opened Stock Movement month drill uses the complete authorized transaction array and adds Date, Particulars, Voucher Type plus Inward/Outward/Closing Qty/Rate/Value controls. Its Outward Rate/Value use the exact displayed issued/sales values. Monthly grand totals, transaction totals, running closing values, keyboard navigation and existing exports remain on their original full period rather than being recomputed from filtered display rows.
- Remaining stock/location-ledger work is explicit: the older `/stock-items/:id/history` and `/stock-items/:id/history/:year/:month` tables, location voucher route, stock-query history, stock transfer directory/details, and inventory directories are separate loaders. They are not inferred complete from this shared monthly component.
- Pre-release collision check (done 2026-12-14): a delayed same-company catalog rule request keeps the company's prior rows visible with the results marked busy and "Updating…", while row selection, Select current page, Select all matching, label reprint and paging stay disabled until the filtered page arrives. Single-product edit, archive and inline price actions stay available on those rows, because each acts on one authorized product of the same company by ID. A company switch during the delayed request immediately removes the old rows, overview totals, products-found count, facet choices and bulk selection, drops the old column rule, and ignores the old company's late answer.

### Factory Daybook condensed date separators

- Date separators now sum every authorized condensed group after Date/Type filtering and before the 100-group client page, independently by native currency. A date split across pages therefore shows the same complete USD/EUR totals on either page; it never labels a mixed sum with the first currency. Hidden-amount roles still receive no amount text. Group rows, KPIs and both original Factory exports remain unchanged.
- Retail Sales History's sale-card read surface is qualified. Disposable PostgreSQL executed 620 same-company rows, a stable sorted page beyond the former 500 boundary, literal `%_\\` customer matching, complete customer facets under another Status rule, and zero matches from a newer foreign-company sale. Client tests cover page 1 → page 2, selection rules, phone-width controls, unchanged sale-card breakdown, customer search, failure/empty states, the original CSV URL, and the legacy endpoint used by return/exchange. Location remains an independent toolbar scope rather than a displayed card field. Approved-by text and item/quantity/rate/discount/tax/total breakdowns are intentionally excluded: they are nested or compound receipt detail rather than scalar sale-list columns, and filtering them could imply a different financial/export scope. Customer summary and original CSV/receipt semantics remain untouched.

### ERP Inventory → By Location → stock-group item drilldown (current)

The Item, Category and Quantity headers use the same rules and phone controls as All Items. The selected group ID is resolved against the latest full location view, not against the item snapshot captured when the group was clicked. Refreshed quantities enter both the table and the group summary, and a removed group cannot export old rows. The selected location and a zero/negative-stock view retain their scope, and item search and category controls run before the headers. Whole-group cards are not recalculated from filtered rows.

The permission-gated, no-cost workbook contains only displayed Stock Code, Item, Category and Quantity in displayed order and an exact signed quantity footer. It is not the whole-location export or print action, and the new workbook is not offered to POS users. Historical movement mode, archive mechanics and cost columns are unchanged. Cost-column filtering and historical movement coverage are not qualified by this addition.

Five focused local tests covered the actual summary hook and mounted group screen/table with fixture UI and export boundaries: refreshed/removed groups, wrong-location rows, 1,204 rows, desktop/phone shared selection, a signed fractional footer, and ordered no-cost XLSX round trip. The full browser, permissions and performance-stack release checks remain outstanding.

**Movement date-change correction:** when the dates change with a stock group open, its details and summary now resolve by ID from the newly selected closing snapshot. The panel waits for both snapshots and does not fall back to the clicked group's earlier rows. A failed opening request cannot be combined with closing quantities as though the opening was zero. This corrects report display only; it does not add historical header filters or change posted quantities or valuation. The regression changes the actual From/To input controls in a fixture, and independently verifies opening 7, closing 4 and movement −3 (previous stale closing 10 would report +3). No production test was run.

### ERP Inventory → By Location → stock-group overview (current)

Name, Items and Total Qty (BL) use shared typed column menus across the full authorized group summary, after the existing search/category and stock options. Desktop and phone retain identical visible group order and signed fractional totals; the full-location cards remain full location totals. No-results tables retain a way to change or clear header filters. Filters reset across locations and current versus historical views.

A separate permission-gated displayed-groups Excel contains only Name, Items and Total Qty (BL), in the table order. Legacy full-location Excel, per-group PDF, row drilldowns, POS export permissions, historical movement, posted valuation, and Avg Rate/Total Value display are unchanged. This does not qualify cost-column filtering or the historical overview.

Four focused local tests passed, including a 510-group mounted phone/desktop fixture with a late match, −6.75 BL displayed and projected to the export, no-match controls, the original drilldown selection, and location/role/mode checks. The full production/browser/export permission suite remains outstanding.

### Factory → Sales → Loading Dispatch Report (article comparison and verified manifest)

The Article Comparison supports all seven headers. The Verified Bale Manifest supports Trip (overall report only), Bale Reference, Article, Product, KG and Scanned by. Scanned at keeps the existing timezone-aware display without a new date rule. The same scrollable table and headers are available on a phone. A separate filter scope binds the company/route, order, truck, and closure revision. Rendered blank expected quantities stay distinct from numeric zero, barcodes stay text, and earlier closures without a saved manifest do not gain inferred bale rows.

The comparison and manifest filters operate on the complete authorized report section, not its separately capped Activity list. This is only an on-screen view: the full canonical print sections and the existing secured full-report workbook keep their original rows, order and scope. Filtered screen rows are excluded from printing when an alternate full section is present. The optional no-cost post-close workbook is separate and unchanged.

Five focused local tests covered the loaded criteria/scope and both mounted report tables at 540 articles and 640 bales, including a late barcode with leading zeros, blank versus zero, preserved complete print markup, signed-revision scope and unavailable archived manifests. Physical phone, print preview, permission and release verification remain outstanding.

### Dispatch report table coverage register

This counts rendered tables in Factory → Sales → Loading Dispatch Report, not route patterns. The overall loading and single-trip routes reuse the same component; a section appears only where its existing data and scope allow it.

| Rendered table                | Header coverage on rollout branch                                | Dataset boundary                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Truck trip overview           | Trip Number, Status, Verified Bales, Verified KG                 | Complete comparison trips, overall loading only                                                                                    |
| Article comparison            | All seven existing headers                                       | Complete live or signed closure comparison                                                                                         |
| Verified bale manifest        | Trip (overall only), Reference, Article, Product, KG, Scanned by | Complete live or archived manifest; unavailable old manifests stay unavailable; timezone-aware Scanned at pending                  |
| Missing bale references       | All six existing headers                                         | Complete comparison discrepancies; independent section filters                                                                     |
| Unexpected scanned references | All six existing headers                                         | Complete comparison discrepancies; independent section filters                                                                     |
| Wrong-truck allocations       | All six existing headers                                         | Complete comparison discrepancies; independent section filters                                                                     |
| Duplicate scan anomalies      | All six existing headers                                         | Complete comparison discrepancies; independent section filters                                                                     |
| Recent activity               | Not wired                                                        | On-screen rendering shows latest 40; workbook capped at 10,000; needs authorized history query before claiming whole-set filtering |

The five summary tables use one shared renderer. Print and the original Excel remain full-report outputs; no new export or role grant. The no-cost dispatch-close download is independent. Tested locally with independently scoped sibling filters, a 550-row discrepancy and late barcode, no matches, missing-vs-zero trip/weight rules, closure switches, numeric trip sort and original print order. Real device, print media and production role checks remain outstanding.

### Factory → Location Inventory: owned stock tables

Regular products and Wipers & Garbage are two actual tables that share one header renderer. The default owned-stock view uses the complete location book result (including owned LOST bales), after existing toolbar filters. Product uses the displayed Standard/MHD name and article code; Category, Bales and Total KG use the rendered values. Column menus are available on both the desktop table and phone cards. Sections keep independent rules and preserve original product IDs. A company, location, stock mode, displayed vocabulary or relevant column change invalidates rules for the active scope.

Visible totals and the existing on-screen-table print reflect displayed rows. Full-location KPI cards and the existing full-location server Excel are separate and unchanged; no new export, stock, pricing, proforma selection or authorization path was added. Cost/selling, Avg KG/Bale, the zero-quantity catalog overlay, and Proforma/Available mode remain outside this verified slice.

Four focused tests passed, including 560 regular products, a late MHD name, net bales and exact KG totals, independent Wipers rules, blank/hidden Category behavior, location change, and no filters on failed book data, catalog-inclusive or Proforma views. Browser/device, Excel and full production checks remain open.

## ERP Tracking → GIT Tracking → GIT Detail: Flat Table

The Flat Table is separate from Containers OTW and from the grouped Workbook view. Its existing `all=true` request uses the read-only GIT listing's server-resolved company/member scope, including authorized destination-linked containers. The client checks the response mode, selected company for single-company requests, and total row count before presenting the report. Query/cache and filter identity include the viewer, role, selected company and requested mode.

Ten operational headers use the shared menus: Container #, Company, ETA, Truck #, Location, Border Date, Max Offload, Docs Rcvd, Transporter and Agent. Conditions apply after the existing search on the whole authorized array. Desktop and phone render the same rows and exact calendar dates; missing dates and missing trucks can be selected as blanks. The displayed footer follows the filtered rows. Existing summary cards and the grouped Workbook retain their search-only scopes. No export, WhatsApp, tracking updates, permission or accounting behavior was added.

Amount, Fee, Duty and Notes are not in this column-filter slice. The grouped Workbook, separate Truck / Location and Agent / Duty reports, and ERP Transporter Statement are not qualified here. Local fixture checks only; nothing deployed.


## ERP Tracking → GIT Tracking → Truck / Location

The grouped table and phone cards use one shared projection after the existing truck, status, shop and search controls. Container #, Supplier (code, then name), Number Plate, Location, Agent, Transporter and Status have header selections, text conditions and sorting within each shop and supplier group. With Truck, No Truck and All Containers retain their original filters. Shop and supplier counts follow visible rows; the original dashboard counts and the separate full WhatsApp print template continue to use the unfiltered report.

The server still authorizes the same all=true list, including offloaded containers and authorized linked records. Incomplete and wrong-company responses do not reach the table or full-report send action. The existing send permission is unchanged, and the button now names the full report explicitly. No report was sent, and filters do not change report or accounting data. This does not qualify Agent / Duty, ERP Transporter Statement or grouped GIT Detail Workbook. Local fixture checks only.


## ERP Tracking → Transporter Statement

All eight statement headers use shared column controls over the complete selected server period, after the original company authorization and running-balance calculation. Transporter, date range, active company and user/role scope isolate the filter state. Description and Number Plate use the same display fallbacks, debit/credit keep the original zero-as-empty convention, and calendar dates use the original ISO date. A row always shows its server-computed running balance, even after sorting or filtering. The opening and closing balances and period totals still refer to the entire period, with a visible notice when header controls are active.

The original PDF and WhatsApp handlers continue to consume the full statement, not the on-screen subset. Browser print uses full-order original rows and exact period balances when filters are active, with a read-only copy of due dates. No postings, allocations, editable row IDs, permissions or server routes changed. Local fixture verification only.


Release regression: a selected date range with no statement entries must carry forward only the balance through that date range, not the all-time balance. The read endpoint now derives opening/closing from the original ledger rows before any client header filter changes which rows are shown. Early, between-entry, after-last-entry, signed opening, same-day ordering and inclusive bounds are tested. The pre-existing server WhatsApp text (both the image caption and text-only fallback) computes its own all-time figure and is not certified here. The image uses the corrected period amount; check the caption and fallback period labels against their balance before certifying share parity. No external send or live ledger action was performed.


## POS → Daybook: transaction results

Receipt #, Type and Location use the shared header filters on the full existing unpaginated date-window array, after server active-company/assigned-cashier restrictions and existing local type, text and hidden-row filters. The shared projection feeds the 100-row page window and its count. Filter changes reset that page; phone controls use the same rules and display the location beneath the receipt. The unpaginated read now checks the active company snapshot and response shape before using any result.

Existing posted KPIs, receipt detail, hide/unhide, printing, transfer visibility and WhatsApp permissions are unchanged by the filters. Time, Amount (native ZMW and base values can differ), Notes and Actions do not have new header rules here. Local fixture checks only.



### POS Daybook follow-up and shared accounting Daybook boundary

- POS Daybook Time and Notes now use the same column filters as Receipt #, Type, and Location, before paging. Time is the visible browser-local 24-hour minute (`YYYY-MM-DD HH:mm`); missing and invalid timestamps are blank and same-minute records retain existing order. Notes collapse whitespace for consistent display, search and selection; phone shows notes beneath receipt without adding a column.
- The displayed Amount column now mounts two explicit numeric rules: **Posted Amount (USD)** for sales whose voucher currency is USD, and **Posted Amount (ZMW)** for sales using the locked native-Kwacha posting basis (posted native debit/total first, then the voucher's locked rate). These stable rules intentionally do not follow the user's display-currency formatter. Each rule treats the other currency, transfers and legacy rows without an explicit currency as blank, so USD and ZMW are never compared or sorted together. This does not change posting, totals, receipt display or transfer blanks. Focused checks cover USD, locked native ZMW, transfer and unknown-currency edges; an actual role/device run remains open.
- ERP and Properties Daybook share `Daybook.tsx`. Its detailed and condensed views cannot simply filter the loaded rows. Ordinary vouchers are already paged, offloads are appended only on page one, and overview amounts and the separate full exports have different scope boundaries. Qualify a complete authorized combined result or add criteria to the server before paging; preserve posted amount summaries, original exports, and all view and role behavior. No new headers are enabled there by the POS change.


### ERP and Properties ledger-voucher drilldown

- ERP `/ledger-vouchers/:accountId/:year/:month` and Properties `/properties/ledger-vouchers/:accountId/:year/:month` use one table. Date, Type and Particulars filters apply to the complete posted account/period entry list. The authenticated report query covers the exposed period without pagination and binds both the ledger account and entries to the active company. The client checks returned scope and keeps role/account/company filter state separate. The existing Properties route now resolves its own parameters and retains the workspace for Back and voucher details.
- Running balances are calculated in original posted order even for entries the routine view hides; neither a filter nor a sort changes a balance. Original export and posted footer totals remain the full selected period. Debit, Credit and Balance headers are unchanged. The server validates the date picker range, computes opening before its first date and includes posted entries on both endpoints. An empty window carries the opening through unchanged. Legacy links without dates still use the routed calendar month. The client verifies account, company and interval and keeps the Excel filename dates in sync with the response. Running balances are calculated in exact decimal arithmetic on the server before hiding routine entries or filtering. No postings change. Main ERP/Properties Daybook, ledger monthly summary and general account statements are separate.


- Known separate verification gap: the unchanged monthly summary fixture fails under America/Los_Angeles with its original source and test; the Ledger Vouchers period correction and its SQL fixture pass there. Do not certify the separate monthly summary report from this test.

## ERP and Properties → Daybook

ERP `/daybook` and Properties `/properties/daybook` share the same screen but expose two distinct rendered tables. The detailed table has Date, Type, Description and role-visible Posted Row Amount criteria. The condensed table uses those same row criteria before grouping; Date and Type controls share its first header, and Posted Row Amount is attached to Total. Count and grouped Total are derived aggregates and are intentionally not independently filtered.

Both views now read the existing `/api/daybook` mixed voucher/offload query instead of combining a voucher page with a separate complete offload request. The server applies the existing company, date, routine-correction, role/location, status, amount and cost-center predicates first, then the shared column predicates, before count and numbered paging. Facets run over the same authorized CTE, ignore only their own rule, and never query a client page. Voucher-type rules include Offload explicitly: Offload-only removes vouchers, while a voucher type removes offloads. Detailed mode retains numbered paging. Condensed mode loads and validates every filtered page, refusing missing or duplicate row identities before grouping, so a late voucher or offload cannot disappear.

Description uses the actual mixed feed projection: voucher narration/description with the displayed voucher-type fallback, and offload Container — Location. Account names that are fetched only after expanding a Payment, Receipt or Journal are not part of the row-level facet. Posted Row Amount uses voucher total or offload item total; operational retail-transfer blanks stay blank. Users with `daybook_amounts` hidden never receive the Amount controls. Filter sort is stable with the existing date/type/id order as its tie-breaker.

Header criteria do not change the Daybook KPI strip: its posted voucher counts and amount remain scoped to the existing toolbar/date/status/cost-center predicates. The original Summary and Detailed Excel actions also deliberately omit `headerFilters`; cost-center exports still traverse all authorized voucher pages and discard offload rows, while the legacy unpaged voucher export remains unchanged. No posting, optional status, balance, hidden-row action or edit/delete permission changed.

Focused verification covers parameterized mixed-row predicates, own-field-free facets, blank exclusion, numeric/date/text rules, custom sort before paging, stable cursor scope, POS location and cost-center SQL composition, 513 complete condensed rows with an off-page offload, duplicate/incomplete refusal, existing detailed table states, and existing Daybook navigation/edit/delete behavior. Live role accounts, actual workbooks, a deployed browser and the complete suite remain open.

## Factory → Daybook

Factory `/factory/daybook` exposes one condensed transaction table. Date and Type now use the shared criteria and sorting controls on desktop and phone. The existing loader exhausts the authorized `/api/factory/daybook` page chain and refuses changing totals, missing pages and duplicate IDs before exposing rows, so the criteria run over the complete company/role/own-only/date/status/currency/search/amount scope before the client groups or pages it. Type uses the same formatted label shown in the group badge; Date uses the effective date shown by the group.

The rules apply to atomic entries before grouping, so group count and total are recomputed from the matching entries. Grouped Count and Total are derived values and intentionally have no independent rules. Amount visibility remains role-gated and no amount facet is mounted. Expanded voucher/bale/detail tables and the separate Activity tab are not qualified by this entry. The original Summary and Detailed signed Excel actions deliberately retain their existing toolbar scope and are not narrowed by these display-only criteria. No edits, voids, deletions, balances, production amounts or access checks changed.

Focused fixtures cover 513 complete loaded entries with an off-page Date/Type match, grouping and total recomputation, and own-field-free facets. TypeScript and the existing Factory Daybook pagination route suite pass locally. Live role/device behavior, actual workbooks and a deployed browser remain open.

## ERP, Factory and Properties → Ledger Monthly Summary

The shared main month table at `/ledger-monthly/:accountId`, `/factory/ledger-monthly/:accountId` and `/properties/ledger-monthly/:accountId` now filters and sorts Month, Debit, Credit and Net Movement on desktop and phone. Its authenticated report returns the complete bounded month array for the authorized account and selected period, so rules run before the table displays rows. Blank Debit and Credit match the cells that are actually empty when their movement is zero.

Closing Balance is a posted running value and is intentionally not filterable or recomputed. Filtering or sorting months does not change any row's original closing balance, the opening/closing cards, chart, or posted grand totals. The separate read-only rental service-month preview table is not qualified. This screen has no table Excel action, and navigation to month detail retains the original account and calendar month.

Focused fixtures cover signed Net Movement, blank zero Debit/Credit cells and preservation of the original closing balance. The existing ledger report authorization/exactness suites remain the server boundary; a live role/device run and the known timezone-sensitive legacy monthly fixture remain open.

## ERP and Properties → Customer and Supplier Account Statements

The shared opened-account statement on ERP `/accounts` and Properties `/properties/accounts` now filters and sorts Date, Particulars and Type on desktop and phone, including customer-linked ledgers and supplier accounts. The cursor client waits for the final authorized chunk and validates the first-chunk total, every later total, the final row count and unique entry IDs before exposing criteria or rows. Missing, duplicate or changing-period responses are refused instead of filtering a partial statement.

Running balances are calculated over every original posted and historical presentation row before column rules run. A rule or sort therefore never recalculates a row balance. Opening, closing and period totals remain the full selected statement period, and selection is cleared when a rule changes so hidden vouchers cannot be bulk-mutated. Original server Excel/PDF/WhatsApp outputs keep their full period scope. Browser printing uses a separate full-period copy and is not narrowed by display rules.

Debit and Credit are intentionally excluded: their cells can show transaction-native amounts and currencies, so one numeric rule would mix units. Balance is intentionally excluded because it is a posted running value. Factory customer destination, historical-reference subtable and other auxiliary statement tables remain separate gaps.

Focused checks cover a 513-row off-chunk match with an unchanged running balance, literal punctuation, exact dates, complete-chain acceptance, and refusal of missing, duplicate or changing totals. Existing account statement actions, desktop table, mobile cards, full-period totals and print-copy isolation pass locally.

## Factory supplier, broker and native EUR statements

Three separate statement surfaces now use the shared loaded-row controls only after their existing authenticated endpoints return the complete authorized list. The supplier-intelligence currency-pool tables filter Container, Date, Origin, Status, Kg, Rate and Goods Value independently per currency. The broker visual statement's container table filters Supplier, Container, Date, Unit Price and Weight over the complete company-scoped broker/date-window result. The native EUR wallet statement filters Date, Particulars, Type and Notes over its complete selected period on desktop and phone.

Supplier and broker currency summaries deliberately retain the server's full statement totals, and the broker's multi-currency Goods, Freight, Commission and Total columns have no numeric rules. Supplier Commission and Total Owed are also excluded because the displayed commission can use a different currency and the all-in basis has distinct pre/post-offload semantics. EUR Debit and Credit are excluded from this slice, while its posted running Balance is never filterable or recalculated. EUR opening/closing, transaction totals and the original server PDF/Excel remain full-period outputs. Changing a EUR rule clears bulk selection and Select All is restricted to currently displayed eligible payments, preventing an invisible payment from being deleted.

Focused component checks cover distinct supplier currency pools, unchanged supplier balances, mixed-currency broker totals, full-period EUR totals/running balances, visible-only bulk selection and unchanged full-period export URLs. The supplier directory's separate settlement ledger and broker consolidated ledger/payment tables remain unqualified, as do linked-supplier exposure, currency pools outside the supplier-intelligence container tables, and live role/device/workbook verification.

The next highest-impact unresolved groups are the separate ERP/Factory stock and location-inventory movement tables, Factory accounting cash/bank/open-items statements, and ERP sales/stock reports. Each needs its own proven authorization, paging and export boundary; the broad TSX markup scan is not a completion metric.

## Account Directory and ERP Containers

The primary grouped Account Directory uses the complete company-scoped `/api/accounts/all` response (or the existing Factory-pinned equivalent) before applying the existing search, display layout and zero-balance rule. Account Name and Account ID now have shared selection, condition and sort controls. Group and child relationships are reconstructed after the rules, so a matching child remains reachable even when its parent does not match. The rules are isolated by company, role and application mode. Balance is intentionally excluded because it may be hidden by role, can include native-wallet presentation and group-derived values, and must not become a facet. Overview account counts and balances retain their original full-list scope; statement/export actions are separate.

ERP `/containers` now applies Container, Supplier, Status, Import Date and Offloaded Date rules to the complete unsold list returned by the existing active-container endpoint, including its already-authorized linked destination rows. Existing search, status and supplier controls run first. Desktop and phone expose the same rule state, and the permission-gated **Export Excel (Filtered)** consumes the same filtered order. Summary cards and their cost total retain their original toolbar/full-list scopes; **Export All (Full)** is unchanged. No cost field enters a facet, so roles denied container costs cannot infer them.

Focused checks cover Account Name and numeric Account ID sorting, phone/desktop controls, unchanged account overview totals, grouped-layout and drag regressions, container phone/desktop controls, unchanged summary counts, filtered workbook row parity and existing export cost-field roles. The separate sold-container list, Supplier Partner list, full export, container details/offload items and Analytics container report remain explicit gaps.

## Posted offload items and supplier purchase orders

The posted offload detail at `/offloads/:id` now applies Item and Quantity rules to the complete Stock Items table returned by the existing company-authorized receipt endpoint. Desktop and phone use the same ordered projection. Rate, Total Value, additional charges and all financial columns remain deliberately unavailable as facets. The posted total quantity, item value and charge totals continue to use the full immutable receipt rather than the displayed subset.

The Purchase Orders table inside an opened ERP supplier uses the existing complete, unpaginated supplier endpoint after its active-company/access-company and supplier ownership checks. Container, Import Date, Company and Destination now have shared desktop and phone controls. Total is excluded because its presentation and currency basis are not an eligible single-currency rule in this slice. The tab count, selected-scope grand total, purchase-order navigation and original export retain their full authorized scope.

Focused component checks cover phone/desktop parity, a hidden posted item with unchanged receipt quantity/value totals, and a hidden supplier PO with unchanged PO count/grand total. The offload charges table, container-detail tables, supplier ledger/returns, supplier directory and PO editing/import surfaces remain explicit gaps.

## Daybook SQL ordering and literal search correction

Numbered ERP/Properties Daybook pages now use the same allowlisted header expression plus date/type/id tie breakers both when selecting `page_rows` and when serializing the JSON array. Literal Contains and facet searches escape PostgreSQL `%`, `_` and backslash, matching the shared client matcher. Disposable PGlite execution verified two mixed voucher/offload pages with exact IDs `2,3` then `4,1`, plus positive and negative percent/underscore/backslash matches. No production database or credentials were used.

## POS customer directory and statement

POS `/pos-customers` now applies Customer Name and Phone rules after its existing search to the complete company-authorized customer response. Balance and Side remain excluded because they are posted financial state, while the customer-count and receivables cards retain their original full-company scope. Desktop and phone share the rule state.

The opened customer's on-screen statement separately filters Date and Description over the complete company/customer-authorized ledger response. Each row's running balance is computed over the original chronological statement before rules are applied, and opening, debit, credit and closing totals remain full statement values. Debit, Credit and Balance are intentionally not filterable. The hidden print document continues to use every original statement row and is not altered by on-screen rules.

Focused checks cover company totals after a directory rule, phone/desktop controls, a filtered late receipt retaining its original running balance, unchanged statement totals and the still-complete print copy.

## Remaining substantial table-family completion gate

This is the bounded family checklist for the rest of milestone 3. A family closes only after its distinct rendered tables, tabs and responsive projections are enumerated in the discovery register; route or TSX counts do not close it.

| Family | Shared boundary / likely adapter | Completion requirement |
| --- | --- | --- |
| ERP/Properties stock and location ledgers | **Partial:** shared Stock Movement dialog + full item/location monthly-summary month tables are qualified with exact cost/sales projections; the dialog's complete transaction drilldown is also qualified. The complete period Stock Transfer directory and cost-redacted, server-paged ERP/Properties Stock Query directory are qualified separately. Location Vouchers share one adapter across the complete monthly and whole-year feeds. | Remaining: legacy stock-item history/voucher tables, Stock Query's distinct purchase/sales/location detail tables, the Factory Stock Query variant, stock-transfer detail/revision workflows and inventory directories. Preserve posted quantities, running closes, full totals and original exports. |
| ERP/Properties containers and purchasing | Complete container/PO detail lists may use loaded-row rules; sold, linked-trade, verification and paged container reports need their owning server query qualified. | Finish sold/SP lists, container detail and verification tables, proformas/import review, PO edit detail tables and Properties variants. |
| ERP sales, POS documents and profitability reports | Sales detail/comparison and reconciliation projections may share date/item/customer contracts, but report aggregation and paging require bespoke server predicates. | Qualify sales lists, line-item drilldowns, stock-in-sales, supplier profit and item-market tables without changing report totals or signed exports. |
| ERP/Properties accounting auxiliaries | Shared ledger and statement components can reuse the existing complete-chain adapter; optional vouchers, transaction journal and find-voucher results need source-specific paging checks. | Finish remaining account subviews, auxiliary statements, optional/journal lists and rental-allocation previews while keeping posted balances immutable. |
| Party, supplier, customer and transporter directories | Unpaginated company-scoped directories can share loaded-row text/date contracts; statement/payment tabs must use their separate authorization and currency scopes. | Finish directory and dialog subtables across ERP, Factory and Properties, including supplier returns, settlement and transporter ledgers. |
| Factory raw stock and location inventory | Raw-material/location components may share stock/date/location fields; history and reconciliation feeds require server-side predicates before paging. | Qualify raw-stock receipts/openings, location stock, stock query/history and allocation tables without widening cost access. |
| Factory bales and Bale Explorer histories | Active/hidden products already share a loaded adapter; bale tracking, history and worker/product drilldowns need each loader proved complete or moved server-side. | Finish bale lists, history/ledger, relabel/reprint and monthly product/location/worker tables while preserving quantities and label actions. |
| Factory invoicing, loading and dispatch | Invoice/loading list components can share document/status/customer fields; scan, comparison and batch-detail feeds require bespoke authorization and paging. | Qualify invoice/proforma lists and details, pending verification, loadings, dispatch batches/rides and comparison/report tables without altering dispatch state. |
| Factory production, workforce and payroll | Production matrices can share date/product/worker contracts; payroll, bonus and employee histories require separate role and amount guards. | Qualify production reports/drilldowns, workers/employees/insurance and payroll/bonus tables, excluding protected pay facets where required. |
| Factory/Properties accounting workspaces | Cash/bank/open-item/monetary/rental/consolidation screens share accounting primitives but several loaders are paged and currency-specific. | Inventory and qualify every workspace table with native-currency rules, complete periods and unchanged closing balances. |
| POS and Retail operational lists | **Accepted:** POS complete customer, Daybook, container, price-list and transfer read loaders; Retail finalized variance/opened finalized lines, server-paged live stock, Sales History, and both server-paged stock-count history lists. Workflow/import/edit controls are explicit exclusions. | Selling price, product detail actions, POS checkout/return editors and mutable count entry remain permission-sensitive workflow exclusions. Retail dashboard and variant reports are tracked in Analytics rather than silently included here. Preserve original exports. |
| Analytics and intelligence reports | No blanket client adapter: grouped KPI, net-position and profitability tables need report-specific server predicates or a proven full response. | Qualify ERP/Factory/Properties dashboards and drilldowns, supplier/broker auxiliary ledgers and net-position tables without recomputing signed totals. |
| Rentals and asset operations | ERP/Factory/Properties rental screens may share warehouse/shop/payment contracts; payment histories require complete-period and currency proof. | Qualify warehouse/shop directories, contracts and payment tables with unchanged billing totals. |

The legacy full Location Monthly Summary now carries two explicit bases. `outwardQty/outwardValue` remain the inventory-valuation movement used to derive closing stock, including transfers and adjustments. Separate company/location-authorized `soldQty/soldValue/soldRate` fields drive the rendered Stock Out Sold Qty, Selling Price and Sales Value cells, their Excel columns, and their header rules. A two-bale `$280` sale with `$110` cost plus a `$35` transfer therefore displays `2`, `$140`, `$280`; it never displays the blended `$48.33`, while closing inventory valuation remains unchanged. Monthly header and drill-picker state and query caches are scoped by company, role, item, location and period.
| Administration, repair and Supplier Partner reports | Small complete settings lists may use loaded-row rules; repair previews, migration/reconciliation and SP reports require bespoke server scoping and are never inferred from action forms. | Qualify actual read-only result tables, explicitly exclude forms/action-only screens, and preserve all mutation selections and audit exports. |

## POS operational read-table completion

The price-list endpoints return every active company stock item for the selected authorized location or the non-POS All Locations master view. After the existing search, group, unpriced and quantity rules, Item Name and the mode's displayed quantity (Qty in Stock or Total Qty) now use shared criteria and sorting. Cost, landed cost, selling-price, sales-price and per-master editable price columns remain excluded, so no protected or mixed financial value becomes a facet. Changing a rule cancels any open price draft; keyboard navigation, the filtered workbook and inline editing all use the same final row order. Price summary pills retain their original complete-list scope.

The transfer-order endpoint returns the complete authorized company/date window and, for POS, removes vouchers outside the user's server-derived location scope. Voucher, Date, Status, From, To and Items now filter and sort the responsive card list; the displayed workbook uses the same final rows. Applied/pending summary cards keep their existing toolbar scope. The separately loaded view-only transfer item table has Item and Qty rules over every authorized line, while its posted total remains the full order. The editable adjustment screen, approval queue and revision-history grids are workflow/audit surfaces and intentionally do not acquire filters in this slice.

The POS container-detail endpoint rechecks the active company, assigned location and active-container state, then returns every PO line without costs. Item Name and Qty rules apply after the existing item search. The total quantity card/footer and the established No Cost / No Freight workbook remain the full authorized container, so a column rule cannot create a misleading partial dispatch document.

Focused tests cover phone/desktop controls, cancelling an invisible price draft without a write, unchanged price summary scope, transfer summary cards, view-only posted transfer totals, container posted quantity, and the still-complete no-cost workbook after hiding a line. The POS role-workspace discovery entry is accepted for its distinct read tables; its forms, imports, approval actions and audit-only grids remain documented exclusions. Retail is still open as the remaining half of the broader operational family.

## ERP and Properties Stock Query item detail

`/stock-query/:id` and `/properties/stock-query/:id` read `/api/stock-items/:id/details`, which checks the active company and returns every purchase, sale and inventory-location row for the item without a limit. Header rules apply after the existing period and location toolbar, and their state is keyed by company, item, period and location, so a toolbar change starts with no rules.

- Purchases: Container (container number, or supplier when there is none) and Qty.
- Sales: Date, Location, Qty and Rate (selling price, which every caller of the page already sees in the sale row).
- Current Inventory Locations: Location and Qty.

Purchase Rate/Amount and location Avg Rate/Total Value are cost fields. The endpoint returns them to every caller of the page, so they are deliberately not facets until it carries an explicit non-POS/cost-role contract. When rules hide rows, each table shows "Showing X of Y", a Clear column filters button and a labeled "Shown" subtotal; the existing Total row and the Excel export still cover every row in toolbar scope. Desktop headers and the phone filter strip share one rule state.

Focused checks cover the Location rule with unchanged totals and a three-sale export, Qty/Date conditions with the Shown subtotal, the location sort, the absence of cost-column filters and the reset on a toolbar location change.

## ERP Stock Item monthly summary and month vouchers

`/stock-items/:id/history` reads `/api/stock-items/:id/monthly-summary` and `/stock-items/:id/history/:year/:month` reads `/api/stock-items/:id/vouchers/:year/:month`. Both check that the item belongs to the active company, have no row limit and return the whole year (twelve month buckets) or the whole month. Closing quantity, rate and value are running balances computed on the server over the original chronological rows.

- Monthly summary: Month plus Inwards, Outwards and Closing Qty/Value.
- Month vouchers: Date, Particulars, Vch Type plus Inwards, Outwards and Closing Qty/Rate/Value. Outwards Rate/Value use the displayed value, so a POS sale filters on its selling price exactly as the cell shows it.

Rules only hide rows. The Opening Balance row stays pinned above the rules, each remaining row keeps its server running balance, and the Grand Total/Totals rows and Excel exports keep the complete year or month. No filtered subtotal is shown, because closing balances are not additive. The value columns are filterable because this route is ERP-only (the `stock_items` page permission, with no POS variant) and the same table already renders those values to every user who can open it. Rule state is keyed by company, item, year/month and period; desktop headers and the phone filter strip share it.

Focused checks cover an Outwards Qty condition with an unchanged Grand Total and a two-month export, a reset on year change, a Vch Type rule that keeps the Opening Balance, the POS row's server balance and the Totals row, and a displayed POS selling-rate condition with a complete three-row export.

## ERP stock transfer details and transfer order panels

There is no `/stock-transfers/:id` page. `/stock-transfers` redirects to `/sales-tools?tab=transfers`, whose already-qualified directory opens a transfer at `/daybook?voucherId=…`, the Daybook voucher drill covered above. The directory's only other surface is the Edit Notes dialog, which is a write action.

`/stock-transfer-order` contains no read-only table:

- the order matrix is an editable draft grid;
- the approval-request panel and recent approval batches are workflow card lists with review/cancel actions;
- WhatsApp delivery reconciliation is a verify/retry form with a short event list;
- the revision history is an audit card list with restore actions.

These are explicit exclusions under the follow-up contract (mutation, approval and audit surfaces do not acquire header filters), matching the POS transfer-order decision above.

## ERP opening and closing stock and bale ledger

`/opening-stock` and `/closing-stock-summary` list every stock group of the active company; `/opening-stock/:groupId` and `/closing-stock/:groupId` list every item of the group. None of the four endpoints has a row limit. These routes are ERP-only (`stock_items` page permission) and the rows already show quantity, rate and value, so Particulars plus Opening/Closing Qty, Rate and Value (and Code on the closing item page) are filterable. The coloured grid headers cannot host a menu, so each page has one filter toolbar above the grid. It is the only control set on every screen size, which keeps phone and desktop results identical. Grand totals, the closing-period toolbar, group drill-down, the carry-forward action and the original exports keep the complete list. Rule state is keyed by company, plus the period (closing summary) or group (item pages).

`/bale-ledger` reads `/api/factory/bale-ledger`, which returns the whole Factory company ledger for its own defined window: every active bale, and sold or dispatched bales from the last 90 days. Each of the five sections filters Category, Product, Bales and Weight (kg) on its loaded product rows. A sort orders products within each category. Category subtotals, section subtotals and the per-section workbook keep every row; categories with no matching product are hidden. Avg Sell/Bale and Total Sell Value come from Factory bale cost and have no cost-role contract on this route, so they are not facets. The collapsible section headers now carry a button role and keyboard activation, fixing an accessibility violation.

`/combined-inventory` has no table of its own; it redirects to Inventory → On The Way, Stock → Items or Tracking, depending on permission.

Focused checks cover an opening-quantity condition with an unchanged grand total, drill-down and two-row export; an item-name rule cleared back to all items; a closing-value condition and a no-match message; a rate sort and code rule on closing items; and bale-ledger product rules with unchanged category and section totals, a complete workbook and a within-category sort.

## ERP Inventory hub and negative stock

`/location-inventory` redirects to `/inventory?tab=by-location`. The hub's tabs are By Location, On The Way and Containers; On The Way and Containers are the `/stock-otw` and `/containers` surfaces tracked in group 2.

By Location table inventory:

- All Items, stock-group overview, stock-group item drill, combined view and Stock Movement dialog: already qualified above.
- Negative Stock — All Locations dialog: newly qualified. `/api/inventory/negative` is non-POS, scoped to the active company and has no row limit. Item, Code, Qty and Location rules apply after the dialog's existing search, through one toolbar shared by desktop and phone, and state is keyed by company.
- Location card grid: navigation cards, not a table.
- WhatsApp delivery history: an audit card list with retry actions; excluded.

A focused check covers a Qty condition and its intersection with the existing search.


## Factory Stock Query and its item detail

Factory stock reads come from the Factory bale/product endpoints, not the ERP stock-item DTO, so each table is qualified on its own.

- Item detail (`/factory/stock-query/:id`): Current Stock (Location, Bales, Kg), Pressed (Date, Bales, Kg), Sales (Date, Customer, Bales, Kg) and Loaded (Date, Container, Bales, Kg) each get one toolbar shared by desktop and phone. State is keyed by company and product. Price/Bale and Total are money columns and are excluded, so no facet exposes amounts.
- Workspace (`/factory/stock-query`): Product rows (Code, Category, Bales, Kg, Sold), Sales (Date, Customer, Product, Qty), the selected item's sales and Location summaries. State is keyed by company and the query parameters, plus the selected product for its sales. Product rows filter on Code rather than display name because MHD aliases share names.
- KPI cards and "Filtered total" footers keep the toolbar's established scope; column rules only narrow the visible rows.
- REF SAC report tables (stock and sales) apply rules before the 50-row paging and reset to the first page when a rule changes. No USD facets. The same tables appear on Factory location inventory, which is covered by this entry.

Focused checks cover a detail-card condition, workspace product and sales rules, and REF SAC filtering before paging.

## ERP/Properties container lists, Supplier Partner list and Stock OTW

Container list surfaces, one by one:

- ERP and Properties `/containers`: already qualified (Account Directory and ERP Containers above). `/properties/containers` renders the same component, endpoint and rules, with state keyed by the active Properties company.
- `/sold-containers`: a redirect to `/containers` (or `/tracking` without container access). The sold list the containers hooks still fetch is not rendered, so there is no table; excluded.
- Supplier Partner `/containers`: newly qualified. It merges `/api/sp/containers` (every SP container of the SP company, no limit) with the complete active ERP list. Container, Supplier, Status and Date rules apply after the search, status and supplier controls, through one toolbar shared by desktop and phone, and state is keyed by company. Total (USD) is not a facet because its export is gated by the container cost role. Summary cards keep the full list. Both exports followed the visible toolbar list before and now follow the column rules too; the full export's line items cover the same containers.
- `/tracking` Containers OTW and Truck / Location: already qualified above. The `/api/git/at-port` subset has no client caller; "At Port" appears only as a count card, so there is no table.
- `/stock-otw` (Inventory → On The Way): newly qualified. `/api/containers/otw-items` is non-POS, scoped to the active company plus authorized linked destination lines, and has no row limit; the response profile only compacts it. Item Name, Grade, Category, Quantity and Containers rules run on the grouped items after the search, grade, category and supplier controls. Total Cost and container rates are not facets (stock-rate and container-cost roles). The footer total and the Excel export follow the visible items, as they followed the toolbar before; the summary cards keep the full OTW scope.
- Stock OTW → Combined view: qualified (see below).

Focused checks cover SP container rules with unchanged summary counts and both exports, and Stock OTW rules feeding the footer and workbook while the grouped list stays complete.

### Stock OTW combined view (2026-12-14)

- **Qualified: Combined Inventory** (Inventory → On The Way → Combined; group cards, group item drill and View All table). The first 100 `/api/inventory` rows are only a preview: it says "Showing first N of M" and column rules stay off. "Load all inventory for filters" reads every page at the server's 250-row maximum. The read is refused if a page is short, an inventory id repeats, the total changes between pages, or the company changes during loading. Rules also wait for the container list and every OTW container detail to settle.
- Company keying: the inventory preview and complete read, the container list and each `/api/containers/:id` detail query carry the company id and role in their keys. A container both companies can read is fetched again for the new company. Rule state is keyed by company, role, search, view, group and the zero-stock toggle.
- Facets: Stock Group, Items, OTW Qty, In-Hand Qty and Total Qty on group cards; Item Name, Stock Group, OTW Qty, In-Hand Qty and Total Qty on items. Avg Rate and Total Value are never facets, for any grant; they remain display-only for users allowed both stock rates and container costs.
- Totals: the stats bar, the group and item footers and the Excel export keep the search/group scope. Column rules only narrow the visible rows, and the table notes this.

Focused checks: a 260-row source read as preview plus two full pages, with a rule selecting a row from page two; a company switch that drops company A's in-hand and OTW detail rows (including a container both companies can read) and clears the rule; rules narrowing groups and items with unchanged stats, footers and workbook; no rate or value facet for any grant.

## ERP/Properties container detail and verification

`/containers/:id` and `/properties/containers/:id` render one of two views:

- ERP and Properties containers: `/api/containers/:id` returns every purchase order and line after the company and linked-trade checks. One toolbar covers the lines of every PO: Item Name, Purchase Order and Qty. Rate and Total are cost columns and are not facets. A PO with no matching line is hidden while rules are active. PO header totals, Items Total, Grand Total, total bales and the container exports keep the posted values. State is keyed by company and container.
- Supplier Partner containers: `/api/sp/containers/:id` is scoped to the SP company and returns every line. Item Name and Qty rules apply to the line table; the invoice header total and the cost summary keep the full container.
- Extra Charges, SP invoice charges, prepaid charges and offload charges: short cost schedules where the amount is the content. A rule over type or description alone would only partially describe a cost, so they are excluded.
- Properties intercompany workflow card: actions and status, no table.
- `/containers/:containerId/verification` and the Properties route: Loaded Items is an editable entry grid (add, edit, delete), and the Overloaded / Less Loaded / Not Requested / Price Difference cards are derived from that in-progress entry. Workflow exclusions.

Focused checks cover the ERP line rules across two POs with unchanged PO and container totals, and the SP line Qty rule with an unchanged invoice total.

## Proformas, PO import and PO edit (exclusions)

Discovery found no independent read-only table to qualify; every table on these routes belongs to an editing or import workflow:

- `/suppliers/:supplierId/proformas` and the Properties route: the proforma list is a draft selector with rename, star and delete, and the selected proforma's lines are an inline add/edit/delete grid. The original proforma Excel export is unchanged.
- `/po-import` and `/properties/po-import`: the ERP and Supplier Partner upload steps show a preview of the uploaded file before anything posts. The historical OTW, supplier transfer and parent cutover previews are the same kind of pre-post review. The existing-PO review is a developer-only cutover tool read through a cursor (`nextAfterId`) with no server predicates, and the Properties cutover audit panels are restricted to the developer role. None is a read table of posted data.
- `/purchase-orders/:id/edit` and the Properties route: editable lines and charges. Posted values and the supplier/full-document exports are unchanged.

If any of these later gains a read-only history of posted imports, qualify it on its own source.

## Container trading and linked trades (discovery)

- ERP `/container-trading` and `/linked-trades`: no such routes. The ERP surfaces are `/intercompany/linked-trades` and `/intercompany/lifecycle`.
- `/properties/container-trading` redirects to `/properties/po-import` (covered in the PO import exclusions). `/properties/linked-trades` redirects to the canonical Properties containers destination.
- `/intercompany/linked-trades` (Linked Trades Editor): a trade picker plus an inline grid of description, quantity and rate inputs saved with a required reason. Editing workflow; excluded. Signed and posted documents are unchanged.
- `/intercompany/lifecycle`: the linked-container table selects the trade that the receive, return and cancel actions apply to, on a compatibility route that stays until container details have a matching receiving workflow. A column rule could hide a mutation candidate during an active operation, so it is excluded.
- Intercompany payment history is under vouchers and is tracked with the accounting auxiliaries (group 4).

## ERP Sales Report, detail and comparison

- `/sales-report`: the period table reads the server summary (`/api/sales-report/summary`, or `/api/dashboard/sales-report-all/summary` for All Companies). It returns every period group for the report's filters, with no paging. Date (a date for daily grouping, the period key otherwise), Type (Cash, Credit, Credit + Cash), Items, Qty and, for a single company only, Total Sales filter those groups. Cost Price, Cost Profit and the configured price/profit columns are cost-role values and are not facets. State is keyed by company, mode and the summary request, so a new period or filter starts with no rules. The Total row, KPI cards, COGS reconciliation and exports keep the report's server scope.
- `/sales-report/detail`: `/api/sales-report` (non-POS, active company, no row limit) or the All Companies feed returns every sale line for the chosen period. Item, Code, Location, Voucher, Date, Customer, Qty and, for All Companies, Company rules apply after the credit and search scope from the report row and before the P/L filter and grouping. The item view, the by-sale view, the summary cards and the footers all follow the same lines, as they followed the P/L filter before. Selling, cost and profit amounts are not facets. The page has no export.
- `/sales-report/comparison`: `/api/dashboard/sales-report-comparison` returns every line of the selected authorized companies for the period. Only Item and Group are facets, because the quantity, price and profit columns belong to different companies and currencies. Rules run after the group, gain/loss and search controls; the company cards and the export follow the visible rows, as they followed those controls before. State is keyed by the request (period and companies).

Focused checks cover a Type rule with the unchanged report Total row, a Location rule narrowing both detail views and their cards, and a Group rule on the comparison rows with no per-company pickers.

## ERP Stock & Sales Report

- Summary (`/stock-in-sales-report`): `/api/reports/stock-in-sales` (non-POS, Sales Report page access) returns every period row for the report's period, location, group and search filters; only the detail endpoint has a row limit. The period column (a date for daily grouping) and Opening, Stock In, Stock Out and Stock in Hand quantities filter those rows. Stock Value, Sales and Gross Profit are not facets. The Total row, summary pills and Excel, CSV and print outputs keep the server report. State is keyed by company and the report request.
- Detail (`?view=detail`): the page requests every line (`exportAll`). The Container Stock In and Sales sections each get rules only when the server did not mark that section truncated at its 20,000-line safety limit. Grouped rows merge several dates, containers or locations, so Stock In filters Item and Qty and Sales filters Date, Item and Qty. Rates, values and profits are not facets; section footers keep the whole section. The adjustments section is unchanged.
- Comparison (`?view=comparison`): `/api/reports/stock-in-sales/comparison` returns every matching item row for both sides. Item, Code and Stock Group rules run before the 50-row client pages and return to page 1 when they change. Side values and differences follow the chosen metric, which includes cost and profit metrics, so they are not facets. The period metric matrix is a metric-by-side layout, not a row list, and is excluded.
- Accessibility fixes found by the page harness: the period table's details column, the comparison grouping, item-metric and side location selects now have accessible names.

Focused checks cover a Stock In rule with an unchanged Total row, a Sales date rule with no rules on a truncated Stock In section, and a Stock Group rule on comparison items.

## Supplier profit reports and Item Market Analysis

- `/stock-in-sales-report`: qualified above (ERP Stock & Sales Report).
- `/supplier-profit-reconciliation`: one supplier's container, stock, sales, profit and balance figures as labelled summary rows. No row table; excluded.
- `/supplier-profit-check`: a what-if calculator. Rows are computed from an imported file and editable per-item prices, with setup and container-picker dialogs. Workflow exclusion.
- `/item-market-analysis`: `/api/reports/item-market-analysis` (non-POS, Sales Report page access) returns every company-item row for the period, search, group and authorized company filters. Item, Code, Group, Company (All Companies only), Imports, Imported Qty, Sold Qty and Status rules run after the profit-direction control and before the 250-row window, which returns to the first window when a rule changes. The summary, company summaries, grouped items and the Excel export follow the same rows, as they followed the toolbar before. Purchase value and cost, selling price, revenue, profit and margin are not facets. State is keyed by company and the report request. The profit-direction select now has an accessible name.

A focused check covers a Status rule with no money pickers.

## ERP POS screens and Factory POS sales history

- `/pos` and `/pos/edit/:id`: the cart and edit screens are sale editors (lines, payments, posting). Workflow exclusions. The Retail POS sales history and other POS read tables are covered under the POS operational read-table completion above.
- `/pos-import`: the results table is a validation preview of the uploaded file before anything posts. Excluded, like the PO import previews.
- `/pos-item-replacement`: each row has a Replace Qty input and the table is the selection for the replacement. Workflow exclusion; a rule could hide a row that is part of the replacement in progress.
- Properties: no Properties sales or POS routes exist.
- `/factory/pos` Sales History: `/api/factory/pos/sales` is scoped to the session's Factory company. Without paging parameters it returns a legacy array cut at the server ceiling, and the only sign of a cut is the `X-Has-More` header, which the shared reader does not expose. The history now reads structured pages of 250 through the shared reader until a page reports `hasMore: false`, and drops rows repeated across pages (a sale recorded between two reads shifts later rows). Sale #, Date, Customer and Status rules apply only when every page arrived; past 40 pages (10,000 sales) the list is shown without rules. Total is not a facet because each sale carries its own currency. Void actions stay on the rows a rule keeps, rules reset with the company, and mutations still invalidate the history. The empty actions header now has an accessible name.

Focused checks cover page reading with a repeated row, the page cap marking a history incomplete, a Customer rule that keeps the Void action, and no rules on an incomplete history.

## Accounts auxiliaries and optional vouchers

`/properties/accounts` renders the same Accounts page as `/accounts`. The account directory, account statement, ledger monthly table and native EUR statement are already qualified (see above). The remaining surfaces:

- Find Voucher tab: `/api/vouchers/search` returns at most 100 newest matches for the typed words, as a list of navigation buttons. A capped search result, not a table; excluded.
- Account search results: a command-palette list over the already-qualified directory rows, shown while the search box has text. Excluded.
- `NotInLedgerSection`: not rendered. Historical factory invoice rows from the `notInLedger` section are merged into the qualified statement as display rows.
- Properties original freight statement: a Developer-only, display-only reconciliation of a freight handover, like the Properties cutover audit panels. Excluded.
- Historical opening resolver: each row has amount inputs and a resolve action. Repair workflow; excluded.
- Zambia cash currency transfer and the opening-balance, edit and confirmation dialogs: forms. Excluded.
- Properties WhatsApp statement: chat picker and schedule form; its Recent deliveries list shows at most 8 sends. Excluded.
- Rent allocated by service month (ledger monthly summary): a short read-only reconciliation schedule where the allocated amount is the content, with an unchanged total. Excluded.
- `/optional-vouchers` and `/factory/optional-vouchers` (same page): `/api/vouchers/optional` (non-POS, active company access) returns every optional draft for the type, date and search toolbar with no row limit, and the pagination bridge does not slice it. Date, Type and Description rules run after that toolbar. The table, phone cards and table footer follow the visible rows; the Drafts and Grand Total pills keep the toolbar scope. Total is not a facet. Finalize, edit and delete stay per-row actions. State is keyed by company and the request.

A focused check covers a Type rule with the unchanged Grand Total pill, the footer following the visible rows, and the Finalize action on the kept row.

## Voucher detail and the All Daybook journal

- `/voucher-detail/:voucherId`, `/properties/voucher-detail/:voucherId` and `/factory/voucher-detail/:voucherId` render one page. `/api/voucher-detail/:voucherId` returns every line of a voucher of the active company. The Items table (Purchase and Sales lines) filters Name of Item and Quantity; Rate and Amount are prices and costs and are not facets. The totals row is the document's server total and does not follow a rule. Rules are keyed by company and voucher.
- The Ledger Entries table on the same page is the voucher's balancing journal: a filtered view would show debits and credits that do not balance, so it is excluded, as are the header facts and the intercompany status panel. The voucher document, prints and posted values are unchanged.
- `/transaction-journal` (All Daybook): `/api/global/transactions` is read one server page at a time (at most 200 rows) across the authorized companies, so its header rules run on the server. Company, Voucher #, Type, Date, Currency and Description are allowlisted (`shared/globalJournalColumnHeaders.ts`). The rules are applied in a `filtered` CTE over the scoped voucher-and-offload union, before the page and the count. Facet values (`headerField`, `headerSearch`, `headerOffset`) come from the same filtered rows, ignoring the field's own rule. A header sort orders by that column first, then by the journal's company/type grouping. Amount is posted money in each row's own currency and is not offered; Currency is its own explicit column. The per-company debit/credit summary cards keep the toolbar scope. The phone and desktop layouts share one toolbar, and Clear removes every rule. Malformed rules return 400 with `INVALID_COLUMN_FILTERS`. Company access is unchanged: the rules only narrow the already-authorized company set. Its detail dialog panels show one voucher's lines and are excluded like the Ledger Entries table.

A focused check covers an item rule on a purchase with unchanged document totals and no Rate or Amount pickers.

Focused check (All Daybook): `tests/global-daybook-header-filters.test.ts` runs against a migrated PostgreSQL (rules before count and page, unchanged summary, date and text conditions across pages, facets, header sort, no amount field). `tests/ui/daybook/transaction-journal-column-filters.test.tsx` checks that the toolbar sends `headerFilters` on page 1 and that Clear removes it.

## ERP and Properties supplier directory and ledger

- `/suppliers` and `/properties/suppliers` (same page): `/api/suppliers/stats` returns every supplier of the active company with no row limit. Supplier, Status and Containers rules run after the search and hide-zero-balance controls; the list and its export follow the visible suppliers, as they followed the search before. The summary cards keep every supplier. Balance is not a facet: it is a posted value, can be hidden by role and is summed across currencies.
- Opened supplier, Transactions tab: `/api/suppliers/:id/unified-ledger` returns every line for the authorized companies with no row limit. Date, Company, Destination, Type and Ref rules run after the company, destination, date and hide-payments controls. Each row's Balance comes from the server, and the destination Net is computed before any rule, so neither changes. Debit, Credit and Balance are not facets. The opening balance and the ledger Excel export keep their existing scope. The Purchase Orders tab was already qualified.
- Centralized supplier history: a Developer-only, display-only archive for Properties cutovers. Excluded, like the freight reconciliation.
- `/supplier-returns` history: `/api/erp/supplier-returns/history` returns at most the 200 newest batches with no truncation signal, so it gets no rules until the read is complete or paged on the server. The selected batch breakdown is one posted batch with compound allocation cells that feeds the posted Excel; excluded. The return entry and allocation grids are workflow. There is no separate supplier settlements table on these routes.

Focused checks cover a Status rule on the directory and a Type rule on the ledger with unchanged row balances and no amount pickers.

## ERP customers, Factory customers and Factory contacts

- `/customers` and the ERP `/parties` Customers tab (same page): `/api/customers/stats` returns every customer of the active company with no row limit. The Customer rule runs after the search and hide-zero controls; the summary cards keep every customer. Balance is not a facet.
- Opened ERP customer statement: `/api/customers/:id/transactions` returns every ledger line for the customer with no row limit. Date, Type and Description rules apply to the transaction lines; the opening line always stays. Each line's running balance is computed over every line before any rule, and the Debit, Credit and closing totals keep the whole statement. Debit, Credit and Balance are not facets. The Retail paid-sales history in the same dialog reads at most 100 sales and is excluded.
- `/factory/customers` (redirects to `/factory/parties?section=customers`): `/api/factory/customers` cuts legacy array reads at the server ceiling with only an `X-Has-More` header, so the directory now reads structured pages (`?page=N&limit=250`) until the server reports no more rows (`client/src/lib/completeStructuredList.ts`). The Name rule applies only to that complete list, after the search, zero-balance and Dr/Cr toolbar and before the client pages. The CSV export follows the visible customers, as it followed the toolbar before; the summary cards keep every customer. Balance is not a facet. If the page cap is reached the list shows without rules.
- `/factory/contacts`: the same complete structured read of `/api/factory/contacts`. Name, Role and Notes rules run after the search and phone/notes filter and before the client pages. Phone Numbers (a list per contact) is not a facet. No rules on a list cut at the page cap.
- The Factory POS sales history now uses the same shared loader.
- Opened Factory customer statement (`/factory/customers/:id`): `/api/factory/customers/:id/statement` returns every balance row for the selected dates, with the running balance worked out on the server. Date, Type, Container, Destination, Bales and Kg rules run after the destination and date toolbar. Each row keeps its server balance and side. The Total Bales, Invoiced and Paid cards and the row count follow the shown rows, as they followed the toolbar before; the balance cards and the server PDF/Excel exports keep their existing scope. Debit, Credit, Balance and Side are not facets. The Price List tab is an editor (workflow).
- Factory suppliers directory (`/factory/parties?section=suppliers`): a card list with per-currency pools, not a table; excluded. Its statements were qualified in the first batch (Factory supplier, broker and native EUR statements).
- `/agents` and `/factory/agents` (same page): the agent picker is a card list (excluded). The opened agent statement is qualified; see [Agent statement](#agent-statement-2026-12-14) below.

Focused checks cover a Customer rule with unchanged cards, a Type rule on the ERP statement with unchanged running balances and totals, a Type rule on the Factory statement with unchanged server balances, a Name rule on a two-page Factory customer list with unchanged company totals, and Contacts with and without a complete read.

### Agent statement (2026-12-14)

- `/agents` and `/factory/agents` → opened agent statement: the earlier gap (the pagination bridge cutting the ERP read to 100 rows) no longer applies. Both modes read `/api/accounts/:type/:id/transactions` or `/api/factory/agents/:type/:id/transactions` with `history=complete` through `readCompleteHistory` (`client/src/pages/agents/useAgentLedger.ts`). The server (`server/routes/accounts/sendAgentStatementHistory.ts`) checks the active company and amount permissions on every page and serves one snapshot. The bridge only cuts array bodies, and these page envelopes are objects. The client refuses a page with another company, token or total, and a duplicate or missing row. It also refuses a chain whose posted and memo counts differ from the snapshot metadata.
- Running balances are computed over the whole chain (`computeRunningBalances`) before any rule. Date, Type and Particulars rules (`client/src/pages/agents/agentStatementColumns.ts`) then narrow the voucher rows on screen. Each row keeps its running balance. The opening and closing rows, the Opening/Debit/Credit/Closing cards and the Excel export keep the whole chain. A row hidden by a rule stays in the printed statement (`hidden print:table-row`), so the print copy still matches its totals. Debit, Credit and Balance are money and are not facets. Rules reset when the company, account or period changes.
- `/global-ledger` renders the same statement panel over its own complete-history read (`useGlobalLedgerStatement.ts`, same validation), so it gets the same rules, which also reset when the company, account or period changes.

Focused checks (`tests/ui/agent-statement-column-filters.test.tsx`): a two-page ERP chain is read in full, a Type rule hides two vouchers that stay in the print copy, the remaining row keeps its running balance, and the closing totals are unchanged. A Particulars rule does the same on a two-page Factory chain. A chain that repeats a row is refused with no rows or rules. No amount facets and no writes.

## Factory transporter statement

- `/factory/transporters` (directory already qualified) → opened transporter statement: `/api/factory/transporters/:id` returns every charge and payment of the transporter in the active company, ordered by date, with the running balance worked out on the server. Date, Type and Description rules narrow the rows on screen. Each row keeps its server balance. The TOTALS row and the Total Charged, Total Paid and Outstanding cards keep the whole statement. A row hidden by a rule stays in the printed statement (`hidden print:table-row`), so the print copy still matches its totals. Charge, Payment and Balance are money and are not facets. There is no amount-hiding role on this screen, so no cost field is exposed.
- The Record Charge and Record Payment dialogs are forms (workflow). No separate payments table exists.

Focused check: a Type rule hides a payment on screen while the row stays in the print copy, the remaining rows keep their server balances, and the TOTALS row is unchanged.

## Factory supplier report and supplier statement

- `/factory/supplier-report` (redirects to `/factory/intelligence/supplier-hub?section=report`): the Supplier Usage Report only generates a PDF or Excel file on the server. It has no on-screen table; excluded as export-only.
- `/factory/supplier-statement` (redirects to `?section=statement`): the per-currency container tables were qualified in the first batch (Factory supplier, broker and native EUR statements). The Commission Earned (as Broker) table now filters Container, Purchase Supplier, Date, Status and Currency over every broker container that `/api/factory/suppliers/:id/statement` returns (no row limit). Currency is a facet so one native currency can be shown at a time. Commission amounts are in mixed currencies and are never a facet. The Total Commission Earned line and the statement export keep the whole list. The estimated USD panel is an input form.
- The company and supplier pickers on the statement had no accessible names; they are now labelled. Separately, with only one company the company picker is hidden and the supplier picker stays disabled. That bug was already there and is not changed here.

Focused check: a Currency rule keeps only the EUR broker container and the server commission total is unchanged.

## Factory Location Inventory: zero-stock view, available stock and the rest of the page

- `/factory/location-inventory` and `/factory/location-inventory-mockup` (same page). The owned (book) stock tables were qualified in the first batch. The zero-stock view adds every catalog product with no stock at the location. Its catalog read (`/api/factory/bale-products`) has no row limit, and the view now keeps the same Product, Category, Bales and Total KG rules, but only once the catalog has loaded. If the catalog read fails, the zero-stock view shows no rules.
- Available Stock (Proforma mode) is the proforma selection workflow: "select all visible", quantity and price entry, and finalize. Rules could hide selection candidates during an active proforma, so it is excluded.
- The location list is a card grid (excluded). The finalize, print barcodes, remove bales and rename dialogs are workflow. Cost and selling columns and Avg KG/Bale stay outside the rules (money and a derived ratio). The server Excel keeps the full location.

Focused checks: a Bales rule keeps only the zero-stock catalog product, and a failed catalog read removes the rules from the zero-stock view.

## Factory raw stock, mix batches and raw material history

- `/factory/raw-stock` source table: `/api/factory/raw-stock` returns every raw-stock source of the Factory company with no row limit. Category, Source / Supplier, Total Received, Total Used and Available (Free) rules run after the zero-balance toggle and before the rows are grouped by category. Category subtotals and the rows export follow the shown sources, as they followed the toggle before. The KPI cards keep every source. Value (USD) and the rate per kg are costs and are not facets. Desktop and phone share one toolbar.
- Mix batch list on the same page: `/api/factory/mix-batches` returns every batch with no row limit. Batch Code, Name, Date and Total (kg) rules run before the 15-batch preview, so "Show all" counts the matching batches. The Combined Total row, the cost analysis Excel export, the daily mix report and its WhatsApp send keep every batch. Recorded Cost/kg is not a facet. Opening a batch goes to the edit dialog (workflow).
- Raw material history dialog (per supplier): `/api/factory/raw-stock/history/:supplierId` has no row limit. Entry, Date, Weight (kg) and Type rules; the entry count and the In/Out totals keep the whole history. Cost/kg is not a facet.
- Excluded: the offload, adjust, deduct and add-to-batch dialogs and the fixed production planner (workflow). The Admin mix-integrity audit results are a diagnostic. `/factory/raw-stock/recalculate` is a repair tool (group 13 rules apply), and `/factory/raw-stock/opening-balance/:id/edit` is a form. The `/factory/stock`, `/factory/stock-history`, `/factory/opening-stock` and `/factory/closing-stock` routes do not exist.

Focused checks: a Category rule before grouping, a Name rule on the mix batches with an unchanged Combined Total, and a Type rule on the history with unchanged In/Out totals.

## Factory stock allocation (V5) and inventory repair

- `/factory/stock-allocation-v5` (also the target of `/factory/stock-allocation` and `-v3`): the overview reads every allocation row of the Factory company in one request (`fullAction=1`, an object response that the pagination bridge does not cut). Product (displayed Standard/MHD name), Code, Stock Available, Expected to Load, Total Loaded and Available Balance rules run after the search, category, negative-only and garbage/wipers toolbar and feed both the desktop table and the phone list. The server Totals row and its product count, the KPI cards and the Excel export (a fresh server read with the toolbar filters) keep their existing scope. There are no money columns. The expanded proforma and container rows stay under their article. Container actions (add, link, cancel, restore, edit draft, close proforma) are workflow dialogs. The proforma builder and editor routes are forms.
- `/factory/inventory-repair` (Admin/Owner/Developer): a repair tool. Group 13 rules apply; no column rules.

Focused check: a Code rule hides an article while the Totals row and Total Products card are unchanged.

## Factory bale lists, Barcode Lookup and the Bale Explorer tabs

- `/factory/stock-bale-list` (opened from location inventory per article and location): `/api/factory/bale-stock-list` returns every IN_STOCK bale of the article with no row limit. Reference No., Bale Code, Weight (kg), Production Date (local day), Worker and Status (Available, Reserved, Loading) rules narrow the rows on screen. The available, locked and reserved badges and the rows export keep every bale. The weight correction dialog is a form.
- `/factory/barcode-lookup` and the Bale Explorer Barcode tab: an article lookup lists every printed label of the article in one response. Reference No., Approx. Weight, Printed At (local day), Status and Scanned rules apply to that reference table. A single-reference lookup shows one card (excluded).
- Bale Explorer (`/factory/bales-hub`): Products was already qualified. Customer Loading is a selection workflow (excluded). History (`/factory/bales-history`, 100 rows per page) and Master Bales (50 rows per page) are server-paged; the server now applies their rules before the count and the page (see the next subsection).
- `/factory/bale-tracking` is a single-bale search with a details card (excluded). `/factory/bale-ledger` redirects to the production report's product comparison (group 9). The `/factory/bales`, `/factory/bale-history` and `/factory/stock-bales` routes do not exist.

Focused checks: a Status rule on the Stock Bale List keeps only the reserved bale while the badges are unchanged; a Scanned rule on the article references hides the unscanned label.

### Bales History and Master Bales server rules — group 7 (2026-12-14)

- **Qualified: Bales History** (`/factory/bales-history` and the Bale Explorer History tab). `GET /api/factory/bales?page=` reads one page of 100 bales of the session company after the day, status and search toolbar. Ref # (reference, else bale code), Product (catalog name, else the stored bale name), Article (article code, else category), Qty, Weight (kg) and Status (the badge text, so `IN_STOCK` reads `IN STOCK`) rules travel as `headerFilters` and run in SQL before the count and the page, so each page holds the next matching bales. Sorting is by the header sort, then newest created first, then id, so pages never overlap. Facet values (`headerField`, `headerSearch`, `headerOffset`, 75 at a time) come from the same company-scoped toolbar result with every rule except the field's own. Selling price is never a field, and the server rejects rules on unknown fields or on the legacy, unpaged reads of the same endpoint. One toolbar serves desktop and phone; rules reset when the company or toolbar changes, and a rule change clears the bale selection so a bulk action never reaches hidden bales. The product group rows and their Qty/Weight subtotals describe the matching bales on the page. The Bales and Total weight cards and the daily In Stock/Garbage/Wipers strip keep the list without column rules (its first page while rules are active). The stock register export (date range) is unchanged.
- **Qualified: Master Bales** (Bale Explorer → Master Bales & REF SACs). `GET /api/factory/master-bales` reads 50 master bales a page for the session company and the user's assigned location after the search, product, location and period toolbar. Reference, Product (name — code), Location, Date, Original kg, Allocated kg, Remaining kg (live unvoided REF SAC totals), Sacks, Status (Available, In progress, Fully allocated, as shown) and Notes run in the same SQL before the page, ordered by the header sort, then business date and id. The response adds the matching and unfiltered counts while rules are active ("Showing n of N master bales"). Weights and sack counts are quantities; REF SAC selling prices are not part of this list and are never fields. The create/edit form and the REF SAC panel are unchanged.

Raw SQL: the field expressions are code-owned column names of a company-scoped query, and every value (selections, conditions, facet search and offset) is bound through `server/lib/columnHeaderSql.ts`.

Focused checks: `tests/factory-bale-list-column-filters.test.ts` runs against a migrated PostgreSQL: rules apply before the count and paging (a Product rule with two rows per page yields pages [3, 2] and [1]), a Weight condition with a header sort, an excluded status, Master Bales status/remaining/blank-notes/date rules with the unfiltered count, facets that ignore their own rule and never list another company's products, and 400s for malformed rules, unknown or money fields and rules on the unpaged read. `tests/ui/factory/bales/bale-list-column-filters.test.tsx` checks that a picked status reaches the page-1 request, the server counts are shown, the Bales History overview card is unchanged and nothing is written.

## Factory bale relabeling, merge, reprint and the product bale drilldowns

- `/factory/bale-relabeling`: the upload preview (Current Reference, Product, Weight, Stock Status, Valid) feeds the relabel action, so it is a workflow. Recent Relabeling Sessions reads `/api/factory/bales/relabel/sessions`, which returns only the 10 newest sessions by design. Rules over that window would read as a full history, so it is excluded.
- `/factory/bale-relabeling/wipers-re-entry` (product cart and confirm table), `/factory/merge-bale-products` (merge picker) and `/factory/reprint-labels` (print selection with checkboxes) are workflows.
- `/factory/bale-product-history/:productId/:locationId/:year/:month` and `/.../:year/all`: the month and all-months reads return every bale of the product and location for the period with no row limit. Bale Code, Reference, Weight (KG), Status (the badge text, so a bale on a loading order reads Loading) and Date/Time (local day) rules run after the search and status toolbar and feed the desktop table, the phone cards and the rows export (which already followed the toolbar). The month header keeps the month's full bale count; the all-months header shows "n of total". Cost/KG, Cost Price and Sell Price are role-gated money columns and are never facets. The weight correction dialog is a form.
- `/factory/bale-product-history/:productId/:locationId/:year` is a fixed 12-month summary with server grand totals (excluded). The worker and bale drilldowns under `/factory/monthly-production-matrix` are reviewed in group 9.

Focused checks: a Status rule on the month list keeps only the deleted bale while the month count stays 3; a Reference rule on the all-months list shows "1 of 3 bale(s)".

### Retail variant stock and sales reports

Both `/api/retail/reporting/stock` and `/api/retail/reporting/variant-sales` are authenticated non-POS Retail reports. The route validates the company and the assigned or requested location before the company-scoped SQL. Both queries keep their default 2,000-row limit, but column rules now run in that SQL before the limit:

- Each report query numbers its rows in the original order (`report_order`). A wrapper applies the `headerFilters` rules (and an optional header sort), then orders by `report_order` and applies the limit. A filtered report therefore returns the first 2,000 *matching* rows, not the matches inside the first 2,000.
- Facet values (`headerField`, `headerSearch`, `headerOffset`; 75 per page) are read from the whole toolbar-scoped report with every other rule applied and no row limit.
- Stock fields are Brand, Style, Color, Size, Barcode, SKU, Quantity, Locations (the displayed location summary) and Last sale. Last sale is compared as a calendar day in the browser's zone (`timeZone`, validated like Sales History). Sales fields are Brand, Style, Color, Size, Barcode, Sold, Returned and Net. Quantities compare as numbers.
- Cost, selling price, stock value, net revenue, net cost and profit are money. They are not contract fields (`shared/retailVariantReportHeaders.ts`), so the server rejects a rule on them.
- The rule state belongs to one report scope (company, role, assigned location, report kind and toolbar query). Changing any of them starts again with no rules. Desktop header menus and the phone filter toolbar share the state. When the rules match nothing, the menus stay on screen with "No rows match the column filters".
- At the cap the screen says only the first 2,000 matching rows are shown; the menus stay usable to narrow further.
- The CSV export keeps its original toolbar-scoped URL (it never followed column rules). Dashboard KPIs are unchanged.
- The dashboard low/out/slow-stock and ranking tables are server top-N widgets (at most 50 rows, by design) and are an explicit exclusion: a rule there would filter the top N only, not find further matches.

Focused check: `tests/retail-variant-report-header-filters.test.ts` runs against a migrated PostgreSQL. It checks that rules and header sorts apply before the limit (`limit: 1` still finds the ruled row), that fractional quantities compare as numbers, that Last sale uses the browser's day (a 23:30 UTC sale matches the next day in Beirut only), that facets cover the uncapped report, and that money fields are not in either contract. `tests/ui/retail/retail-reports-variant.test.tsx` checks the `headerFilters`/`timeZone` request, the unchanged CSV URL, the reset on a toolbar change, the empty-rules state and the usable menus at the cap.

### Group 8 closure: invoices, loadings, dispatch batches and dispatch report detail

This closes group 8. Each table is qualified, or excluded with a reason.

- **Invoice directories, proformas and invoice detail.** Covered by "Invoice and proforma directories", "Shipping directories and schedules" and "Verified/finalized invoice read views" above. The remaining invoice tables are excluded:
  - Bale groups, scanner scans, missing-bale reconciliation, trip finance charges and the invoice charges card are mutation rows; a rule must not hide a row an operator is acting on.
  - The proforma progress panel and the priority scan list are live scan workspaces; the priority order is meaningful.
  - The price comparison has its own filter bar.
  - The financial review and combined invoice are the sign/finalize flow.
  - Pickers and dialogs are selection workflows, and the V5 editor is an editor.
- **Loadings and pending invoices (`/factory/sales/loadings`, `/factory/sales/loading/pending`).** The complete-chain reader (`client/src/lib/readCompleteOrderSummary.ts`) now reads the whole chain once more when the first read is inconsistent (a changed total, a repeated ID or a short page). The stable second read is filtered.
  - A list that changes during both reads keeps every received row visible, shows the incomplete warning and offers no facets. So does a list longer than 100 pages of 250 rows (the reader does not re-read it).
  - This is the recorded bound; no rule ever runs on an unconfirmed list, so no server snapshot token is needed for correctness.
- **Dispatch batches (`/factory/dispatch-batches`, `/factory/dispatch-batches/:id`).** The old directory is retired: the route renders the active loading scanner, which is a scan workflow. Batch detail (progress, closed-batch rides, developer scan audit) is covered under "Factory dispatch and production worker drilldowns".
- **Dispatch report and overview detail (`/factory/sales/loading/dispatch/:orderId...`).**
  - **Truck trips (new).** The table uses the complete, uncapped order-scoped `loading-dispatches` list. Rules cover Trip, Truck, Created (local day), Scanned bales, Weight (kg) and Status. They apply inside the chosen status tab; the tab counts keep the full list. Operator and driver names are people and are not offered.
  - **Overview Charges tab (new).** The tab uses the complete order-overview charge list. Rules cover Charge, Ledger account, Applies to and Status. Amount is money and is not offered; the four summary cards keep every charge.
  - **Excluded as bounded windows:** the report audit list (the last 40 entries), the lifecycle events (LIMIT 100) and the postings preview (the first 8). Each is a recent-activity window, not a complete list. The frozen closure articles live in the lifecycle confirmation dialog, which is part of the close workflow.

Focused check: `tests/ui/factory/invoices/complete-order-summary.test.ts` covers the stable re-read, the twice-changing list and the page ceiling, and the 20 pending-loading/invoice/shipping UI files (695 tests) pass with it. `tests/ui/factory/loading/loading-dispatch-overview.test.tsx` filters truck trips inside a status tab with unchanged tab counts and no operator menu. `tests/ui/factory/loading/dispatch-overview-charges-filters.test.tsx` filters the Charges tab with no amount menu and unchanged summary cards.

### Group 9 closure: production, workforce, payroll and pressing history

This closes group 9. Each table not covered by an earlier group 9 section is now qualified, excluded, or recorded as a gap with the server work it needs.

- **Production report, summary and comparison.** Covered by "Production comparison and dispatch read histories", "Workforce, insurance and production summary" and "Daily production, attendance and payroll history". The remaining tables are excluded:
  - The daily production salary overview is a salary grid: every column after the worker is money or salary-derived.
  - The recorded mix-batch details dialog shows one batch's lines inside a dialog.
- **Monthly production matrix and drilldowns.** Runtime acceptance done: `tests/factory-monthly-production-drilldown-coverage.test.ts` drives the real Express app against a migrated PostgreSQL. It covers the workers aggregate, the condensed and detailed bale views, header rules and facets before pagination, validation, and the page-permission denial. `tests/factory-monthly-production-export-bales-coverage.test.ts` covers the export source the same way. The matrix UI suites (`tests/ui/factory/production/`) pass.
- **Employees, workers and insurance.**
  - **Advance repayments (new).** The Payroll Hub advances tab used to read the legacy array, which the server cuts at its ceiling. It now reads the complete structured page chain (`?page&limit=250`, at most 40 pages) and filters Worker, Loan Date, Repayment Date, Cash Account and Notes. Amount Paid is money and is not offered. The KPI cards and the export keep every repayment of the worker selection. An incomplete chain keeps every row visible and offers no filters.
  - **Excluded:** the payroll detail dialog's daily attendance. It is one payroll period (at most one row per day) inside a dialog.
- **Payroll routes.** There are no separate payroll report routes: `/factory/payroll-hub`, `/factory/worker-payroll`, `/factory/payroll` and `/factory/production-bonuses` render the directories and histories covered above. Access is unchanged: the advances, repayments and deductions APIs require the `factory/payroll-hub` page with the payroll-workers or workers-advances permission (`server/middleware/resolveCanonicalPageRequirement.ts`). No rule changes what a role can read.
- **Stock entry, pressing and finalize.** Covered by "Pressing history". The scan-time pressing worker totals are excluded: they are a live ranked leaderboard shown to the workers themselves, so filtering would break the standings it exists to show.
- **Recorded gaps** (no column rules today, and none may be added until the server can filter):
  - Employee running statement dialog (`/api/accounts/employee/:id/transactions`): the bridge returns only the first 100 rows. It needs the same complete-chain client as the agent statement.
  - Stock entry history (`/stock-entry-history`): infinite server paging of 100 rows per page (server cap 250). It needs server-side predicates, like Bales History.
  - Sheets and sacks movement log: the server returns the latest 500 movements (2,000 maximum). It needs server-side predicates before the limit.

Focused check: `tests/ui/factory/workforce/advance-repayment-filters.test.tsx` reads two structured pages, filters by worker with unchanged KPI cards and no amount menu, and offers no filters on a chain that never completes. The monthly production backend tests above pass against PostgreSQL (20 of 20 with the Retail and All Daybook header tests).

### Factory employee directory — partial group 9

The existing GET `/api/factory/employees` uses the session's Factory/current company, Employee type and non-deleted scope. Its SQL-bounded legacy array declares whether rows were omitted in `X-Has-More`. The directory has its own company/role-scoped cache entry with that completeness metadata; existing payroll picker keys and prefix invalidation remain unchanged. Only a response explicitly reporting `false` enables the shared loaded-row filters. Missing/truncated/failed responses do not produce facets. Employee (name and displayed code), Department and Status are the only allowlisted columns; phone, salaries, balances, actions and repair results are not pickers. Search/status/department toolbar scope and company or role changes reset the rules. Summary KPIs and existing Excel/PDF export continue using the original datasets, not the column-filtered subset.

Focused source tests added for complete and capped responses, scope-key ownership and unchanged summary totals. Not executed in this session. Server-paged filtering for capped directories and all other group 9 surfaces remain open.

### Factory dispatch and production worker drilldowns — partial groups 8 and 9

The authorized loading-dispatch comparison endpoints build the complete order/trip article aggregates from a repeatable-read snapshot of company-scoped source rows. New rules cover displayed article identity, planned/scanned/missing/extra quantities, weights, difference and status before the existing 80-row window. Original reconciliation selections, signed operations, KPIs and other discrepancy tables are untouched. The batch detail endpoint returns nested uncapped rides and proforma progress. Progress rules affect the displayed article rows only; rides get non-financial rules only in INVOICED/CANCELLED batches, keeping active scan/reopen actions visible. Driver and monetary values are excluded. All batch metrics and invoice preview inputs keep the unfiltered data.

The monthly-production workers endpoint explicitly authorizes the monthly-production matrix page and aggregates every active qualifying bale by worker and month within the selected company/product/month scope. Worker, every returned month, Weight (kg) and Total bales filter the complete search-scoped aggregate, with matching desktop and mobile rows. The original export rows and all-workers footer remain unchanged. The condensed and detailed bale endpoints are separately paginated and not covered by this change. Rules now discard old state when the dataset scope changes rather than resurrecting earlier filters. UI tests for dispatch tables were authored, not run; worker runtime replay and the remaining groups are open.

### Monthly production bale drilldown — group 9 continuation

The authorized product/month/worker route retains its original total-bale and total-weight scope. Condensed rules apply to full date aggregates (Date, Product, Qty, Weight), never to a sliced bale page or individual constituents of a date total. Detailed rules cover Reference, Code, Date, Product/article, Weight, Qty, Category/grade, Location and Status. The view-specific contract rejects unknown fields, uses bound SQL values, obtains dependent facets before pagination, and counts matching rows independently of the full totals. Both layouts consume the same server page. Request identity, company/role, worker/product/month/view and page fence the filter state. No production write routes changed. UI and isolated-database regression cases were authored but not executed. Main matrix and remaining group 9 items are not yet qualified.

### Monthly production matrix — group 9 continuation

The authorized matrix GET returns all active products and all company-scoped monthly counts in an uncapped object. Item (displayed Standard/MHD name), article code, category, every selected month and total rules apply after the existing search and category selectors. Desktop and phone use one filtered row sequence. Monthly and overall totals, CSV/Excel and workbook drilldown requests still use the pre-column-filter toolbar scope. Sorting is display-only; drag, move controls and the persistence callback cannot modify the shared row order while a column rule is active. Scope includes company, company role, product view, search, categories, months and language. Focused UI regression source added, not executed. The monthly matrix family is implemented but runtime acceptance and other group 9 screens remain open.

### Production comparison and dispatch read histories — groups 8/9 continuation

The two company/date/worker-scoped production-value-report responses return full aggregates, including supplier/day rows; monetary fields remain under existing cost redaction and are never new facets. Product/Arabic name/category/grade/worker count, paired bale and weight values and differences, supplier/day/date/period/weight fields filter the rendered tables only. Source queries now include company and role and do not reuse previous-scope report data. KPI, charts, supplier totals and CSV remain unchanged. Read-only dispatch discrepancy findings apply reference/article/reason/weight rules before their display window. The separate developer-only batch scan audit is a full uncapped source scoped to the batch/company; the existing live-scan subset is filtered before virtualization, excluding amount and operator fields. Neither scan mutations nor reconciliation candidates are filtered. Source implementation only; no CI/runtime execution in this session.

### Invoice and proforma directories — group 8 continuation

The main invoice directory reads the complete authorized order list without requesting the summary profile/page limit. Rules use customer and visible non-monetary columns only (including permission-gated proforma/booking/agent values only when the existing column is visible). When a rule is active the table presents matching individual orders in filter/sort order, with drag controls suppressed. The original customer-group totals, KPI, tab counts, export dataset, and document/row mutation endpoints are untouched. Clearing the rule restores the original grouped view. The uncapped customer-specific proforma summary list uses name, destination, status, creation date, item count, quantity and weight; expanded read-only price lines use only article/product/quantity/weight. Editable line workflows and all price facets remain excluded. The existing Dispatch Batches directory was retired; its route shows the active loading scanner. Implementation not runtime-tested; invoice detail/remaining loading lists and shipping tables remain open.

### Pending invoice and loading directories — group 8 continuation

The status summary endpoint has a 250-row SQL page size and array response with total/page/size headers. A shared complete-chain reader follows all pages, validates counts and unique IDs, and withholds column facets if completeness cannot be confirmed (including a 100-page safety ceiling). A stable ID tie-breaker supplements the existing creation-time ordering. Loading and invoice directories preserve all loaded operational records when incomplete and display a warning; no active scanner selection or posting is filtered. Rules run after existing status/search/customer scope, before display grouping, and keep summaries and export datasets independent. No signed documents or operational write routes changed. Source regression cases for the reader were added; not executed.

### Workforce, insurance and production summary — groups 8/9 follow-up

Worker-specific payroll, advances and bale GETs are uncapped, company-scoped reads; filters apply only to the displayed history, never salary, advance amounts, cost, personal documents or mutation payloads. Employee and insurance statements filter on dates and voucher identity without recalculating balances or changing exports. Insurance member filters omit insurance number, nationality, DOB and amounts. Production Summary filters its full mix-batch summary and raw-stock report arrays separately; the pre-existing bale KPI source is not changed. Scope keys include selected company and role, member/worker/employee identity, date and toolbar context as applicable. Runtime acceptance is outstanding.

### Daily production, attendance and payroll history — groups 8/9 follow-up

The full company/period-scoped daily production-value report supplies category, product and mix-batch read rows; their rules retain full category totals, cost redaction, summary calculations and exports. Production Summary's raw-stock label accepts the actual supplier-aggregated DTO as well as legacy container rows. Person attendance, employee advance history and employee advance/bonus directories use their uncapped company-scoped read arrays; amounts, balances and free-form notes are excluded from the new facets. Paid payroll batches and read-only roles may filter worker, position, status and paid date; batches with payable candidates for an editing role remain unfiltered to avoid altering bulk payment intent. Existing posting, approval and reversal handlers are untouched. No runtime acceptance claimed.

### Employee directory and bonus history — groups 8/9 follow-up

The capped employee directory now reads the structured SQL page chain with stable existing first-name/ID ordering. Every page must agree on total and limit, advance to the requested page, and contain distinct IDs; an inconsistent or oversized result retains the original explicitly incomplete list without facets. Legacy picker contracts and financial exports are unchanged. Admin-authorized production bonus history filters dates, workers, quantities, status and currency on awards, and worker/currency on statements, independently of immutable totals and workbook exports. The report GET rejects excessive ranges/row counts rather than silently trimming. No access expansion, monetary facets or changes to active weekly payment candidates; the existing history-panel visibility is unchanged. Source implementation only; runtime checks were not run.

### Shipping directories and schedules — group 8 continuation

Active shipping no longer silently stops at the first 500 SQL rows. Active and completed lists use count/page/ID validation with stable created-at/ID ordering; company-session revision is fenced across the shared multi-page reader. Completed rows are locally paged only when the full response is confirmed, otherwise the original server-page fallback remains available without facets. Active incomplete snapshots are explicitly labelled and export withheld rather than presented as complete. Existing shipping totals, status chips, export scope and write operations are unchanged by column rules. Uncapped schedule and availability lists filter their visible nonfinancial fields, suspending rules when adding/editing, with separate archived availability filters. No cost, customer phone, or operator facets added. Runtime acceptance remains outstanding.

### Verified/finalized invoice read views — group 8 continuation

The order-detail endpoint loads all order lines and bale references after resolving the order by company. Verified/finalized invoice rows support article, bale name, quantity and weight rules on a screen-only read view. Existing inline price editing is available only in the original unfiltered view; the original full signed/print table remains in document order and server exports and all totals are untouched. Finalized reference chips have their own article/order/company-scoped reference rules; explicit remove/exchange actions remain keyed by original bale ID. No price facets or new authorization. Runtime acceptance remains outstanding.

### Pressing history — group 9 continuation

The pressing report returns a server cutoff, stable detailed IDs and distinct grouped identities. Single-page complete results can filter immediately; multi-page results load an explicit fixed-cutoff snapshot with validated total, mode, page, page size, cutoff and unique identities (5,000-row/group ceiling). Column filters apply before local pagination; oversized or inconsistent data retains the normal server pages without partial facets. The company-session revision and cancellation are checked across the chain. Original live summary and Excel export use their existing scope. The separate scan correction panel always receives original server rows, and controls are disabled when managing scans. Active scanner, pressing target and stock-entry edit grids are unchanged. No CI/runtime verification claimed.


### Factory payroll directory and dispatch financial evidence follow-up (2026-12-11)

- Employee payroll and withdrawals: use the existing company-scoped complete employee-directory reader, preserving active-only payroll selection and the original withdrawal roster. Company-session revision is checked across pages and after response decoding. Filtered payroll display is separate from calculation/preview/posting, and balance filters are suspended for either withdrawal dialog. Salary and balances are not facet values. Incomplete employee lists retain the existing read behavior but do not offer column filters.
- Dispatch order financial report: scoped trip, charge and generated PO file evidence controls affect only displayed cards. Financial charge and PO controls require ready financial schema. Audit events require all cursor pages, no placeholder/error, last-page completeness and distinct source/event IDs. No amount, account, actor, or reason facets. Original summary, integrity checks, signed documents and export requests are unchanged.
- Pressing history: a changed report scope clears the previous snapshot request rather than resurrecting it when returning to an earlier scope.
- Source changes only: no CI/manual runtime tests run for these changes. Existing release qualification and outstanding route discovery remain open.

## Factory loading and dispatch scan routes

The three scan routes (`/factory/sales/loading/new`, `/factory/invoices/:id/loading-scan`, `/factory/dispatch-batches/:batchId/rides/:rideId/scan`) are mutation workflows. Every table on them was reviewed, and only one is an immutable completed-history table.

- **Qualified: Removed Bales log** on the container loading scan (`ScannedBalesPanel`). It reads `GET /api/factory/customer-orders/:id/bale-removals`, which resolves the order by the session company and returns every removal row with no limit or paging. It is an append-only audit log with no row actions. Reference, Article, Weight (number) and Removed on (local calendar date, matching the displayed time) filter the loaded rows. Removed by is an operator name and is not offered, as with the dispatch discrepancy findings. The removal-count badge keeps the full log count, and the rules reset when the order changes (scope `loading-removals:<orderId>`).
- **Excluded (workflow):** the loaded-bale groups and cards (remove and exchange actions), the Excel import preview, the finalize dialog's proforma comparison, the proforma progress panel and its live scan counts, the invoice scan's remaining lines, the active session bale list and the session bale dialog (remove actions), and the dispatch ride's scanned bales (remove actions) and proforma sidebar (live progress).
- **Excluded (mutation candidates):** the invoice scan's Loading Sessions history shows open sessions with a Resume action next to completed ones, so a filter could hide a resumable session during an active loading. It has one row per truck session per invoice and is not filtered. Its session and invoice exports are unchanged.

Focused check: `tests/ui/container-loading-scan-audit-panel.test.tsx` (log filter; no operator facet; count keeps scope) and `tests/ui/factory-container-loading-scan-behavior.test.tsx` (unchanged scan behaviour).

## Open-item reconciliation (ERP, Factory and Properties)

`/accounting/open-items`, `/factory/accounting/open-items` and `/properties/accounting/open-items` render one screen (`AccountingOpenItems`). The Factory and Properties routes are Developer-only, and the endpoints require Admin, Owner or Developer. The screen has two tables, one per view.

- **Qualified: rental due schedule** (Rentals area). It reads `GET /api/accounting/open-items/rentals?module&contractId&asOfDate`, which resolves the contract by the session company (or its linked company) and returns every due month from the contract start to the as-of date, with no limit or paging. Due month, Due date and Status filter the loaded rows. Expected, Paid and Unpaid are amounts and are not offered. The contract totals (expected, paid against due, outstanding, advance for other months) in the module's single currency stay on the full schedule, as does the existing Excel export. Rules reset when the module, contract ID or as-of date changes.
- **Excluded (workflow): customer, supplier and Factory supplier matching panel.** Each charge and settlement row is a candidate for the Use and Unmatch actions that post or void matches. Hiding rows would hide mutation candidates during an active reconciliation, and its per-currency totals are settlement scope. The panel and its export are unchanged.

Focused check: `tests/ui/accounting/open-items-rental-filters.test.tsx` (status filter, no amount facets, totals keep full scope, no writes).

## Groups 10–13: accounting workspaces, analytics, rentals and administration (2026-12-14)

Every table on these routes was inventoried from source. Each bullet below is either qualified (filters over a complete, company-scoped read with no amount facets) or excluded with its reason. Capped or paged reads are not filtered: header rules would describe only the loaded sample.

### Accounting workspaces — group 10

- **Qualified: consolidation member trial balance** (`/accounting/consolidation`, Factory and Properties copies; Trial balance tab). It reads `GET /api/accounting/consolidation/report` for the chosen member companies and period, with no limit. Company, Account and Class filter the loaded rows after the existing search and zero-balance toggle. Booked USD, Period movement, Elimination and Adjusted USD are not offered. Rules reset when the member selection, from date or as-of date changes.
- **Qualified: historical trial balance** (`/accounting/history`, Factory and Properties copies). It reads `GET /api/accounting/history/report` for the session company, with no limit. Account, Kind and Type filter the loaded rows. Opening, activity and closing debit/credit are not offered; the report summary keeps the full balance. Rules reset with company, from date or as-of date.
- **Qualified: rental accounting monthly rent / accrual / arrears** (`/accounting/rentals`, Factory and Properties copies). `GET /api/accounting/rentals/contracts/:id` returns every contractual month from the contract start to the as-of date. Due, Accrual evidence and Status filter; Expected, Paid and Outstanding are not offered and the contract totals keep the full schedule. Rules reset with module, contract and as-of date.
- **Qualified: cost-center summary report** (`/cost-centers`, `/factory/cost-centers`; report views). The summary holds every center, department, month and account for the chosen scope, companies and period, with no paging. Centers filter on Company, Center, Status and Entries; departments on Company, Department and Members; months on Month; accounts on Account and Entries. Expense, budget, variance, inventory and unallocated USD are not offered, and the report totals keep the full summary. Rules reset when the scope, companies or period change.
- **Excluded (workflow): cash/bank statement and posted-voucher movements** (`/accounting/cash-bank`). Each row is a Select/Unmatch candidate of the match workflow. The imported-statements picker and the upload preview (first 50 lines) are not tables.
- **Excluded: monetary FX.** Recorded exchange rates and cash/bank buckets are one row per currency (reference list and valuation summary with totals). Realized FX reads the 300 most recent matches (`limitedToMostRecent`) and carries Recognize posting actions.
- **Excluded (capped):** ERP inventory source audit (250 per source kind, `summary.truncated`), Factory production audit invoices and containers (latest 200), consolidation transfer legs (250 per company), historical voucher timeline (sample of 100), financial statements cash-flow source sample (250), fiscal review audit trail (250) and recorded closes (100), rental payment allocations (3,000 per contract with no truncation flag), cost-center report activity and center activity (paged 50).
- **Excluded (fixed summaries and statements):** GL vs cost comparisons, historical reconciliation evidence, professional financial statement sections, consolidation eliminations workpaper (balanced journal pairs), consolidation paired balances (pair review list), the accounting dashboard's top-8 details and top-12 budget-bridge centers (bounded top-N), budget-bridge months, rollout schema verification, native-currency control totals.
- **Excluded (workflow or not a table):** cost-center directory tree, historical allocation preview (Apply), allocation batches, rental guarantee vouchers, expense links (Void), contract picker, rollout reviews and phases, accounting toolbox links. Properties has no cost-center workspace; its rent payment split preview is a form and the ledger-monthly allocation schedule is already excluded above.

### Analytics and intelligence — group 11

- **Qualified: Factory Container Tracking** (production hub, container tracking). `GET /api/factory/invoice-container-tracking` returns every verified or finalized invoice with a container for the session company. Container #, Customer, Invoice, ETA and Invoice Status filter after the search box; Cost (USD) is not offered. The count, table and export follow the visible rows, as they already did for the search.
- **Qualified: All Factory Containers report** (`/factory/analytics`). `GET /api/factory/containers` returns the company's containers without a limit; opening-balance records stay excluded. Container #, Supplier, Status and Total KG filter after the period, supplier, status and search controls. Goods value is not offered. The count, weight and per-currency goods totals follow the visible containers, as with the existing controls; currencies are never combined.
- **Qualified: ERP container cost report** (`/analytics` Containers section outside Factory). `GET /api/reports/containers` returns every non-deleted container for the session company, or for the companies the user belongs to when All Companies is chosen (every company for Developers; a specific company needs membership), plus its authorized linked-trade rows, with no limit; the period and status are server parameters. Container #, Supplier, Company (All Companies view only), Status and Import Date or Offload Date filter after the supplier picker. Grand Total, Offloading & Extras and Total Container Cost are not offered, so the cost breakdown cannot be inferred from facets. Supplier groups, their subtotals, the summary cards and the TOTALS row follow the visible containers, as they already followed the supplier picker and as the All Factory Containers report does. Rules reset with company, period, status and company choice.
- **Qualified: location sales transactions** (`/analytics` Sales section outside Factory, Sales Details dialog). `GET /api/financial/sales/:locationId/transactions` is location-checked and returns every non-optional sales voucher and completed retail sale of the session company for that location (or the credit-sales group) and period, with no limit. Date, Customer, Payment Account, Items and Quantity filter; Amount is not offered. Total Transactions, Total Quantity and Total Amount follow the visible transactions. Rules reset with company, location and period.
- **Qualified: broker payments and conversions** (`/factory/broker-visual-statement`). The statement response holds every payment in the date window. Date, Type, Supplier / Details, Currency and Notes filter; Amount, FX rate and USD are not offered. TOTAL PAID and the balance summary keep the full window and each currency pool stays separate. Rules reset with broker and window.
- **Qualified: Factory supplier statement Account Ledger** (`/factory/parties`, Suppliers section, a supplier's statement). `GET /api/factory/suppliers/:id/statement` returns every container purchase, payment, voucher payment, FX settlement and opening-balance commission of the supplier for the session company, with no limit. Date, Type, Reference, Status and Details filter the rows the All/Today/Yesterday/This Month/This Year toolbar keeps; the Reference facet uses the bare payment or voucher reference, without the native amount and rate shown in the cell. Amount and Balance are not offered. Running balances are computed over the whole ledger before the date toolbar and any rule, so a visible row keeps its true balance. The Total Purchases, Total Payments and Balance cards, the Net Balance rows and the statement export keep the toolbar scope. Rules reset with company, supplier and date toolbar.
- **Qualified: Factory supplier statement FX Settlement Log** (same statement). The same response holds every FX transfer to or from the supplier for the session company (no limit). Date, Type (Internal Settlement, Transfer In, Transfer Out) and Currency filter; the native amount, rate and Cost (USD) are not offered. The table has no totals. Rules reset with company and supplier.
- **Excluded (non-table):** net position details (ERP, Properties, Factory), the Factory financial hub with its cashflow and profitability views, the financial snapshot, the ERP/Properties dashboard, mix optimizer, alerts and the MHD view render cards, charts or collapsible lists.
- **Excluded (ranked or bounded):** the supplier scoreboard is a ranked leaderboard (same rule as the worker totals leaderboard); sales by location and Factory POS by customer are aggregate summaries; the broker statement summary has three fixed rows; the net position reconciliation is a fixed component list.
- **Excluded (capped or paged):** Factory waste entries and the POS customer sales dialog read `sendBoundedList` legacy arrays cut at 100 rows; customer order analytics is server-paged (50).
- **Excluded (workflow):** waste dispatch bale selection; currency pools and linked-exposure FX convert actions. Linked Supplier Exposure is a complete, company-scoped list (`buildLinkedSupplierGroups`: every sub-supplier with the broker as parent), but each row carries a Settle to Pool FX conversion action and its only data column is a per-currency balance list, so it is a settlement workflow, not a filterable table.
- **Export-only reports** (documented, no table): Supplier Usage Report, the Supplier Partner sales-form export, the group net position workbook and the analytics export menu.

### Rentals — group 12

- **Qualified: Payments Log** (`/properties/rentals` payments, `/factory/rental/payments`, `/erp/rental/payments`; one shared page per module). `GET {apiBase}/payments` returns the complete company payment history. Date, Client name, Unit, For month, Notes and Daybook filter after the toolbar filters; Amount is not offered. The count, totals, copy and export follow the visible receipts, as they already did for the toolbar. A header rule counts as a filter: Hassan Properties' full-history reconciliation and "Copy Full History" are offered only when no filter of any kind is active, and the single-USD-basis and incomplete-history export guards are unchanged.
- **Qualified: Factory and ERP units directories** (`/factory/rental/{warehouses,shops}`, `/erp/rental/{warehouses,shops}`; the page shared with Properties, whose directory was already qualified). `GET {apiBase}/units` returns the complete company list with no limit: owned active units of the module and type, on Shops also the company's own internal warehouse leases and active contracts other companies link to this company. The Properties-only gate is lifted; Unit, Dimensions and Tenant filter, and vacancies are the blank-tenant rows. Rules for the special rows:
  - **Location-group rows** are not data rows: a group shows only while one of its units is visible, units keep their order within the location, and the Factory Shops group count reads "1 of 3 units" while a rule is active.
  - **Internal-lease rows** (Internal badge, the company's own warehouse) filter by their tenant and unit like any other row and stay manageable.
  - **Shared rows** (Shared badge, another company's contract) filter, but are never selectable or deletable; bulk payment acts only on visible, manageable contracts, and a rule drops hidden contracts from the selection in every module.
  - **Prepaid Credit**, Outstanding, Monthly Rent, Guarantee and Scheduled are not offered. The KPI cards (units, rent, guarantee, paid, outstanding, credit) keep the full directory, as in Properties.
- **Excluded:** the per-contract month ledger and its posted, scheduled and guarantee payment lists (the unit detail dialog) are per-contract statements whose print copy must keep every row; bulk payment amounts and the Hadi unlink preview are workflow or repair. There is no separate assets or vacancies table: vacancies are the blank-tenant rows of the units directory.

### Administration, repair and Supplier Partner — group 13

- **Already qualified:** orphaned records → archived stock groups, and inventory repair discrepancies after an applied repair.
- **Excluded (editors and workflow):** user cards, role permission matrix, page visibility tree, FX rates editor, bulk rename, clean empty accounts, data tools, account group tree, translations, bale product images, customer logos, label banners, chatbot users and applied patches, intercompany links, file storage (delete actions), deleted items (restore/purge selection), orphaned vouchers and location vouchers (bulk delete), inventory value repair, balance repair scans, account transfer, company data reset and the conflict center.
- **Excluded (live, capped or paged):** active users (live presence), audit log (server-paged 50), merge history (50/200 with unmerge actions).
- **Excluded (diagnostics):** import-cycle component breakdowns, reconciliation and container audit, convergence findings, deleted voucher entries (balancing journal).
- **Supplier Partner:** `/sp`, `/sp/opening-stock`, `/sp/aliases` and `/sp/golden-coast` redirect to `/sp/reports`, whose Profit tab is a fixed P&L summary and whose sales form is export-only. `/sp/setup` and the migration routes are forms. No table.
- **Unknown discovery:** every `/accounting/*` and `/factory/accounting/*` route, `/cost-centers`, `/factory/cost-centers`, `/factory/waste-dispatch`, `/factory/intelligence/mhd-view`, `/net-position-details` and `/properties/net-position-details` are absent from the permission page catalog. They are now source-qualified in this section; their role gates are the router's (`FactoryRoutes`, `PropertiesRoutes`, `ErpRoutes` guarded `R(path, true)`) and the Admin/Owner/Developer server checks.

Focused checks: `tests/ui/accounting/consolidation-trial-filters.test.tsx`, `tests/ui/accounting/historical-trial-filters.test.tsx`, `tests/ui/accounting/rental-accounting-period-filters.test.tsx`, `tests/ui/cost-center-report-filters.test.tsx`, `tests/ui/factory/containers/container-tracking-refs.test.tsx`, `tests/ui/factory-all-containers-filters.test.tsx`, `tests/ui/erp-container-cost-report-filters.test.tsx`, `tests/ui/location-sales-transactions-filters.test.tsx`, `tests/ui/factory/factory-statement-column-filters.test.tsx`, `tests/ui/rental-payments-log-filters.test.tsx`, `tests/ui/factory/factory-supplier-ledger-filters.test.tsx` and `tests/ui/rental-units-directory-filters.test.tsx` (each: rule narrows rows, no amount facets, totals keep their documented scope, no writes).

Nothing is still open in these groups.
