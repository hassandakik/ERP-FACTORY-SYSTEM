# Unified date navigation

Phase 1 implements the shared UI foundation. It does not migrate existing pages or change any API, stored transaction date, tenant scope, permission, posting lock, or accounting calculation. The feature branch is intentionally kept separate from main until the later phases are reviewed together.

## Migration contract

- Wrap the existing picker with `PeriodDateNavigation` for a report range, or use `DateNavigation` for single dates or other controlled controls. Both render the same previous/next buttons used by the Daybook design.
- Supply `scopeKey` using the workspace, selected company, and active route/tab identity; changing it invalidates a pending F2 dialog. Set `active` only on the visible eligible query filter. Where multiple visible filters exist, mark at most one primary. Focus inside a specific control takes precedence. Ambiguous registrations fail closed.
- Select the unit explicitly: day for a custom range and Daybook, week for weekly reports, month for monthly reports, year for yearly reports. Keep the unit after navigation changes the filter preset to custom. Calendar-aligned month/year ranges preserve their end boundary. Other month/year dates clamp to the destination month. Day/week moves preserve the exact day span.
- Pass existing date restrictions as ISO dates in `bounds`. An invalid or out-of-range result does not partially update the filter. The browsing controls step from local today when All Time or empty, subject to the same bounds. F2 accepts the saved date order with or without separators, plus ISO dates. Native day and month inputs inside registered filters accept shortcuts unless partially edited. F2 anchors a bounded range to the selected date while preserving the day span; one-sided ranges retain the empty boundary.
- Do not mount independent keyboard listeners or publish app-wide date-jump events. Never mount a scoped filter on a transaction date editor. Use `data-date-navigation-ignore` for custom key-owning surfaces (photo zoom, scanner controls, editable grids).
- Use the page's existing state setter and query/export paths. Do not dispatch writes from a date navigation callback. Company-local today and allowed dates remain supplied by the caller.

## Phase 1 checks

Co-located Vitest tests cover date arithmetic, invalid/empty ranges, bounds, keyboard and numpad keys, editable targets, dialogs, unsaved edits, focused/primary/hidden controls, cleanup, visible buttons, scoped F2, scope changes, and (in Phase 5) no F2 on screens without a browsing control. The full route-by-route rollout and live browser acceptance are later phases.

Connector compatibility: UI-only report filter controls are excluded from connector operations. No route, access rule, permission, service contract, or tool activation is changed. The pinned compatibility audit is unchanged.

## Phase 2 — existing date shortcuts

Migrated ERP and Properties Daybook (shared page), Factory Daybook, POS Daybook, Sales Report, Transaction Journal, Factory Waste, Bales History and Production Overview. All these views now use the same scoped keyboard registration and previous/next controls. Existing Daybook and Production button IDs and Bales History toolbar IDs remain stable. The Bales History overview date stays linked to the toolbar's single controlled date; the toolbar owns the navigation buttons.

Daily views preserve their prior one-day stepping of both range endpoints. F2 selects one calendar day, which preserves existing Daybook and Sales Report behavior and makes the remaining migrated views consistent. All Time remains unbounded on a step (F2 can select a day). Production Overview only registers its dates while its Production tab is active. The original query parameters, date state setters, search, company filters, exports and mutations are unchanged; all navigation occurs in read filters.

Removed the six previous keyboard implementations and redundant date stepping functions. The global legacy F2 dialog remains available for unmigrated report pages in phases 3 and 4. The feature adds no connector operation, permission or data mutation. Full repository CI and live testing remain for the final rollout.

## Phase 3 — report and statement period navigation

