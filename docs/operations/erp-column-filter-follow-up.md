# ERP Excel-style column filters: follow-up plan

This checklist begins at completed snapshot `9f434bb154bacc4d445bcf8446c96cb19feecfc1`. It is the work queue after the first-batch release, not evidence that an unchecked table is covered. Use the [coverage register](erp-column-filter-rollout.md) for accepted behavior and the [page discovery map](erp-column-filter-page-discovery.md) for source ownership.

## First-batch release gates (owned by the release candidate)

- [ ] Reconcile the completed snapshot onto current `main` without dropping unrelated main or performance work; record every conflict and its resolution.
- [ ] Run TypeScript, build, focused filter suites, permission manifest/raw-SQL audits, server-paging fixtures, mobile/desktop parity checks, and relevant baseline regression suites.
- [ ] Exercise the no-cost Factory Dispatch close workbook with disposable fixture data only: successful close revision, Download/Skip, denied permission, failed close, wrong revision, incomplete manifest, four-column workbook, literal barcodes, totals, and no price/private fields. Never close a real dispatch or send a file.
- [ ] Reconcile the performance branch collision on Location Inventory and Factory Daybook. Preserve complete-set filtering/export/totals, chunked rendering, company switches, and mixed-currency date totals.
- [ ] Verify rollback is a single candidate revert and retain `dot/erp-wide-column-filters` plus this follow-up branch. Do not delete branches, bypass CI, merge, deploy, or touch production during qualification.

## Acceptance contract for every follow-up table

- Prove the authorized dataset boundary first. A complete, validated response may use the shared loaded-row adapter; a capped or paged response needs allowlisted predicates, facets, count, and stable sort before page slicing.
- Scope rows and query/header state by company, role, location/account/item and period as applicable. Facets must not expose denied rows, costs, currencies, or other protected values.
- Keep posted/running/opening/closing balances, inventory valuation, native currency, signed quantities, and summary cards on their established scope. A filtered subset must never silently revalue or repost data.
- Desktop and phone must use the same rules and final row IDs. Clear or intersect bulk selection/drafts when rules or authorization scope changes.
- Preserve each original full export/print/signed document unless it is explicitly a displayed-row export. Test exact row order and field redaction; do not alter sends or mutation flows.

## 1. ERP/Properties stock and location ledgers

Already qualified: `/stock-query` directory (Code, Name, Status; cost-redacted server paging), `/stock-transfers` directory, Stock Movement monthly summaries and transaction drill, full Location Monthly Summary sales projection, and monthly/yearly Location Vouchers. Keep these unchanged.