Migrated 48 report and statement source files (0 picker placements, including responsive alternatives) to `ReportPeriodFilter`. The original picker and parent callbacks remain controlled by the existing page. The new adapter selects day, week, month or year cadence from the existing preset, retains that cadence after a step emits a custom range, and supports parents that store only date endpoints. A manual custom range steps by day. Weekly and rolling-seven-day presets step by seven days; monthly and rolling-six-month presets step by one month; yearly presets step by one year. The original week/month/year-to-date boundaries are preserved rather than silently expanding partial periods. Monthly voucher drill-downs initially use month cadence for their explicit month range. All Time remains unchanged until a date is selected.

Existing legacy F2 consumers retain their single-day jump semantics, including Accounts' existing startDate/endDate URL synchronization. Newly navigable reports use range-preserving F2. All twelve migrated page/hook subscriptions are removed. The shared registration routes shortcuts to the visible focused filter or one primary filter; analytics' sales-location filter and attendance range export are secondary. The company-workspace transition signal cancels open F2 dialogs and resets report cadence, and route/entity/tab changes invalidate the corresponding pending dialog. Existing edit modes in the worker attendance report, stock transfers and the price list disable the added controls while in use. History dialogs retain the global overlay keyboard guard (buttons remain available for their own read-only period).

Existing bound restrictions, custom calendar, date state, export parameters, API queries, permission checks, mutations and posting safeguards are unchanged. This phase makes no backend, schema, permission or accounting changes.

### Migration inventory

- `client/src/pages/ClosingStockSummary.tsx`
- `client/src/pages/analytics/AnalyticsLegacy.tsx`
- `client/src/pages/agents/AgentStatementPanelView.tsx`
- `client/src/pages/ledger-vouchers/LedgerVouchers.tsx`
- `client/src/pages/location-vouchers/LocationVouchers.tsx`
- `client/src/pages/factory/bales-hub/MasterBaleFilters.tsx`
- `client/src/pages/stock-item-history/StockItemHistory.tsx`
- `client/src/pages/accounts/AccountStatementViewSection.tsx`
- `client/src/pages/factory/people/PersonAttendancePanel.tsx`
- `client/src/pages/stock-item-vouchers/StockItemVouchers.tsx`
- `client/src/pages/stock-in-sales-report/StockInSalesReport.tsx`
- `client/src/pages/ledger-monthly-summary/LedgerMonthlySummary.tsx`
- `client/src/pages/cost-centers/CostCentersCard.tsx`
- `client/src/pages/location-monthly-summary/LocationMonthlySummary.tsx`
- `client/src/pages/StockItemDetail.tsx`
- `client/src/pages/analyticslegacy/components/ContainerReportFilters.tsx`
- `client/src/pages/net-profit-report/NetProfitReport.tsx`
- `client/src/pages/netprofitdetails/NetProfitDetailsPageHeaderSection.tsx`
- `client/src/pages/sales-tools-hub/StockTransfers.tsx`
- `client/src/pages/factory/supplier-hub/FactorySupplierScoreboard.tsx`
- `client/src/pages/group-consolidation/GroupConsolidationScopeCard.tsx`
- `client/src/pages/retail/RetailSalesHistory.tsx`
- `client/src/pages/factory/stock-query-workspace/FactoryStockQueryWorkspace.tsx`
- `client/src/pages/accounts/AccountStatementViewAccountStatementPhoneHeader.tsx`
- `client/src/pages/factory/FactorySupplierReport.tsx`
- `client/src/pages/sp/SpReportsTabsSectionTabsContent.tsx`
- `client/src/pages/factory/kpis/FactoryKpis.tsx`
- `client/src/pages/factory/factorysheetsandsacks/components/MovementLog.tsx`
- `client/src/pages/optional-vouchers/OptionalVouchers.tsx`
- `client/src/pages/location-inventory/StockMovementDialog.tsx`
- `client/src/pages/sales-report-comparison/SalesReportComparisonHeader.tsx`
- `client/src/pages/stock-transfer-order/dialogs/StockMovementDialog.tsx`
- `client/src/pages/pos/pospricelist/PriceListToolbar.tsx`
- `client/src/pages/factory/workers-hub/FactoryAttendanceCommandCard.tsx`
- `client/src/pages/factory/factoryinvoices/FactoryInvoices.tsx`
- `client/src/pages/transporterstatement/TransporterStatement.tsx`
- `client/src/pages/item-market-analysis/ItemMarketAnalysis.tsx`
- `client/src/pages/factory/wastedispatch/components/DispatchHistoryPanel.tsx`
- `client/src/pages/analyticslegacy/components/SalesSectionPanelCards.tsx`
- `client/src/pages/stock-in-sales-report/StockInSalesReportComparison.tsx`
- `client/src/pages/factory/payroll-hub/FactoryEmployeeBonusesTabSection.tsx`
- `client/src/pages/analyticslegacy/components/FactoryAllContainersReport.tsx`
- `client/src/pages/factory/workers-hub/FactoryWorkerAttendanceReportSection.tsx`
- `client/src/pages/factory/factorycustomerstatement/FactoryCustomerStatementTab.tsx`
- `client/src/pages/supplier-profit-reconciliation/SupplierProfitReconciliation.tsx`
- `client/src/pages/unified-accounting-dashboard/useUnifiedAccountingDashboardState.tsx`
- `client/src/pages/factory/factoryshippingcontainers/components/ShippingDashboardOverview.tsx`
- `client/src/pages/factory/factory-worker-detail/FactoryWorkerDocumentsBalesPanel.tsx`