- [x] `/stock-query/:id` and `/properties/stock-query/:id`: Purchases (Container, Qty), Sales (Date, Location, Qty, Rate) and Current Inventory Locations (Location, Qty) filter after period/location toolbar scope. Purchase Rate/Amount and location Avg Rate/Total Value stay unfilterable until the endpoint has an explicit non-POS/cost-role contract. Totals and the export keep the original scope; see the [register](erp-column-filter-rollout.md#erp-and-properties-stock-query-item-detail).
- [x] `/stock-items/:id/history` and `/stock-items/:id/history/:year/:month`: both endpoints are company-checked and uncapped (twelve month buckets; the whole month), and closing balances are server-computed. Month and every Inwards/Outwards/Closing column filter loaded rows; the month view pins Opening Balance and keeps each row's server balance. See the [register](erp-column-filter-rollout.md#erp-stock-item-monthly-summary-and-month-vouchers).
- [x] `/stock-transfers/:id` and transfer revision/detail views: excluded with reasons, because there is no distinct read table. No `/stock-transfers/:id` route exists (`/stock-transfers` redirects to the Sales Tools Transfers tab), and opening a transfer goes to the already-qualified Daybook voucher view. The remaining surfaces are workflow or audit screens: the Edit Notes dialog, and on `/stock-transfer-order` the editable matrix, approval-request panel, recent approval batches, WhatsApp delivery reconciliation and revision history (action card lists, not tables). See the [register](erp-column-filter-rollout.md#erp-stock-transfer-details-and-transfer-order-panels).
- [x] `/opening-stock`, `/opening-stock/:groupId`, `/closing-stock-summary`, `/closing-stock/:groupId`, `/bale-ledger`, `/combined-inventory`: the four opening/closing pages filter their complete company-scoped group/item rows through one toolbar that is the same on desktop and phone. `/bale-ledger` filters Category, Product, Bales and Weight per section; Factory sell values stay unfilterable. `/combined-inventory` is only a redirect to Inventory → On The Way or Stock → Items. See the [register](erp-column-filter-rollout.md#erp-opening-and-closing-stock-and-bale-ledger).
- [x] `/inventory` and `/location-inventory`: `/location-inventory` redirects to Inventory → By Location. Its tables were already qualified (All Items, stock-group overview and item drill, combined view, movement dialog); the Negative Stock dialog now filters Item, Code, Qty and Location. The location card grid and WhatsApp delivery history (an audit card list with retry actions) are not tables. The On The Way and Containers tabs belong to group 2 (`/stock-otw`, `/containers`). See the [register](erp-column-filter-rollout.md#erp-inventory-hub-and-negative-stock).
- [x] `/factory/stock-query` and its detail: unknown separate Factory bale/product contract. Its current stock, pressed, sales and loaded tables do not share the ERP stock-item DTO; qualify Factory company/location and amount roles independently.

## 2. ERP/Properties containers and purchasing

Already qualified: `/containers` ordinary active/linked unsold list; `/offloads/:id` Stock Items; opened supplier Purchase Orders table. Full exports, totals and cost columns remain established exclusions.

- [x] `/containers`, `/sold-containers`, `/stock-otw`, `/tracking`, `/properties/containers`: qualify sold, SP/linked, at-port/truck-location and Properties list tabs separately; identify cursor/page boundaries before rules.
- [ ] Stock OTW → Combined view: `/api/inventory` is read one page at a time (the view says "Showing first N of M"), and the per-container detail queries are not company-keyed. Needs a complete or server-filtered source before any column rules.
- [x] `/containers/:id`, `/properties/containers/:id`, `/properties/containers/:containerId/verification`: item, charge, verification, allocation and lifecycle tables; preserve immutable posted receipt/value totals and role-hidden costs.
- [x] `/suppliers/:supplierId/proformas`, `/properties/suppliers/:supplierId/proformas`, `/po-import`, `/properties/po-import`, `/purchase-orders/:id/edit`, `/properties/purchase-orders/:id/edit`: distinguish read-only PO/proforma/import-review tables from editable lines. Preserve original supplier/full-document exports.
- [x] `/container-trading`, `/linked-trades`, `/properties/container-trading`, `/properties/linked-trades`: unknown discovery. Inventory exact tables, currency/cost scope, paging and signed-document behavior before implementation.

## 3. ERP sales, POS documents and profitability reports

- [x] `/sales-report`, `/sales-report/detail`, `/sales-report/comparison`: enumerate summary and line-item tables; apply criteria before report paging/grouping and retain report totals and signed exports.
- [x] `/stock-in-sales-report`, `/supplier-profit-reconciliation`, `/supplier-profit-check`, `/item-market-analysis`: bespoke aggregate queries; prove customer/item/supplier and cost authorization before facets.
- [x] `/pos`, `/pos/edit/:id`, `/pos-import`, `/pos-item-replacement`: qualify only independently read-only history/result tables. Cart, posting, replacement selection and import-edit grids are workflow exclusions. All four are editors, a pre-post import preview or a replacement selection; see the [register](erp-column-filter-rollout.md#erp-pos-screens-and-factory-pos-sales-history).
- [x] `/factory/pos` and Properties sales equivalents found during discovery: unknown source ownership; do not reuse Retail/POS adapters without company, currency and stock-posting proof. No Properties sales/POS routes exist. The Factory POS Sales History now reads every structured page and filters Sale #, Date, Customer and Status only when complete; see the [register](erp-column-filter-rollout.md#erp-pos-screens-and-factory-pos-sales-history).

## 4. ERP/Properties accounting auxiliaries

Already qualified: primary Account Directory, opened ERP/Properties statements, EUR statement, monthly ledger summaries, voucher drilldown, and ERP/Properties Daybook detailed/condensed tables.

- [x] `/accounts` and `/properties/accounts`: Find Voucher, auxiliary statement/wallet tables, dialogs and rental-allocation preview. Preserve running balances computed before filtering and full statement exports/prints. The remaining surfaces are a capped search, forms, repair rows, a Developer-only reconciliation and a short allocation schedule, all excluded; see the [register](erp-column-filter-rollout.md#accounts-auxiliaries-and-optional-vouchers).
- [x] `/optional-vouchers`, `/factory/optional-vouchers`: qualify read lists only; creation/edit/posting remains out of scope. Date, Type and Description filter the complete draft list; see the [register](erp-column-filter-rollout.md#accounts-auxiliaries-and-optional-vouchers).
- [x] `/voucher-detail/:voucherId`, `/properties/voucher-detail/:voucherId`, `/factory/voucher-detail/:voucherId`: inventory line/history tables separately from immutable voucher document output. Items filter Name of Item and Quantity with unchanged document totals; Ledger Entries (the balancing journal) are excluded. See the [register](erp-column-filter-rollout.md#voucher-detail-and-the-all-daybook-journal).
- [ ] Transaction journal/search routes discovered inside accounting toolboxes: unknown caps. Require pre-page predicates and explicit native-currency fields. Discovery: the toolbox workspaces belong to groups 10 and 13; Find Voucher is a 100-result search (excluded). `/transaction-journal` reads `/api/global/transactions` in server pages of at most 200 and still needs server header predicates before the page; see the [register](erp-column-filter-rollout.md#voucher-detail-and-the-all-daybook-journal).

## 5. Party, supplier, customer and transporter directories

Already qualified: Factory Transporters directory; shared ERP/Properties customer/supplier statement; Factory supplier-intelligence and broker container tables; POS customer directory/statement.

- [x] `/suppliers`, `/properties/suppliers`: main directory plus supplier Ledger, Returns, settlements and remaining dialog tables. The Purchase Orders tab is already qualified; do not rework it. Directory and Transactions tab qualified; the Developer archive and returns batch breakdown are excluded, and the 200-batch returns history stays a gap. See the [register](erp-column-filter-rollout.md#erp-and-properties-supplier-directory-and-ledger).
- [x] `/customers`, `/agents`, `/parties`, `/factory/customers`, `/factory/agents`, `/factory/parties`, `/factory/contacts`: enumerate directories and statement/payment tabs. Treat each currency wallet separately. ERP customer directory and statement, Factory customer directory and statement, and Factory contacts are qualified; the Factory suppliers directory and agent picker are card lists (excluded); the ERP `/parties` hub's other tabs are Suppliers (qualified) and Profit Check (group 3). See the [register](erp-column-filter-rollout.md#erp-customers-factory-customers-and-factory-contacts).
- [ ] Agent statement (`/agents`, `/factory/agents`): the ERP read gets only the bridge's first 100 rows of `/api/accounts/:type/:id/transactions`. Needs the complete-chain client before the shared table gets column rules.
- [x] `/factory/transporters/:id` or opened transporter statement/payments where rendered: preserve full charged/paid/outstanding balances and no-cost role behavior. No `/factory/transporters/:id` route exists; the statement opens inside `/factory/transporters`. Date, Type and Description filter the complete statement with unchanged server balances, totals and print copy; the charge/payment dialogs are forms. See the [register](erp-column-filter-rollout.md#factory-transporter-statement).
- [x] `/factory/supplier-report`, `/factory/supplier-statement`: qualify settlement/commission/payment tables by native currency; never mix USD, ZMW or EUR facets/totals. The report is export-only; the statement's currency pools were already qualified and its Commission Earned table now filters with a Currency facet and unchanged totals. See the [register](erp-column-filter-rollout.md#factory-supplier-report-and-supplier-statement).

## 6. Factory raw stock and location inventory

- [x] `/factory/location-inventory` and mockup route: Book Stock, Available Stock, regular and special product tables are distinct. Prove full source or add server paging; preserve proforma/book scope and cost-role export fields. Book stock was qualified in the first batch; the zero-stock view now keeps its rules once the uncapped catalog has loaded; Available Stock (proforma selection) is a workflow exclusion. See the [register](erp-column-filter-rollout.md#factory-location-inventory-zero-stock-view-available-stock-and-the-rest-of-the-page).
- [x] `/factory/raw-stock`, `/factory/stock`, `/factory/stock-history`, `/factory/opening-stock`, `/factory/closing-stock` routes found in source: enumerate receipts/openings/history/reconciliation tables and their signed quantities. Raw stock sources, mix batches and the supplier history dialog are qualified; recalculate (repair), opening-balance edit (form) and the workflow dialogs are excluded; the other four routes do not exist. See the [register](erp-column-filter-rollout.md#factory-raw-stock-mix-batches-and-raw-material-history).
- [x] Factory Stock Query current-stock/pressed/sales/loaded detail tables (done with `/factory/stock-query` in group 1): use a Factory-specific contract and company/location authorization; do not expose rate/value facets to denied roles.
- [x] Allocation/reconciliation tables under Factory inventory hubs: unknown discovery; separate read-only results from repair or posting actions. The V5 stock allocation overview is qualified (complete read, read-only rows); its container actions, the proforma builder/editor and `/factory/inventory-repair` are workflow or repair. See the [register](erp-column-filter-rollout.md#factory-stock-allocation-v5-and-inventory-repair).

## 7. Factory bales and Bale Explorer histories

Already qualified: `/factory/bale-products` active and hidden product tables, with role-gated prices and selection clearing.

- [x] `/factory/bales`, `/factory/bale-history`, `/factory/bale-ledger`, `/factory/stock-bales`: qualify bale lists and histories by complete company/location/product scope; retain barcode/label actions and exact quantities. The routes in source are `/factory/bales-hub` (Bale Explorer), `/factory/bales-history`, `/factory/stock-bale-list`, `/factory/bale-tracking` and `/factory/bale-ledger` (a redirect to the production report, group 9). The Stock Bale List and the Barcode Lookup article references are qualified; bale tracking is a single-bale search (excluded). See the [register](erp-column-filter-rollout.md#factory-bale-lists-barcode-lookup-and-the-bale-explorer-tabs).
- [ ] Bales History (`/factory/bales-history`, Bale Explorer History tab) and Master Bales: both lists are server-paged (100 and 50 rows per page). Rules need server-side predicates before they can be added.
- [x] `/factory/bale-relabeling`, `/factory/bale-relabeling/wipers-re-entry`, `/factory/merge-bale-products`: only read-only result/history tables are eligible; relabel, merge, scan and print-selection grids are workflow exclusions. No eligible table: the relabel upload preview, the wipers re-entry cart, the merge picker and `/factory/reprint-labels` are workflows, and Recent Relabeling Sessions is a fixed 10-session window. See the [register](erp-column-filter-rollout.md#factory-bale-relabeling-merge-reprint-and-the-product-bale-drilldowns).
- [x] Monthly product/location/worker bale drilldowns under production matrix routes: confirm paging and reuse only exact product/worker/date scalar projections. The product/location month and all-months bale lists (`/factory/bale-product-history/...`) are qualified; the yearly overview is a fixed 12-month summary. The worker and bale drilldowns under `/factory/monthly-production-matrix` move to group 9, which owns that route. See the [register](erp-column-filter-rollout.md#factory-bale-relabeling-merge-reprint-and-the-product-bale-drilldowns).
- [x] Unknown Bale Explorer tabs/condensed views: verify reachability in the rendered route before adding coverage. The Bale Explorer (`/factory/bales-hub`) has five tabs: History and Master Bales (server-paged gap above), Barcode Lookup (qualified), Products (already qualified) and Customer Loading (selection workflow, excluded). No condensed view is reachable.

## 8. Factory invoicing, loading and dispatch

The first release owns the no-cost Dispatch-close workbook regression. It does not qualify the surrounding operational tables.

- [ ] Factory invoice directory now filters the uncapped company/customer-scoped order list over permitted visible non-monetary columns, showing individual matching orders instead of changing group totals or saved order. The customer proforma summary cards and read-only detail lines filter their full datasets; editable line workflows remain unfiltered. Verified/finalized invoice detail now has a read-only filtered line view over the full authorized order lines, while original complete signed and print rows remain untouched. Finalized bale-reference lookup filters full per-article reference lists without changing individual correction actions. The shipping active and completed directories now follow complete page chains, preserve the original export/KPI scope, and filter before display pagination. Scheduled, availability and archived availability tables use their uncapped company-scoped reads; active schedule editors are never hidden by rules.
- [ ] `/factory/sales/loadings`, `/factory/sales/loading/pending`: pending invoice/status directories and pending loading cards now follow every summary page using count/page headers and stable ID tie-breaking, and only filter a confirmed complete list. Incomplete snapshots are labelled and not offered facets; active scanner/verification mutation grids are untouched. Extremely large/unstable snapshots still need server-side paging or a snapshot token.
- [ ] `/factory/dispatch-batches`, `/factory/dispatch-batches/:id`: batch detail now filters full Proforma Progress and read-only closed-batch truck rides. Active ride candidates remain visible, amount/driver facets are excluded, and batch totals are unchanged. The full developer-only active scan audit now has read-only reference, article, product, ride and weight filters before virtual rendering. The old batch directory is retired: `/factory/dispatch-batches` renders the active container loading scanner and is not an independent read list.
- [ ] `/factory/sales/loading/dispatch/:orderId...`: existing report manifest/discrepancy/trip tables already have scoped rules and separate full print rows. The comparison article table now filters before its 80-row display window, with unmodified reconciliation selections and summary. Read-only discrepancy findings now filter complete arrays before their display window, excluding operator names. Remaining detail tables need separate qualification; signed report/print output unchanged.
- [ ] Scan routes (`/factory/sales/loading/new`, invoice loading scan, dispatch ride scan) are mutation workflows; only immutable completed-history tables, if any, are eligible.

## 9. Factory production, workforce and payroll

- [ ] `/factory/production-report`, `/factory/production-summary`, `/factory/production-comparison`: Production Comparison now filters the complete product comparison, supplier comparison and daily supplier tables without changing KPI, cost visibility or export scope. Production Summary now filters the uncapped active-batch utilization and raw-stock read tables independently of its existing KPI and export calculations. Daily production category/product drilldown and mix-batch tables now have period- and company-scoped non-cost rules with original summary and export scope preserved.
- [ ] `/factory/monthly-production-matrix` plus product/worker/bale drilldowns: the uncapped worker/month aggregate response now filters Worker, each returned month, Weight and Total bales with shared mobile/desktop rules; matrix totals, workbook and drilldown navigation retain their original scope. Server-paged condensed and detailed bale drilldowns now use view-specific predicates, facets, filtered counts and stable sort before pagination, preserving full production totals. The main matrix now filters displayed item, article, category, each selected month and total over the complete company-scoped matrix, retains toolbar totals/exports, and prevents row-order mutations while rules are active. Runtime acceptance remains open.
- [ ] `/factory/employees`, `/factory/employees/:id`, `/factory/workers`, `/factory/workers/:id`, `/factory/insurance`: employee directory now filters Employee, Department and Status over a confirmed complete dataset: a legacy response with `X-Has-More: false`, or the complete structured page chain when the legacy response is capped. Unconfirmed, inconsistent or oversized snapshots remain unfiltered. Phone, salary and balance are excluded; original KPIs and exports remain unchanged. Worker payroll and advance histories, worker bale history, employee running statements, insurance member directory and member statements now filter their complete read arrays over non-financial fields while retaining original amounts, running balances, KPI and export scope. Per-person attendance and employee advances detail also now have date/status filters over their uncapped company-scoped reads. The employee directory cap is handled by structured paging with duplicate/count validation. Other unqualified history tables still need review.
- [ ] `/factory/payroll-hub`, `/factory/worker-payroll`, `/factory/payroll`, `/factory/production-bonuses`: Employee advance and bonus directories and read-only/completed worker payroll batches now filter non-monetary identity/date/status columns. Payable batches and production-bonus bulk decision candidates are kept intact. The admin-authorized production-target bonus history awards and worker statements also have scoped filters, without changing posted currency totals or workbook export. The weekly payment/approval selection table remains an operational workflow. The remaining payroll report routes and access coverage still need separate review.
- [ ] `/factory/stock-entry`, `/factory/pressing`, `/factory/finalize`: entry/finalization grids are workflows; qualify only separate immutable history tables.

## 10. Factory/Properties accounting workspaces

- [ ] `/factory/accounting/open-items` and `/properties/accounting/open-items`: customer/vendor open-item tables with posted balances and currency-specific settlement scope.
- [ ] `/factory/accounting/cash-bank`, `/properties/accounting/cash-bank`: cash/bank tables; preserve reconciled closing balances and account access.
- [ ] `/factory/accounting/monetary-fx`, `/properties/accounting/monetary-fx`: native/functional currency fields must be explicit; no cross-currency amount facets.
- [ ] Accounting rentals, consolidation, history, statements, fiscal review, dashboard and rollout routes in both apps: enumerate every rendered table and page cap. Shared labels do not prove a shared dataset.
- [ ] `/factory/cost-centers` and Properties allocation previews: preserve cost-center permissions and immutable allocations.

## 11. Analytics and intelligence reports

Already qualified within this family: supplier-intelligence currency-pool container tables and the broker visual statement container table. Their auxiliary ledgers remain open.

- [ ] ERP/Factory/Properties analytics dashboards: inventory genuine read tables separately from KPI cards/charts; top-N widgets need their defined bounded semantics, not a claim of full data.
- [ ] `/retail/reports`: Stock by Variant and Sales by Variant now have non-financial column rules for responses below the shared 2,000-row SQL cap. At the cap, filters are withheld and the screen explains how to narrow the report; full server-side filtering at/above the cap remains open. Low/out/slow/ranking widgets are bounded by their dashboard limit and remain unqualified. Dashboard KPIs and original CSV requests are unchanged. Source tests added; runtime acceptance not yet run.
- [ ] Factory supplier/broker settlements, broker payments/consolidated ledger and linked exposure tables: preserve each currency pool and commission basis.
- [ ] `/factory/net-position-details`, `/properties/net-position-details`, financial snapshot, profitability, cashflow, waste and supplier-score routes: bespoke report predicates; do not recompute signed totals client-side.
- [ ] Unknown chart drilldowns and downloaded-only reports: document as non-table or export-only rather than silently marking covered.

## 12. Rentals and asset operations

Already qualified: Properties Shops/Warehouses directory Unit, Dimensions and Tenant fields. Shared/internal references and bulk-selection safeguards are retained.

- [ ] `/properties/rentals` contracts, vacancies, assets and payment tables; keep billing/rent currency and contract totals unchanged.
- [ ] `/factory/rental/warehouses`, `/factory/rental/shops`, `/factory/rental/payments`: distinct Factory company loaders and payment histories; prove complete periods and currency before loaded-row filtering.
- [ ] ERP rental routes and account rental-allocation preview: identify exact tables and permission ownership.
- [ ] Rental Payments logs: retain incomplete-history and unverified-currency export guards; filters must not turn an incomplete period into an apparently complete total.

## 13. Administration, repair and Supplier Partner reports

- [ ] Settings directories (`/settings`, Factory/Properties settings, users, account groups, translations, images/logos/banners): qualify only complete read-only lists; inline edit/selection remains workflow scope.
- [ ] Repair/diagnostic routes (deleted/orphaned items, inventory/balance repair, conflicts, import diagnostics, company reset): result previews need bespoke authorization; mutation candidates must not disappear behind filters during an active repair.
- [ ] `/sp`, `/sp/golden-coast`, `/sp/reports`: inventory report tables, company ownership, currencies, caps and exports before implementation.
- [ ] `/sp/opening-stock`, `/sp/aliases`, `/sp/setup` and migration routes: separate read-only reference/result tables from imports, mappings and writes.
- [ ] Literal routes absent from the permission catalog remain **unknown discovery** until rendered and source-qualified; add them to the discovery map before claiming family completion.

## Release-branch collision and rollback checklist

- [ ] Rebase/merge follow-up work only after the first release commit is final; never copy unfinished local patches into the release candidate.
- [ ] Add the delayed Retail catalog request test: pending same-company filtering may show prior authorized rows read-only, but a company switch must clear stale rows, totals, facets and bulk actions.
- [ ] Re-run Location Inventory/Factory Daybook performance collision fixtures after either branch changes their loaders or renderers.
- [ ] Keep each family in independently revertible commits with its register update and focused evidence. A family is complete only when every distinct table above is qualified or explicitly excluded with a reason.