### Deliberate exclusions / later-phase work

- `client/src/pages/item-replacement/POSItemReplacement.tsx` clears replacement quantities on date change; do not register automatic date shortcuts on the draft-changing period picker.
- `client/src/pages/supplierprofitcheck/SupplierProfitCheckSetup.tsx` is a proforma setup workflow, not a read-only report filter, and explicitly hides custom inputs. Retain the existing picker until its workflow-specific safety is addressed.
- Standalone date/month inputs and specialized navigation (including the attendance report's separate month mode) remain in Phase 4. Full route acceptance, fallback cleanup and CI are reserved for Phase 5.

### Verification

Focused local Vitest: 47 tests passed across six suites (including report-specific cadence, repeated steps, open ranges, bounds, legacy F2, company/account transitions, secondary controls and edit blocking). Syntax and unresolved-local-name checks passed on all changed TS/TSX files; the existing focused core TypeScript configuration passed. A repository-wide typecheck could not be performed in the partial working copy (unavailable unrelated source dependencies); no remote CI was requested or invoked. No merge or deployment.


## Phase 4 — standalone controls and exceptions

Implemented native day/month/year and range adapters, collective month selection, F2 format conversion, focus identification and primary-comparison hints. Integrated independent browsing filters across factory, inventory, accounting, retail, reporting, audit and export screens. Protected the active pressing/attendance editors and the open-items matching draft; excluded scanner and zoom shortcuts. Preserved explicit operational dates and all posting/permission safeguards. See [the full native candidate inventory](unified-date-navigation-phase4-inventory.md) for individual decisions and intentional exclusions.

Verification: 58 focused local tests passed in eight suites, scoped TypeScript check passed, and all modified TS/TSX files passed syntax/unresolved-local-name checks. Full repository typecheck, live route acceptance and remote CI are deferred to Phase 5. No merge or deployment.


## Phase 5 — acceptance and regression

- The old app-wide F2 behavior and event bus are removed (the pinned shell retains an inert compatibility mount); F2 only applies to a registered visible read filter. Tests verify no F2 dialog on write-only/no-filter screens, separate rapid presses, held-key suppression, and touch-generated click handling.
- The ledger-vouchers integration test exercises actual F2 keyboard entry and verifies the endpoint and both query dates. Existing company-scoping and permission checks are not modified. The latest main changes are retained, including permission revalidation on factory daybook edits and mobile layout wrapping in bales history.
- The applicable PR checks are required; the full browser/route acceptance result is not asserted until verified. No production deployment or database changes are made.
