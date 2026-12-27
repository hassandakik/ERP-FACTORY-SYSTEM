# Mobile audit, round 2 (2026-12-10): what is still not phone-friendly, and the plan

Follow-up to `docs/ui/erp-mobile-program.md` (Phases 1–10, R1–R7, A–J). This lists what is
still broken or awkward on phones after all of that work, and the plan to finish it.

## How this audit was done

- **Static audit, nothing rendered.** No database or build in this session, and no checks were run.
  Every route in every shell (ERP, Factory, Properties, POS, Retail, Supplier Partner) was compared
  with what the mobile harnesses visit (`scripts/verify-erp-mobile-program.mjs`,
  `scripts/verify-factory-mobile-browser.mjs`, `scripts/run-responsive-browser-smoke.mjs`,
  `scripts/lib/*mobile*`). All 2,315 page and component files were scanned for 30 phone
  anti-patterns, and each route's page was scored across its whole import tree. The top pages
  were then read by hand.
- **Confidence labels.** **Verified** means the code was read and the defect follows from it
  directly. **Likely** means the code strongly implies it, but it needs a look on a real phone
  before fixing. Counts come from pattern matching. They are close, not exact.
- Print, PDF, image and WhatsApp templates are out of scope, as in the existing contract.

## Top 12 problems (fix these first)

| # | Problem | Where | Severity | Confidence |
| - | ------- | ----- | -------- | ---------- |
| 1 | Checkboxes, switches and radios are stretched into 16×44px bars and 44px circles | All Factory and POS pages; every phone dialog in every shell | High | Verified (CSS), check visually |
| 2 | Card lists trapped in 300–650px inner scroll boxes | 13 page sections (Group Consolidation, Stock-In & Sales, Container Verification, Proforma progress, Bulk Bonus, IC PO Import) | High | Verified |
| 3 | **Retail module never rendered at phone size** by any harness | `/retail/*` (inventory, product, POS, stock count, history, reports, sack profitability) | High | Verified (coverage) |
| 4 | Reordering is drag-and-drop only, which does nothing on touch | Factory invoice ordering, Accounts arrange mode, Display Account Groups, Dashboard cash/payables | High | Verified |
| 5 | Fixed bottom bars cover the ERP bottom nav and have no home-indicator padding | Retail POS cart bar, Retail label bar, Factory POS, Customer Loading, Location Inventory footer, POS transfer detail | High | Verified |
| 6 | Factory and POS have no phone bottom nav, "More" sheet or phone page header | Factory shell, POS shell | Medium-High | Verified |
| 7 | 206 files use `type="number"` without `inputMode` (308 fields), so the full keyboard opens instead of the number pad | Everywhere, mostly Factory | Medium | Verified |
| 8 | `autoFocus` opens the keyboard on dialog open and inline-cell edit, covering half the sheet | 69 places | Medium | Verified |
| 9 | Dense automatic cards (10–20 fields per card) from very wide tables | 44 files | Medium | Verified |
| 10 | Card fields still clipped by desktop `max-w-[90px] truncate` caps | 38 places | Medium | Verified |
| 11 | Filter bars with 5–13 controls and no phone filter sheet | ~12 screens, mostly Factory | Medium | Verified |
| 12 | Cramped forms and grids: 2-column dialog forms, fixed 3+ column grids, 160–280px fixed controls | 22 + 56 + 36 places | Medium | Verified |

---

## Part 1: System-wide defects (one fix repairs many pages)

### S1. Checkboxes, switches and radios lose their shape (Verified, High)

`client/src/styles/mobile/mobile-browser-compat-layout.css` gives every `button` inside
`#main-content` **and inside every `[role=dialog]`/`[role=alertdialog]`** a 44px `min-height` on
phones. Radix `Checkbox`, `Switch` and `RadioGroupItem` render as `<button>`, and none of them
opt out with `data-compact-control`. The fix that redraws them (20px box or 24px track inside a
44px hit area, `erp-mobile-operations.css` lines 52–96) is scoped to `[data-erp-route]`. That
means:

- **Factory** (`data-factory-workspace`) and **POS** (`data-app-shell="pos"`) pages never get the
  fix. A 16px checkbox becomes a 16×44 bordered bar, and a switch track becomes a 44px-tall pill or
  circle. 67 Factory/POS files use these controls.
- **Phone dialogs in every shell, ERP included**, are portalled outside `[data-erp-route]`, so the
  fix misses them too. 42 dialog files use these controls.
- The Factory harness explicitly skips `role=checkbox` and `role=switch`
  (`scripts/verify-factory-mobile-browser.mjs` lines 488–489), which is why this was never caught.

**Fix:** move the checkbox/radio/switch block out of `[data-erp-route]` and scope it to
`:is(#main-content, [role="dialog"], [role="alertdialog"], [data-slot="sheet-content"])` for
every shell. Add a harness assertion that a checkbox's drawn box is square (± 2px).

### S2. Card stacks trapped in inner scroll boxes (Verified, High)

`mobile-card-table.css` releases a page's `max-h + overflow` box only when the `<table>` is its
direct child. `MobileCardsTable` renders a bare `<table>`, so it is released. `<Table>` wraps the
table in its own `div[data-table-scroll-region]`, so the outer page box is **not** released. On a
phone the cards then scroll inside a 300–650px window inside the page scroll.

Trapped (each is `<div className="max-h-[…] overflow-auto"><Table mobileLayout="cards">`):

- `pages/GroupConsolidationAccounting.tsx:171`, `:254`; `pages/GroupConsolidationMemberTrialBalanceCard.tsx:36`; `pages/useGroupConsolidationAccountingState.tsx:142`
- `pages/StockInSalesReportDetail.tsx:150`; `pages/StockInSalesReportSalesTable.tsx:18`; `pages/StockInSalesReportStockInTable.tsx:20`
- `pages/containerverification/ComparisonCards.tsx:76`; `pages/containerverification/SummaryCards.tsx:66`
- `pages/factory/factorycontainerloadingscan/ProformaProgressPanel.tsx:62`, `:139`
- `pages/payroll/BulkBonusReviewStep.tsx:91`
- `pages/poimport/PropertiesIntercompanyPOImport.tsx:143`

Page-level lists that are not tables (same trap, fix each one):
`pages/ChatbotSettingsTabsContentSection.tsx:98,186` (`ScrollArea h-[440px]`),
`pages/PurchaseOrderEdit.tsx:264` (`ScrollArea h-[400px]`), `pages/GroupConsolidationScopeCard.tsx:67`,
`pages/UnifiedRentalAccounting.tsx:196,248`, `pages/factory/FactoryLoadingDispatchLifecycleDispatchLifecycle.tsx:223`,
`pages/factory/FactoryLoadingDispatchScannerCardSection.tsx:218`, `pages/factory/MergeBaleProducts.tsx:186`,
`pages/factory/factory-containers/ContainerFormBody.tsx:82`,
`pages/settings/datatoolstab/SilentTransferValidationIssues.tsx:65`,
`pages/vouchers/stock-transfer-form/RetailTransferLinesCard.tsx:70`,
`components/stockitemdetailsdialog/StockItemDetailsDialogViewTabsContent.tsx:57`.

**Fix:** add `:has(> [data-table-scroll-region][data-mobile-cards="true"])` to the release rule.
For the non-table lists, add `max-sm:max-h-none max-sm:overflow-visible`. Extend the layout
contract (Part 4).

Also: 29 capped lists **inside dialogs and sheets** (Appendix G). These include the POS Return
dialog (`RetailReturnDialogContent.tsx:103,172`, 42vh and 38vh: two scroll areas stacked inside
a sheet), `LocationStockReportDialog.tsx:47`, `POSDialogs.tsx:116`, the Settings data-tools
dialogs and `NonBalePriorityManager.tsx:138`.

### S3. Fixed bottom bars (Verified, High)

| Bar | Problem |
| --- | ------- |
| `pages/pos/RetailPOSMobileCartBar.tsx:21` (`fixed bottom-0 z-30 … xl:hidden`) | On `/retail/pos` it **covers the ERP bottom nav** (in-flow, `sm:hidden`), so the phone loses navigation. No safe-area padding. |
| `pages/retail/retailInventoryActions.tsx:72` (label selection bar) | Same: covers the ERP bottom nav while barcodes are selected. No safe-area padding. |
| `pages/factory/factorypos/FactoryPosMobileSheets.tsx:159` | No safe-area padding (`py-2`), so buttons sit on the home indicator. |
| `pages/factory/CustomerLoading.tsx:191` (`z-50`) | No safe-area padding. Sits above toasts and sheets. |
| `pages/factory/factorylocationinventory/ProductFooterDialogs.tsx:106` | No safe-area padding. |
| `pages/pos/postransferorders/components/EditableTransferDetail.tsx:145` | No safe-area padding. |

`components/ui/factory-mobile.tsx:103` and `ProformaAddLine.tsx:193` already do it right.
**Fix:** one shared `PhoneActionBar` primitive. It sits above the shell's bottom nav (or the nav
hides while the bar is up), adds `pb-[max(0.75rem,env(safe-area-inset-bottom))]`, reserves
matching page padding, and uses a single z-index scale. Migrate all six bars to it.

### S4. Drag-only reordering (Verified, High)

HTML5 `draggable`/`onDragStart` does nothing on iOS or Android touch:

- Factory invoice and order grouping: `pages/factory/FactoryInvoicesSection.tsx:161,178`, `factoryinvoices/InvoiceGroupRow.tsx:52`, `InvoiceOrderRow.tsx:58`
- Accounts "arrange" mode: `pages/accounts/renderAccountTableRowGroup.tsx:42,157`
- Display account groups: `pages/accounts/DisplayAccountGroups.tsx:64`
- Dashboard finance panel (payables and cash order): `pages/dashboard/components/DashboardFinancePanelSection.tsx:196`, `…SectionContent.tsx:181`
- Monthly production matrix: `pages/factory/FactoryMonthlyProductionMatrixSection.tsx` (baselined matrix; desktop-only is acceptable if a phone notice is shown)

**Fix:** reuse `components/accounts/InlineOrderButtons.tsx` (already used by Net Position) to show
up and down buttons on touch screens (`touch:` variant) in each of these lists.

Related touch gaps: Factory status-builder tab rename works only by double-click or F2
(`factorystatusbuilder/components/TabLabel.tsx:60`). Add a rename item to a long-press or "⋯" menu.
Keyboard hint chips (`<kbd>`) show inside buttons on phones (`pages/vouchers/VoucherActionBar.tsx:177,199`,
`components/vouchers/VoucherEntriesTableSection.tsx`, `FactoryInvoiceLoadingActiveSession.tsx`,
`FactoryWorkerAttendanceReport.tsx`, `AccountSidebar.tsx`). The touch rule only hides `kbd` in the top bar.

### S5. Shell parity: ERP got the phone model, Factory and POS did not (Verified, Medium-High)

| Capability | ERP | Properties | Factory | POS | Retail (in ERP shell) |
| --- | --- | --- | --- | --- | --- |
| Bottom nav + grouped "More" sheet | ✅ | ✅ | ❌ sidebar drawer only | ❌ sidebar drawer only | ✅ |
| Compact phone `PageHeader` (inline Back, subtitle hidden, wrapped labelled actions) | ✅ | ❌ | ❌ | ❌ | ✅ |
| Checkbox/switch redraw (S1) | page only | page only | ❌ | ❌ | page only |
| Arabic 12px type floor | ✅ | ✅ | ❌ | ❌ | ✅ |
| Button `min-width: 44px` | ✅ | ✅ | ❌ | ❌ | ✅ |
| Phone filter sheet (`ErpMobileFilters`) adoption | 24 uses | 0 | 3 | 0 | 0 |
| Popover width clamp in landscape (> 639px) | ❌ | ❌ | ✅ | ❌ | ❌ |
| Global search on phones | ✅ | ✅ | ✅ | ❌ (`lg:flex` only, `PosShell.tsx`) | ✅ |

Non-ERP `PageHeader` (`components/PageHeader.tsx:192+`) on phones puts Back on its own row, uses
`text-xl`, always shows the subtitle, and adds `mb-5 pb-4`. That costs about 140px of the first
screen on every Factory page. Some Factory headers also hide button labels on phones and leave
bare icons (`FactoryPOS.tsx:59,69,83,88`: New Sale, History, Update, Save). Same pattern in
`ProductionRawStockHeader`, `FactoryOtwTrackingTable`, `FactoryPriceList`, `ScannedBalesPanel`,
`FactoryStockItemDetail`, `ProformaAddLine`, plus 6 POS files and 8 ERP/shared files.

### S6. Input and keyboard behaviour (Verified, Medium)

- `components/ui/input.tsx` sets no `inputMode`. 308 `type="number"` fields in 206 files (Appendix J)
  open the full keyboard. **Fix:** default `inputMode="decimal"` when `type="number"` (and
  `"numeric"` for integers via a prop). Blur on wheel. Add `enterKeyHint` for search and next.
- 69 `autoFocus` uses (Appendix C) open the keyboard the instant a phone sheet or inline cell opens.
  **Fix:** a `useDesktopAutoFocus()` hook, or have `Input` drop `autoFocus` when
  `(pointer: coarse)`. Keep it for scanner inputs (barcode fields must stay focused).

### S7. Card presentation details (Verified, Medium)

- **Width caps inside cards (Appendix H, 38).** Example: `pages/git-containers/ContainerTable.tsx:137,144,151,271`
  clip supplier, company, shop and BL to 90–110px in a card that has room for the full value.
  **Fix:** in `mobile-card-table.css`, `table[data-mobile-cards] td :is(.truncate)[class*="max-w-"] { max-width:none; white-space:normal }`.
- **Dense automatic cards (Appendix I, 44 files).** Worst cases: `components/financial/CostCenterReportsTables.tsx` (22 header cells),
  `pages/retail/RetailVariantReports.tsx` (20), `StockMovementDialog.tsx`, `SupplierMixSection.tsx`,
  `FactoryShippingContainersTable.tsx`, `FactoryInvoicesSection.tsx`, `DailyScanContent.tsx`, `ComparisonCards.tsx` (17 each).
  **Fix:** move to `ErpMobileRecordCard`: title, headline value, 4–6 key fields, and the rest behind "More details".
- **Text that only appears on hover (Appendix D, 34).** `truncate` plus `title={…}`. Touch screens never show the full value.
- **Odd KPI counts in 2-column phone grids** leave one lone half-width card (e.g. Edit Proforma V5's 5 KPIs,
  `EditProformaV5Drawer.tsx:24`). Span the last odd card across both columns.

### S8. Typography and density outside ERP (Verified, Medium)

55 lines still use 9–10px text (Appendix A), mostly Factory production screens (pressing hourly targets,
production bonus weekly sheet, loading scan, OTW tracking), POS barcodes (`RetailErpPosWorkspace.tsx:72,303`,
`RetailScanFeedback.tsx:103`), retail image badges, properties payments, and the Transaction Journal overview.

### S9. Cramped forms, grids and fixed widths (Verified, Medium)

- **2-column dialog forms that never collapse (22):** `factorypayrolltab/components/PayrollRunDialogs.tsx:31,51`,
  `git-containers/ContainerDrawerForm.tsx:147,184`, `containerdetail/components/ContainerDetailDialog1.tsx:29`,
  `ContainerDetailFreightDialog.tsx:40`, `FactoryEmployeeAdvancesTab.tsx:153`, `FactoryEmployeeAdvancesTabDialog.tsx:54`,
  `FactoryEmployeeBonusesTab.tsx:101`, `FactoryEmployeeWithdrawalsTabDialog.tsx:82`, `FactoryInsuranceDialogSection.tsx:77`,
  `FactoryInvoiceAddChargeParts.tsx:18`, `factory/daybook/EditEntryDialog.tsx:63`, `PostOffloadEditChargeFields.tsx:37`,
  `factory-suppliers/SupplierFormDialog.tsx:135`, `SupplierOtherDialogs.tsx:64`, `factory-worker-detail/dialogs/EndContractDialog.tsx:82`,
  `factoryworkers/FactoryWorkerEndContractDialog.tsx:76`, `useFactoryWorkerBonusesTabState.tsx:251`,
  `supplierprofitcheck/AddItemDialogForm.tsx:69`, `components/CreateMixBatchDialog.tsx:164`, `EditMixBatchDialog.tsx:114`,
  `chat-widget/POImportDraftFields.tsx:40`. → `grid-cols-1 sm:grid-cols-2`.
- **Fixed 3+ column grids (Appendix F, 56).** The worst is `components/SpOffloadDialogPostingPreview.tsx`: 13 rows of
  `grid-cols-3` account / Dr / Cr text in the SP offload dialog, unreadable at 320px. Others: mix batch dialogs,
  `MutationResultPanel.tsx`, `ProformaProgressPanel.tsx:175,242`, `payroll/WorkersTable.tsx:200`,
  `settings/CompanyDiagnosticCheckPanel.tsx:36`, `SystemToolsTab.tsx:146`, `DataToolsView.tsx:102`.
- **Fixed-width controls (Appendix E, 36).** Production bonus panels (`w-[165px]`–`w-[245px]`),
  production targets, `BalesHistoryBulkActions.tsx:47` (`w-[170px] h-7 text-xs`), `PosCheckoutStrip.tsx:83,94,155`,
  `StockOTWContentSection.tsx`, `AuditLogAuditLog.tsx`, `RolePermissionMatrix.tsx:139`. They leave ragged half-width rows.
- **Undersized icon buttons (Appendix B, 124).** `size="icon"` with `h-6`…`h-8`: the 44px height floor
  makes them 24–32px wide and 44px tall. Examples: the POS cart quantity stepper (`RetailPOSPanels.tsx:55,59,78`),
  Factory daybook row actions, file storage actions.

### S10. Filter bars with no phone filter sheet (Verified, Medium)

These screens show every filter inline on phones, which pushes results below the fold:

| Screen | Controls | File |
| ------ | -------- | ---- |
| Analytics (legacy) → Containers report | 13 | `pages/analyticslegacy/components/ContainerReportFilters.tsx` |
| Factory Master Bales | 10 | `pages/factory/FactoryMasterBales.tsx` |
| Closing Stock Summary | 8 | `pages/ClosingStockSummary.tsx` |
| Ledger Monthly Summary | 7 | `pages/LedgerMonthlySummary.tsx` |
| Factory Stock Query workspace | 6 | `pages/factory/FactoryStockQueryWorkspace.tsx` |
| Factory OTW Tracking tab | 6 | `pages/factory/FactoryOtwTrackingTab.tsx` |
| Ticket admin dashboard | 6 | `pages/tickets/TicketAdminDashboardContent.tsx` |
| Cost Center reports | 6 | `components/financial/CostCenterReportsControls.tsx` |
| Pressing History report | 5 | `pages/factory/PressingHistoryReportPressingReportFilters.tsx` |
| Customer Loading product toolbar | 5 | `pages/factory/CustomerLoadingProductToolbar.tsx` |
| Stock Report (Settings) | 5 | `pages/settings/StockReportSection.tsx` |
| Factory POS toolbar / Stock entry sidebar | 4 each | `factorypos/FactoryPosToolbar.tsx`, `bale-stock-entry/StockEntrySidebar.tsx` |

**Fix:** wrap each in `ErpMobileFilters` (make it shell-agnostic; it only depends on `useErpPhoneLayout`).

---

## Part 2: Page-by-page list

Routes are grouped by module. "Never rendered" means no harness opens the route, so nobody has
seen it at phone size. System-wide items from Part 1 apply on top of these.

### Retail (`/retail/*`): never rendered at phone size

| Route | Issues |
| ----- | ------ |
| `/retail/inventory`, `/retail/products/:id` | Never rendered. Catalog table (`RetailInventoryCatalog.tsx:222`, `min-w-[800px]`) relies on the `lg:hidden` alternative. Needs a look between 640–1023px, where neither branch is tuned. Label selection bar covers the bottom nav (S3). 9–10px image badges (`ProductImagesField.tsx:45,51`, `ProductVariantImages.tsx:42,48`). Supplier import preview and history are `min-w-[640–900px]` tables that become dense cards. |
| `/retail/pos` | Cart bar covers the bottom nav and has no safe area (S3). Quantity stepper buttons are 32px wide (`RetailPOSPanels.tsx:55,59,78`). Return dialog has two stacked inner scroll lists (`RetailReturnDialogContent.tsx:103,172`). `autoFocus` in the customer picker, approval, return and exchange dialogs. 10px barcode text. |
| `/retail/stock-count` | Never rendered. Session card and variance tables are automatic cards. `autoFocus` on the count input (`RetailStockCountCardSection.tsx`). Check the scanner focus loop on iOS. |
| `/retail/history` | Never rendered. Filters and column filter have no phone sheet. |
| `/retail/reports` (dashboard) | 8 KPI cards stack **one per row** on phones (`RetailDashboard.tsx:188,215`: `grid gap-3 sm:grid-cols-2`), about 900px of KPIs before any data. Use 2 columns. Ranking and stock tables are automatic cards. |
| `?sackReport=profitability` | Profit tables in `max-h-[62vh]` boxes (released, since it is `MobileCardsTable`). `RetailVariantReports.tsx` gives 20-field cards (S7). |

### Factory

| Route | Issues |
| ----- | ------ |
| `/factory/invoicing` (+ `?tab=loadings`, `pending`, `proformas`) | Highest risk score. Invoice and order grouping is drag-only (S4). Proforma progress panel trapped in 360px and 190px boxes (S2) plus `grid-cols-3` (`ProformaProgressPanel.tsx:175,242`). 7 `autoFocus` inline cells (shipping, agent, ETA, notes). 10px labels (`FactoryContainerLoadingScan.tsx:66,75`). Truncated metrics shown only via `title` (`InvoiceDashboardMetrics.tsx:59,64`). `?tab=invoices` is not in the harness. |
| `/factory/sales/loading/dispatch/:orderId[/:dispatchId]`, `/compare`, `/report` (6 routes) | **Never rendered.** No phone-specific code across ~30 files. Scanner card list capped at 420px (`FactoryLoadingDispatchScannerCardSection.tsx:218`), lifecycle list at 250px (`…LifecycleDispatchLifecycle.tsx:223`). Compare section cards come from a 900px, 17-column table. Report `grid-cols-3` (`FactoryLoadingDispatchReport.tsx:133`; print block, check on screen). |
| `/factory/invoicing/proformas/:id/edit`, `/factory/stock-allocation-v5/proformas/:id/edit` | **Never rendered.** Lines table is `min-w-[1120px]` (automatic cards, dense). 5 KPIs leave a lone card. No phone code in `EditProformaV5*`. |
| `/factory/sales/loadings` (`?tab=loadings`, `?tab=pending`) | Tabs not in the harness. Pending card renderer `autoFocus`. |
| `/factory/sales/pending-invoices/:id/verify` | Two cards tables in `max-h-[50vh]` wrappers (released by the `wrapperClassName` rule; verify). |
| `/factory/production-report` (daily production report) | Salary overview `grid-cols-3/4` (`SalaryOverviewEmployeeParts.tsx:72–87`, `SalaryOverviewSection.tsx:105–129`; baselined, but at 320px each column is about 70px). Status-builder rename by double-click only. 10px OTW pills. Mix batch dialogs `grid-cols-3`. |
| `/factory/production-bonuses` | Weekly sheet day and team cells at 10px. Desktop sheet is `hidden md:block`; the phone worker list is OK. 9 fixed-width selects (`w-[165–245px]`) in the method, rates, preview, checkout and manual payment panels. |
| `/factory/stock-entry` (+ `?tab=production-targets`, not in harness) | Pressing hourly targets: 4 lines of 10px text, `grid-cols-3` (`usePressingHourlyTargetsState.tsx:262`). Production targets fixed `w-[160–190px]` controls. Stock entry sidebar filters without a sheet. |
| `/factory/raw-stock`, `/factory/bale-products` | Create and edit mix batch dialogs `grid-cols-3` (×4). Offload dialog `grid-cols-3`. 14 numeric fields without `inputMode`. |
| `/factory/bales-hub` (`?tab=history` not in harness), `/factory/bales-history` | Bulk status select `w-[170px] h-7 text-xs` (`BalesHistoryBulkActions.tsx:47`, `BalesHistoryTableBodySection.tsx:135`). |
| `/factory/payroll-hub` (workers, employees, insurance) | 7 dialogs with 2-column forms (S9). 27 numeric fields without `inputMode`. `PersonFormDialog.tsx:51` capped at 70vh inside a sheet. |
| `/factory/containers-hub` | `MutationResultPanel.tsx:30–73` `grid-cols-3`. `PostOffloadEditChargeFields.tsx:37` 2-column. `ContainerFormBody.tsx:82` capped at 62vh. |
| `/factory/pos` | Header actions are icon-only on phones. Cart bar has no safe area. `max-h-[calc(100vh-24rem)]` (`FactoryPosCartTable.tsx:140`, `FactoryPosProductBrowser.tsx:62`) uses `vh`, which jumps with the iOS toolbar; use `dvh`. Toolbar has no filter sheet. |
| `/factory/location-inventory` | Product footer bar has no safe area. Rename dialog `autoFocus`. |
| `/factory/master-bales`, `/factory/stock-query`, OTW tracking | Filter bars without a sheet (S10). |
| `/factory/merge-bale-products` | 50vh capped list (`MergeBaleProducts.tsx:186`). |
| `/factory/daybook` | Edit entry dialog 2-column. Row icon buttons `h-7`. Description truncated with only a `title`. |
| `/factory/intelligence/production-hub?section=production-summary`, `supplier-hub?section=report`, `/factory/others?tab=sale-returns` | Not in the harness. |
| `/factory/cost-centers` (Developer) | Never rendered. 22-column cost center report cards. Filter controls without a sheet. |
| `/factory/location-inventory-mockup` | Developer mockup route. Delete it, or exclude it explicitly. |

### ERP / accounting / reports

| Route | Issues |
| ----- | ------ |
| `/accounting/consolidation` (+ factory and properties copies) | 4 trapped card tables (S2), scope card capped at 220px. |
| `/stock-in-sales-report` details | 3 trapped tables, `min-w-[1050–1100px]` (S2). |
| `/containers/:id/verification` | Comparison and summary cards trapped at 400px and 300px. 17-column comparison cards. |
| `/containers/:id` (container detail) | SP offload posting preview: 13 rows of `grid-cols-3` (S9). ERP POs `grid-cols-3` (`ContainerErpPurchaseOrders.tsx:103`). Detail and freight dialogs 2-column. 12 numeric fields. |
| `/accounts` | Arrange mode is drag-only (S4). Find Voucher tab `autoFocus`. |
| `/financial-overview` (dashboard) | Payables and cash ordering drag-only. `?tab=summary` not in the harness. |
| `/accounting/rentals` | Two 430–490px lists (`UnifiedRentalAccounting.tsx:196,248`). 11-column cards. |
| `/accounting/history`, `/accounting/production`, `/accounting/dashboard`, `/accounting/monetary-fx` | Dense 12–14 column cards. |
| `/analytics` (legacy) → containers | 13-control filter bar without a sheet. |
| `/ledger-monthly/:id`, `/closing-stock-summary`, `/location-monthly-summary`, `/stock-item/:id/history`, `/location-vouchers` | Period and year filters inline. `min-h-screen` roots (`LedgerMonthlySummary.tsx:92`, `LedgerVouchers.tsx:86`, `VoucherDetail.tsx:65`) use `vh` instead of `dvh`. |
| `/purchase-orders/:id/edit` | `ScrollArea h-[400px]` list (`PurchaseOrderEdit.tsx:264`). |
| `/chatbot-settings` | Two `ScrollArea h-[440px]` panes. |
| `/tracking` (GIT) | Card cells clipped to 90–110px (S7). Inline cells `autoFocus` (`InlineCells.tsx` ×4). |
| `/daybook`, `/transaction-journal` | Condensed row descriptions truncated with only a `title`. Journal overview "Transactions" label at 10px. Mobile daybook lock icon `h-7 w-7`. |
| `/vouchers` | `kbd` shortcut chips at 10px inside Save and Cancel. Create Account modal `autoFocus`. Transfer row action `h-8 w-8`. |
| `/tickets` (admin) | 6-control filter bar without a sheet. |
| `/settings` (all sections) | Data-tools dialogs: 7 inner scroll lists. `CompanyDiagnosticCheckPanel`, `SystemToolsTab`, `DataToolsView` `grid-cols-3`. Individual access rows capped at 28rem. File storage icon buttons. Remote support watch dialog uses `h-screen!` (use `dvh`). Screen feed 10px badges. |
| `/payroll` | Workers table `grid-cols-3` summary. Bulk bonus review trapped (S2). Row action `h-8 w-8`. |
| `/stock-transfer-order` | Matrix is baselined at `max-h-[500px]`. Needs a phone notice or a phone entry path. |

### POS shell (`role = POS`)

| Route | Issues |
| ----- | ------ |
| All | No bottom nav, no phone search, checkboxes and switches stretched (S1, S5). |
| `/` (sale), `/pos/edit/:id` | Checkout strip selects `w-[180px]` ×3 (`PosCheckoutStrip.tsx`). `PosMobileItemSheet.tsx:113` `grid-cols-3` (short metrics, acceptable). Location stock report and POS dialogs capped at 300px. |
| `/pos-transfer-orders` | Editable transfer fixed bar has no safe area. 10px label. Item search uses `onMouseEnter`-only hints (`ItemSearchPanel.tsx`). |
| `/pos-daybook`, `/pos-containers/:id` | Container tracking table `min-w-[1120px]` → dense cards. `title`-only truncation. |

### Properties

| Route | Issues |
| ----- | ------ |
| 11 detail routes: `/properties/containers/:id`, `…/verification`, `/properties/ledger-monthly/:id`, `/properties/ledger-vouchers/…`, `/properties/offloads/:id`, `/properties/purchase-orders/:id/edit`, `/properties/stock-query/:id`, `/properties/suppliers/:id/edit`, `/properties/suppliers/:id/proformas`, `/properties/voucher-detail/:id`, `/properties/vouchers/:id/edit` | **Never rendered** (the Properties sweep is static routes only). They inherit the ERP issues above (container detail, verification, PO edit). |
| `/properties/rentals` (`?tab=shops`, `warehouses`, `payments`) | Tabs not in the harness. 10px text in `PropertiesPaymentsPremium.tsx` and `RentalPaymentsLogRow.tsx`. 12-column ledger view cards (`property-rental/components/LedgerView.tsx`). |
| `/properties/stock?tab=items`, `?tab=query`, `/properties/po-import` | Not in the harness. IC PO import trapped table (S2). |
| All Properties pages | Non-ERP `PageHeader` (S5). |

### Supplier Partner (`/sp/*`)

Low risk: covered routes render, and no anti-patterns were concentrated here. `SpReports` (1,344
lines, no tables) and `/sp/setup` need a visual pass for the non-ERP header and filter density.

---

## Part 3: The plan

Order: shared fixes first (biggest reach, smallest diffs), then shell parity, then module passes,
then harness and contract hardening and a full re-certification. One PR per phase, as in phases A–J.

### M1: Shared primitives and CSS (one PR, roughly 300+ pages affected)
1. **Controls shape (S1):** rescope the checkbox/radio/switch redraw to `#main-content`, dialogs and sheets in every shell.
2. **Trapped card stacks (S2):** extend the release rule to `:has(> [data-table-scroll-region][data-mobile-cards])`.
3. **Card truncation caps (S7):** release `truncate max-w-[…]` inside card cells. Wrap long values.
4. **`Input` defaults (S6):** `inputMode="decimal"` for `type="number"`, blur on wheel, `enterKeyHint`.
5. **Phone autofocus policy (S6):** `useDesktopAutoFocus()` and an `Input` guard. Scanner fields opt back in.
6. **`PhoneActionBar` primitive (S3):** safe area, bottom-nav awareness, page padding, z-index scale.
7. **Hide `kbd` hints on touch** everywhere. Clamp popover width in phone landscape for all shells.
8. Replace `vh` with `dvh` or `--app-viewport-height` in the 10 page and component uses.

*Acceptance:* checkboxes measure 20×20 drawn inside 44×44 in every shell and dialog. No card
list sits inside a scroll box smaller than the page. Number fields show the number pad on iOS and
Android. Opening any dialog on a phone does not raise the keyboard (except scanners).

### M2: Shell parity (Factory, POS, Properties)
1. Factory phone bottom nav with 4 floor destinations (Stock Entry, Bales, Loadings, Daybook, adjusted to role) plus a "More" grouped sheet, reusing `ErpMobileNavSheet` with the Factory registry.
2. POS phone bottom nav (Sale, Daybook, Containers, Transfers, More) and phone search.
3. Extend `PageHeader`'s phone layout to Factory, Properties and POS: inline Back, subtitle hidden on phones, labelled wrapped actions, no icon-only actions.
4. Apply the Arabic 12px floor and button min-width to Factory and POS.
5. Make `ErpMobileFilters` shell-agnostic (rename it `MobileFilters`).

*Acceptance:* every shell has the same phone navigation model and header. No header action is icon-only on phones.

### M3: Touch alternatives
Up and down reorder buttons (`InlineOrderButtons`) on the 5 drag lists. A rename action for status-builder tabs. Tap-to-expand or wrapping for every `title`-only truncation (Appendix D).

### M4: Retail phone pass
Everything in the Retail table: 2-column KPIs, bottom-nav-safe bars, stepper sizes, bespoke cards for variant reports and supplier import, filter sheets for history and inventory, and a tuned 640–1023px layout for the catalog.

### M5: Factory sales and dispatch
Loading dispatch (6 routes), Edit Proforma V5 (2 routes), Invoicing (drag, proforma progress, inline cells), Customer Loading, Pending verify, Loadings tabs. Bespoke cards for the 17-column compare, invoice and shipping tables.

### M6: Factory production, payroll and stock
Daily production report salary overview phone layout, production bonuses (fixed widths, 10px text), pressing targets, mix batch dialogs, raw stock offload, bales history bulk actions, Master Bales and Stock Query filter sheets, the 7 payroll-hub 2-column dialogs, containers-hub panels, Merge bale products, Factory POS header and toolbar.

### M7: ERP accounting, reports and settings
The S2 page lists, the SP offload posting preview, container detail and verification, rentals accounting, legacy analytics, cost center, ticket admin and ledger filter sheets, settings data tools, dense accounting cards → `ErpMobileRecordCard`.

### M8: POS shell polish
Checkout strip widths, nested dialog lists, transfer detail bar, container tracking cards.

### M9: Properties
The 11 detail routes and the rentals, stock and PO-import tabs. Fix whatever the sweep finds beyond the inherited ERP items.

### M10: Forms, grids and density sweep
The 22 two-column dialogs, 56 fixed grids (Appendix F), 36 fixed-width controls (Appendix E),
124 undersized icon buttons (Appendix B), 55 tiny-text lines (Appendix A), odd-count KPI grids,
and the 44 dense card tables (Appendix I).

### M11: Harness and contract hardening, then re-certification
- **Harness coverage:** add a Retail suite (`--retail-company`). Add the 8 Factory routes (dispatch ×6, proforma edit ×2) and the 11 Properties detail routes (resolved from fixture data). Add the hub tabs not visited today (listed in Part 2), plus `/factory/cost-centers` for Developer.
- **Harness assertions:** stop skipping `role=checkbox` and `role=switch` (assert a square drawn box). Fail on any scroll container smaller than the viewport that holds cards. Fail when a fixed bottom bar overlaps the bottom nav or lacks safe-area padding. Fail on text under 11px in every shell.
- **Contract (`tests/ui/mobile-layout-contract.test.ts`):** flag `max-h-[…] overflow-*` wrapping a `<Table mobileLayout="cards">`. Flag `fixed … bottom-0` without `safe-area`. Flag `grid-cols-2`/`3` with 2+ inputs and no breakpoint inside dialogs. Flag `draggable` without a touch alternative, `autoFocus` outside the allowed scanner list, and `text-[9px]`/`text-[10px]` outside print templates. Each starts with a shrink-only baseline.
- **Certification:** full run at 320, 360, 393, 412, phone landscape, 768 and 1440 × EN/FR/AR for ERP, Factory, Properties, POS, Retail and SP, plus the R7 workflow probes. Then a physical iOS Safari and Android Chrome sign-off (keyboard, safe area, scanner, rotation) per `docs/ui/mobile-tablet-web-regression.md`.

## Implementation status

| Phase | Pull request | State |
| ----- | ------------ | ----- |
| M1 Foundations (touch controls, scroll release, inputs, dvh) | #3780 | Merged |
| M2 Shell parity (Factory/POS bottom nav, PageHeader, MobileFilters) | #3781 | Merged |
| M3 Touch alternatives to drag and hover | #3783 | Merged |
| M4 Retail | #3785 | Merged |
| M5 Factory floor and dispatch | #3786 | Merged |
| M6 Dialog forms, fixed widths, Factory filters | #3787 | Merged |
| M7 ERP grids, filters and dense tables | #3788 | Merged |
| M8 POS shell polish | #3789 | Merged |
| M9 Properties | #3801 | Merged |
| M10 Forms, grids and density sweep | #3803 | Merged |
| M11 Harness and contract hardening | (this change) | Merged |

M11 added the following:
- **Harness:** a `--retail-company` Retail suite, plus the Properties rentals and stock tabs, in `scripts/verify-erp-mobile-program.mjs`. The Factory browser check now measures Radix checkboxes and switches instead of skipping them.
- **Contract rules (shrink-only baselines):** in `tests/ui/mobile-layout-contract.test.ts`:
  - text under 11px
  - fixed bottom bars without safe-area or bottom-nav clearance
  - drag-to-reorder without a touch alternative
  - card tables inside a desktop `max-h` scroll cap
- **Fixed directly:** 32 capped card tables, so none needed a baseline entry.

Still open:
- The 34 tiny-text files and 5 drag-only files listed in the baseline (sidebar pin list, account arrange mode, production matrix).
- The 8 Factory detail routes and 11 Properties detail routes, which need fixture-resolved IDs in the harness.
- The full certification run (320–1440 × EN/FR/AR × every shell) against a seeded server.
- The physical iOS Safari and Android Chrome sign-off per `docs/ui/mobile-tablet-web-regression.md`.

---

## Appendix: full file lists

Generated by the audit scanner (pattern matches; print templates excluded). Line numbers are from
the commit this audit was written on.

### A. 9–10px text (55)

Below the 11px phone floor. Raise to `text-[11px]` (12px in Arabic) on phones, or hide the decoration on phones.

- `client/src/pages/barcodelookup/BarcodeLookupView.tsx:78`
- `client/src/pages/factory/FactoryContainerLoadingScan.tsx:66`
- `client/src/pages/factory/FactoryContainerLoadingScan.tsx:75`
- `client/src/pages/factory/FactoryDispatchOrderFinancialReview.tsx:221`
- `client/src/pages/factory/FactoryLoadingDispatchReport.tsx:136`
- `client/src/pages/factory/FactoryMonthlyProductionMatrixContent.tsx:79`
- `client/src/pages/factory/FactoryOtwTrackingTab.tsx:73`
- `client/src/pages/factory/FactoryOtwTrackingTab.tsx:203`
- `client/src/pages/factory/FactorySheetsAndSacksSection.tsx:91`
- `client/src/pages/factory/FactoryStockQuerySalesTrendChart.tsx:24`
- `client/src/pages/factory/FactoryStockQuerySalesTrendChart.tsx:29`
- `client/src/pages/factory/FactoryWorkerAttendanceGridRows.tsx:138`
- `client/src/pages/factory/PressingHourlyTargetCells.tsx:65`
- `client/src/pages/factory/PressingHourlyTargetCells.tsx:85`
- `client/src/pages/factory/PressingHourlyTargetCells.tsx:114`
- `client/src/pages/factory/PressingHourlyTargetCells.tsx:137`
- `client/src/pages/factory/dailyproductionreport/components/ProductionTabPanelSection.tsx:251`
- `client/src/pages/factory/factoryshippingcontainers/components/ShippingDashboardOverview.tsx:70`
- `client/src/pages/factory/factoryworkerattendancereport/components/AttendanceSummaryCards.tsx:40`
- `client/src/pages/factory/production-raw-stock/MixBatchListHeader.tsx:133`
- `client/src/pages/factory/productioncomparison/components/PeriodOverviewCard.tsx:95`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetDayCell.tsx:77`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetDayCell.tsx:82`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetDayCell.tsx:93`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetLinkedDailyProgress.tsx:240`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetTeamCell.tsx:110`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetTeamCell.tsx:116`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetView.tsx:238`
- `client/src/pages/factory/usePressingHourlyTargetsState.tsx:231`
- `client/src/pages/git-mockup/AgentCard.tsx:118`
- `client/src/pages/git-mockup/AgentCardReadOnly.tsx:37`
- `client/src/pages/git-mockup/AgentCardTable.tsx:49`
- `client/src/pages/git-mockup/AgentCardTransit.tsx:111`
- `client/src/pages/git-mockup/WorkbookBlock.tsx:104`
- `client/src/pages/location-inventory/StockGroupItemsView.tsx:83`
- `client/src/pages/pos/PosTransferOrdersContent.tsx:75`
- `client/src/pages/pos/RetailErpPosWorkspace.tsx:72`
- `client/src/pages/pos/RetailErpPosWorkspace.tsx:303`
- `client/src/pages/pos/RetailScanFeedback.tsx:103`
- `client/src/pages/properties/RentalPaymentsLogRow.tsx:101`
- `client/src/pages/properties/property-rental/components/PropertiesPaymentsPremium.tsx:106`
- `client/src/pages/properties/property-rental/components/PropertiesPaymentsPremium.tsx:111`
- `client/src/pages/retail/ProductImagesField.tsx:45`
- `client/src/pages/retail/ProductImagesField.tsx:51`
- `client/src/pages/retail/ProductVariantImages.tsx:42`
- `client/src/pages/retail/ProductVariantImages.tsx:48`
- `client/src/pages/retail/RetailProductImage.tsx:157`
- `client/src/pages/settings/RemoteSupportWatchDialog.tsx:152`
- `client/src/pages/settings/RolePermissionMatrixTable.tsx:50`
- `client/src/pages/settings/ScreenFeedDialogSection.tsx:158`
- `client/src/pages/settings/ScreenFeedDialogSection.tsx:185`
- `client/src/pages/transactionjournal/components/JournalOverview.tsx:77`
- `client/src/pages/vouchers/VoucherActionBar.tsx:177`
- `client/src/pages/vouchers/VoucherActionBar.tsx:199`
- `client/src/components/CompanySelector.tsx:265`

### B. Undersized icon buttons (124)

`size="icon"` with `h-5`…`h-8`. The global 44px minimum height turns these into tall, narrow targets (for example 32×44). Use `h-11 w-11` on phones (`max-sm:size-11`), or mark them `data-compact-control` and give them a proper 44px hit area.

- `client/src/pages/ChatbotSettingsTabsContentSection.tsx:131`
- `client/src/pages/CompanyCustomersDialogSection.tsx:151`
- `client/src/pages/SpreadsheetEditor.tsx:228`
- `client/src/pages/accounts/useAccountTableState.tsx:66`
- `client/src/pages/accounts/useAccountTableState.tsx:76`
- `client/src/pages/agents/AgentStatementPanelHeader.tsx:130`
- `client/src/pages/daybook/DaybookCondensedRows.tsx:73`
- `client/src/pages/daybook/daybookMobileItems.tsx:25`
- `client/src/pages/daybook/daybookMobileItems.tsx:241`
- `client/src/pages/factory/FactoryContacts.tsx:144`
- `client/src/pages/factory/FactoryContactsSectionContent.tsx:128`
- `client/src/pages/factory/FactoryContactsSectionContent.tsx:138`
- `client/src/pages/factory/FactoryFinancialSnapshotAccounts.tsx:107`
- `client/src/pages/factory/FactoryFinancialSnapshotAccounts.tsx:214`
- `client/src/pages/factory/FactoryFinancialSnapshotAdvanceCard.tsx:86`
- `client/src/pages/factory/FactoryFinancialSnapshotCashBankCard.tsx:90`
- `client/src/pages/factory/FactoryInsuranceCardSection.tsx:29`
- `client/src/pages/factory/FactoryInsuranceCardSection.tsx:39`
- `client/src/pages/factory/FactoryInsuranceCardSection.tsx:53`
- `client/src/pages/factory/FactoryInvoiceChargesCard.tsx:128`
- `client/src/pages/factory/FactoryInvoiceChargesCard.tsx:142`
- `client/src/pages/factory/FactoryLoadingDispatchScannerCardSectionContent.tsx:157`
- `client/src/pages/factory/FactoryLocationInventoryLocationView.tsx:123`
- `client/src/pages/factory/FactoryOtwTrackingTable.tsx:177`
- `client/src/pages/factory/FactoryOtwTrackingTable.tsx:196`
- `client/src/pages/factory/FactoryShippingContainers.tsx:101`
- `client/src/pages/factory/FactoryShippingContainers.tsx:115`
- `client/src/pages/factory/LabelBannerColorCard.tsx:23`
- `client/src/pages/factory/LabelBannerColorCard.tsx:33`
- `client/src/pages/factory/LabelBannerColorCard.tsx:50`
- `client/src/pages/factory/LabelBannerColorCard.tsx:60`
- `client/src/pages/factory/PressingCorrectionReview.tsx:193`
- `client/src/pages/factory/PressingHourlyTargetCells.tsx:70`
- `client/src/pages/factory/PriorityScanLoadingControl.tsx:86`
- `client/src/pages/factory/PriorityScanLoadingControl.tsx:98`
- `client/src/pages/factory/bale-stock-entry/RemoveFromStockTable.tsx:101`
- `client/src/pages/factory/bale-stock-entry/StockEntryCartTable.tsx:117`
- `client/src/pages/factory/bale-stock-entry/StockEntryCartTable.tsx:134`
- `client/src/pages/factory/bale-stock-entry/StockEntryCartTable.tsx:188`
- `client/src/pages/factory/createFactoryLocationProductRowRenderer.tsx:145`
- `client/src/pages/factory/createFactoryLocationProductRowRenderer.tsx:156`
- `client/src/pages/factory/createFactoryLocationProductRowRenderer.tsx:168`
- `client/src/pages/factory/daybook/FactoryDaybookEntryRow.tsx:51`
- `client/src/pages/factory/daybook/FactoryDaybookEntryRow.tsx:68`
- `client/src/pages/factory/daybook/FactoryDaybookEntryRow.tsx:119`
- `client/src/pages/factory/daybook/FactoryDaybookEntryRow.tsx:135`
- `client/src/pages/factory/daybook/FactoryDaybookEntryRow.tsx:159`
- `client/src/pages/factory/daybook/FactoryDaybookTable.tsx:47`
- `client/src/pages/factory/factory-containers/PostOffloadDialogDialogSection.tsx:131`
- `client/src/pages/factory/factory-containers/PostOffloadDialogDialogSection.tsx:140`
- `client/src/pages/factory/factory-suppliers/FactorySuppliersDirectoryActions.tsx:176`
- `client/src/pages/factory/factorycontainerloadingscan/BaleGroupCard.tsx:145`
- `client/src/pages/factory/factorycontainerloadingscan/ScannedBalesPanel.tsx:197`
- `client/src/pages/factory/factoryinvoices/EditableShippingCell.tsx:105`
- `client/src/pages/factory/factoryinvoices/EditableShippingCell.tsx:117`
- `client/src/pages/factory/factorypayrolltab/components/PayrollPreviewDialog.tsx:143`
- `client/src/pages/factory/factory-proformas/ProformaCard.tsx:192`
- `client/src/pages/factory/factorystockallocationv5/components/ContainerPlannerCustomerAllocation.tsx:193`
- `client/src/pages/factory/factorystockallocationv5/components/ContainerPlannerSavedPlans.tsx:193`
- `client/src/pages/factory/production-raw-stock/RawStockDesktopRowActions.tsx:25`
- `client/src/pages/factory/production-raw-stock/RawStockDesktopRowActions.tsx:35`
- `client/src/pages/factory/production-raw-stock/RawStockDesktopRowActions.tsx:45`
- `client/src/pages/factory/useFactoryPendingLoadingCardRenderer.tsx:185`
- `client/src/pages/factory/useLabelBannersSettingsState.tsx:120`
- `client/src/pages/git-containers/ImportResultBanner.tsx:57`
- `client/src/pages/location-inventory/useStockGroupsViewState.tsx:115`
- `client/src/pages/payroll/EmployeesTabContent.tsx:159`
- `client/src/pages/payroll/EmployeesTabContent.tsx:175`
- `client/src/pages/payroll/WorkerRowActions.tsx:84`
- `client/src/pages/payroll/WorkerRowActions.tsx:118`
- `client/src/pages/pos/RetailErpPosWorkspace.tsx:84`
- `client/src/pages/pos/RetailErpPosWorkspace.tsx:97`
- `client/src/pages/pos/RetailErpPosWorkspace.tsx:133`
- `client/src/pages/pos/RetailErpPosWorkspace.tsx:145`
- `client/src/pages/pos/RetailExchangeDialogContent.tsx:100`
- `client/src/pages/pos/RetailExchangeDialogContent.tsx:111`
- `client/src/pages/pos/RetailExchangeDialogContent.tsx:171`
- `client/src/pages/pos/RetailPOSPanels.tsx:55`
- `client/src/pages/pos/RetailPOSPanels.tsx:59`
- `client/src/pages/pos/RetailPOSPanels.tsx:68`
- `client/src/pages/pos/RetailPOSPanels.tsx:78`
- `client/src/pages/pos/RetailPOSPanels.tsx:193`
- `client/src/pages/pos/RetailReturnLineRow.tsx:43`
- `client/src/pages/pos/RetailReturnLineRow.tsx:55`
- `client/src/pages/properties/PropertyRentalGroupHeaderRow.tsx:25`
- `client/src/pages/properties/property-rental/components/RentalUnitCards.tsx:47`
- `client/src/pages/retail/RetailCatalogVariantRow.tsx:45`
- `client/src/pages/retail/RetailCatalogVariantRow.tsx:119`
- `client/src/pages/settings/FileStorageTabContent.tsx:85`
- `client/src/pages/settings/FileStorageTabContent.tsx:95`
- `client/src/pages/settings/FileStorageTabContent.tsx:109`
- `client/src/pages/settings/FileStorageTabContent.tsx:123`
- `client/src/pages/settings/FileStorageTabContent.tsx:134`
- `client/src/pages/settings/FolderList.tsx:86`
- `client/src/pages/settings/FolderList.tsx:96`
- `client/src/pages/settings/renderAuditLogFilters.tsx:155`
- `client/src/pages/transactionjournal/components/JournalVoucherListParts.tsx:54`
- `client/src/pages/transactionjournal/components/JournalVoucherListParts.tsx:64`
- `client/src/pages/transactionjournal/components/JournalVoucherListParts.tsx:79`
- `client/src/pages/transactionjournal/components/JournalVoucherListParts.tsx:90`
- `client/src/pages/transactionjournal/components/JournalVoucherListParts.tsx:100`
- `client/src/pages/vouchers/stock-transfer-form/StockTransferMobileEntries.tsx:9`
- `client/src/pages/vouchers/stock-transfer-form/StockTransferRowAction.tsx:5`
- `client/src/components/AlertPanel.tsx:67`
- `client/src/components/ChatWidgetOpenPanel.tsx:68`
- `client/src/components/ChatWidgetOpenPanel.tsx:78`
- `client/src/components/ChatWidgetOpenPanel.tsx:88`
- `client/src/components/ChatWidgetOpenPanel.tsx:98`
- `client/src/components/CountryActivityKPI.tsx:153`
- `client/src/components/CountryActivityKPI.tsx:168`
- `client/src/components/accounts/InlineOrderButtons.tsx:31`
- `client/src/components/accounts/InlineOrderButtons.tsx:42`
- `client/src/components/chat-widget/AccountQueryResultCard.tsx:41`
- `client/src/components/chat-widget/ChatMessageBubble.tsx:90`
- `client/src/components/chat-widget/ChatMessageBubble.tsx:100`
- `client/src/components/chat-widget/ConfirmCards.tsx:47`
- `client/src/components/chat-widget/ConfirmCards.tsx:188`
- `client/src/components/chat-widget/POImportDraftCard.tsx:121`
- `client/src/components/chat-widget/TransferContainerCardsParts.tsx:51`
- `client/src/components/chat-widget/TransferContainerCardsParts.tsx:123`
- `client/src/components/chat-widget/VoucherSearchResultsCard.tsx:40`
- `client/src/components/stock-transfer/SmartTransferGeneratorDialogSectionTableBody.tsx:66`
- `client/src/components/stock-transfer/SmartTransferGeneratorDialogSectionTableBody.tsx:137`
- `client/src/components/ui/sidebarSidebar.tsx:126`

### C. autoFocus (69)

On phones, autoFocus opens the keyboard as soon as a dialog or inline cell opens, covering half the sheet. Keep it on desktop only (see M1.5).

- `client/src/pages/accountslegacy/FindVoucherTab.tsx:49`
- `client/src/pages/agents/AddAgentDialog.tsx:45`
- `client/src/pages/barcodelookup/BarcodeLookupView.tsx:57`
- `client/src/pages/containers/ActiveContainersTable.tsx:97`
- `client/src/pages/factory/CustomerLogosSettings.tsx:213`
- `client/src/pages/factory/FactoryBaleTracking.tsx:98`
- `client/src/pages/factory/FactoryFinancialSnapshot.tsx:204`
- `client/src/pages/factory/FactoryInvoiceChargesCard.tsx:89`
- `client/src/pages/factory/FactoryInvoiceLoadingActiveSession.tsx:123`
- `client/src/pages/factory/FinalizedContainerReferenceDialog.tsx:86`
- `client/src/pages/factory/ProformaAddLine.tsx:91`
- `client/src/pages/factory/factory-location-inventory/dialogs/RenameLocationDialog.tsx:109`
- `client/src/pages/factory/factory-location-inventory/dialogs/RenameLocationDialog.tsx:125`
- `client/src/pages/factory/factory-proformas/dialogs/AddPriceLineDialog.tsx:109`
- `client/src/pages/factory/factory-proformas/dialogs/AddPriceLineItemFields.tsx:66`
- `client/src/pages/factory/factory-proformas/dialogs/AssignProformaDestinationDialog.tsx:54`
- `client/src/pages/factory/factorycontainerloadingscan/ScannedBalesPanelBaleGroups.tsx:111`
- `client/src/pages/factory/factoryinvoicedetail/components/FactoryInvoiceDetailDialog5.tsx:54`
- `client/src/pages/factory/factoryinvoices/EditableShippingCell.tsx:69`
- `client/src/pages/factory/factoryinvoices/EditableShippingCell.tsx:86`
- `client/src/pages/factory/factoryinvoices/LoadingAgentCell.tsx:70`
- `client/src/pages/factory/factoryotwtrackingtab/components/EtaCell.tsx:41`
- `client/src/pages/factory/factoryotwtrackingtab/components/NotesCell.tsx:37`
- `client/src/pages/factory/factorypos/FactoryPosMobileSheets.tsx:33`
- `client/src/pages/factory/factorypos/FactoryPosProductBrowser.tsx:55`
- `client/src/pages/factory/factory-proformas/ProformaLinesTable.tsx:174`
- `client/src/pages/factory/factoryshippingcontainers/components/DateCellInput.tsx:46`
- `client/src/pages/factory/factoryshippingcontainers/components/EditableCellInput.tsx:51`
- `client/src/pages/factory/factoryshippingcontainers/components/ScheduledContainersTableTableRow.tsx:27`
- `client/src/pages/factory/factoryshippingcontainers/components/ShippingAvailabilityTableContent.tsx:180`
- `client/src/pages/factory/factorystockallocationv5/components/ContainerPlannerBaleAssignment.tsx:176`
- `client/src/pages/factory/production-raw-stock/ProductionRawStockHelpers.tsx:156`
- `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPanel.tsx:100`
- `client/src/pages/factory/useFactoryDispatchBatchScanState.tsx:197`
- `client/src/pages/factory/useFactoryPendingLoadingCardRenderer.tsx:148`
- `client/src/pages/git-containers/InlineCells.tsx:34`
- `client/src/pages/git-containers/InlineCells.tsx:84`
- `client/src/pages/git-containers/InlineCells.tsx:139`
- `client/src/pages/git-containers/InlineCells.tsx:182`
- `client/src/pages/git-containers/InlineCellsParts.tsx:45`
- `client/src/pages/git-containers/MultiFilterSelect.tsx:67`
- `client/src/pages/git-mockup/AgentCardSection.tsx:80`
- `client/src/pages/git-mockup/AgentCardSection.tsx:237`
- `client/src/pages/pos/RetailApprovalDialog.tsx:56`
- `client/src/pages/pos/RetailCustomerPicker.tsx:151`
- `client/src/pages/pos/RetailErpPosWorkspace.tsx:221`
- `client/src/pages/pos/RetailExchangeDialogContent.tsx:152`
- `client/src/pages/pos/RetailReturnDialogContent.tsx:95`
- `client/src/pages/retail/RetailStockCountCardSection.tsx:40`
- `client/src/pages/settings/FileStorageDialogs.tsx:68`
- `client/src/pages/settings/FileStorageDialogs.tsx:100`
- `client/src/pages/settings/FileStorageDialogs.tsx:167`
- `client/src/pages/stockentryhistory/EditableDateCell.tsx:22`
- `client/src/pages/stockitems/ManageCategoriesDialog.tsx:60`
- `client/src/pages/stockitems/ManageGradesDialog.tsx:58`
- `client/src/pages/transporterstatement/components/DueDateCell.tsx:44`
- `client/src/components/BaleWeightEditDialog.tsx:98`
- `client/src/components/ConfirmHost.tsx:174`
- `client/src/components/ConfirmPasswordDialog.tsx:86`
- `client/src/components/DailyRateModal.tsx:150`
- `client/src/components/DataTableToolbar.tsx:52`
- `client/src/components/RemoteKeyboardPasswordForm.tsx:37`
- `client/src/components/RemoteMouseControllerOverlay.tsx:172`
- `client/src/components/RemoteMouseControllerOverlay.tsx:257`
- `client/src/components/UserNotesPanel.tsx:280`
- `client/src/components/ui/calendar.tsx:13`
- `client/src/components/ui/calendar.tsx:17`
- `client/src/components/vouchers/CreateAccountModal.tsx:151`
- `client/src/components/vouchers/PayFromAccountSheet.tsx:44`

### D. Truncated text whose full value is only in a `title` tooltip (34)

Touch screens never show the tooltip, so the full value cannot be read. In cards, drop the cap (M1.3); elsewhere, wrap the text or make it tap-to-expand.

- `client/src/pages/AccountTransferCard.tsx:146`
- `client/src/pages/ChatbotSettingsAppliedPatches.tsx:64`
- `client/src/pages/OpeningStockDetail.tsx:174`
- `client/src/pages/TransporterStatementTable.tsx:144`
- `client/src/pages/daybook/DaybookCondensedRows.tsx:107`
- `client/src/pages/daybook/DaybookCondensedRows.tsx:134`
- `client/src/pages/factory/CreateProformaV5DrawerSectionContent.tsx:88`
- `client/src/pages/factory/EditProformaV5LinesTable.tsx:68`
- `client/src/pages/factory/FactoryBaleRelabelingSection.tsx:57`
- `client/src/pages/factory/FactoryEmployeePayrollTab.tsx:117`
- `client/src/pages/factory/FactoryMonthlyProductionMatrix.tsx:156`
- `client/src/pages/factory/FactoryWorkerAttendanceGridRows.tsx:134`
- `client/src/pages/factory/daybook/FactoryDaybookEntryRow.tsx:92`
- `client/src/pages/factory/factorycontainerloadingscan/ProformaProgressPanel.tsx:83`
- `client/src/pages/factory/factoryinvoices/InvoiceDashboardMetrics.tsx:59`
- `client/src/pages/factory/factoryinvoices/InvoiceDashboardMetrics.tsx:64`
- `client/src/pages/factory/factoryotwtrackingtab/components/SummaryCard.tsx:25`
- `client/src/pages/factory/factoryotwtrackingtab/components/SummaryCard.tsx:37`
- `client/src/pages/factory/factoryshippingcontainers/components/ShippingDashboardOverview.tsx:59`
- `client/src/pages/factory/factoryshippingcontainers/components/ShippingDashboardOverview.tsx:70`
- `client/src/pages/factory/factorystockallocationv5/components/FactoryStockAllocationV5Dialog2.tsx:49`
- `client/src/pages/factory/productioncomparison/components/PeriodOverviewCard.tsx:59`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetDayCell.tsx:82`
- `client/src/pages/git-containers/ContainerTable.tsx:137`
- `client/src/pages/git-containers/ContainerTable.tsx:144`
- `client/src/pages/git-containers/ContainerTable.tsx:151`
- `client/src/pages/git-containers/ContainerTable.tsx:271`
- `client/src/pages/git-containers/ContainerTrackingLocationCell.tsx:9`
- `client/src/pages/git-containers/ContainerTrackingNotesCell.tsx:9`
- `client/src/pages/pos/POSContainerDetailView.tsx:120`
- `client/src/pages/pos/postransferorders/components/EditableTransferDetailSection.tsx:166`
- `client/src/pages/settings/ScheduledWhatsAppGroupPicker.tsx:168`
- `client/src/components/chat-widget/AccountVoucherCards.tsx:105`
- `client/src/components/chat-widget/POImportDraftCard.tsx:172`

### E. Fixed-width controls 160–279px with no phone width (36)

These leave ragged, half-width rows on phones. Add `w-full sm:w-[…]` (selects, date inputs, popovers).

- `client/src/pages/ChatbotSettings.tsx:97`
- `client/src/pages/ItemMarketAnalysis.tsx:116`
- `client/src/pages/ItemMarketAnalysis.tsx:147`
- `client/src/pages/StockOTWContentSection.tsx:73`
- `client/src/pages/StockOTWContentSection.tsx:84`
- `client/src/pages/StockOTWContentSection.tsx:123`
- `client/src/pages/StockOTWContentSection.tsx:134`
- `client/src/pages/TransporterStatementTransporterSelect.tsx:26`
- `client/src/pages/accounts/useAccountStatementViewOptions.tsx:104`
- `client/src/pages/factory/BalesHistoryBulkActions.tsx:47`
- `client/src/pages/factory/BalesHistoryTableBodySection.tsx:135`
- `client/src/pages/factory/FactoryProductionTargets.tsx:129`
- `client/src/pages/factory/FactoryProductionTargets.tsx:146`
- `client/src/pages/factory/FactoryReprintLabels.tsx:83`
- `client/src/pages/factory/factoryworkers/FactoryWorkerFormFields.tsx:90`
- `client/src/pages/factory/productiontargets/ProductionBonusCategoryEvidencePanel.tsx:136`
- `client/src/pages/factory/productiontargets/ProductionBonusCategoryPreviewPanel.tsx:174`
- `client/src/pages/factory/productiontargets/ProductionBonusCategoryRatesPanel.tsx:130`
- `client/src/pages/factory/productiontargets/ProductionBonusCheckoutPanelSection.tsx:63`
- `client/src/pages/factory/productiontargets/ProductionBonusCheckoutPanelSection.tsx:71`
- `client/src/pages/factory/productiontargets/ProductionBonusManualPaymentPanel.tsx:81`
- `client/src/pages/factory/productiontargets/ProductionBonusManualPaymentPanel.tsx:87`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklyMethodPanel.tsx:132`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklyPreviewPanel.tsx:114`
- `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsForm.tsx:94`
- `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsForm.tsx:108`
- `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsForm.tsx:122`
- `client/src/pages/factory/productiontargets/ProductionTargetsEditorDialog.tsx:98`
- `client/src/pages/factory/useFactoryBrokerVisualStatementState.tsx:241`
- `client/src/pages/factory/useFactoryBrokerVisualStatementState.tsx:251`
- `client/src/pages/pos/pos-components/PosCheckoutStrip.tsx:83`
- `client/src/pages/pos/pos-components/PosCheckoutStrip.tsx:94`
- `client/src/pages/pos/pos-components/PosCheckoutStrip.tsx:155`
- `client/src/pages/settings/GroupNetPositionPage.tsx:89`
- `client/src/pages/settings/RolePermissionMatrix.tsx:139`
- `client/src/pages/transactionjournal/components/JournalFilters.tsx:62`

### F. Fixed 3+ column grids with no phone breakpoint (56)

Excluding print templates and the baselined matrices. Each needs a phone layout: stacked label/value rows, a two-column grid, or `grid-cols-1 sm:grid-cols-3`.

- `client/src/pages/OpeningStockDetailDialogContent.tsx:102`
- `client/src/pages/OpeningStockDetailDialogContent.tsx:132`
- `client/src/pages/StockItemVouchers.tsx:219`
- `client/src/pages/StockItemVouchers.tsx:249`
- `client/src/pages/analyticslegacy/components/SalesSectionPanelCards.tsx:246`
- `client/src/pages/analyticslegacy/components/SalesSectionPanelCards.tsx:265`
- `client/src/pages/containerdetail/components/ContainerErpPurchaseOrders.tsx:103`
- `client/src/pages/factory/FactoryEmployeesDialogSection.tsx:123`
- `client/src/pages/factory/FactoryEmployeesDialogSection.tsx:131`
- `client/src/pages/factory/dailyproductionreport/components/SalaryOverviewEmployeeParts.tsx:72`
- `client/src/pages/factory/dailyproductionreport/components/SalaryOverviewEmployeeParts.tsx:80`
- `client/src/pages/factory/dailyproductionreport/components/SalaryOverviewEmployeeParts.tsx:87`
- `client/src/pages/factory/factory-containers/postoffloaddialog/components/MutationResultPanel.tsx:30`
- `client/src/pages/factory/factory-containers/postoffloaddialog/components/MutationResultPanel.tsx:35`
- `client/src/pages/factory/factory-containers/postoffloaddialog/components/MutationResultPanel.tsx:43`
- `client/src/pages/factory/factory-containers/postoffloaddialog/components/MutationResultPanel.tsx:68`
- `client/src/pages/factory/factory-containers/postoffloaddialog/components/MutationResultPanel.tsx:73`
- `client/src/pages/factory/factoryadvancestab/dialogs/CashAccountAdjustmentDialog.tsx:132`
- `client/src/pages/factory/factoryadvancestab/dialogs/CashAccountAdjustmentDialog.tsx:137`
- `client/src/pages/factory/factoryadvancestab/dialogs/CashAccountAdjustmentDialog.tsx:146`
- `client/src/pages/factory/factorycontainerloadingscan/ProformaProgressPanel.tsx:175`
- `client/src/pages/factory/factorycontainerloadingscan/ProformaProgressPanel.tsx:242`
- `client/src/pages/factory/factoryinsurance/components/MemberStatementDrawer.tsx:95`
- `client/src/pages/factory/production-raw-stock/OffloadDialog.tsx:146`
- `client/src/pages/factory/production-raw-stock/RawStockMobileRowActions.tsx:18`
- `client/src/pages/factory/productiontargets/ProductionBonusWeeklySheetProductionBonusMobileWorkers.tsx:166`
- `client/src/pages/payroll/WorkersTable.tsx:200`
- `client/src/pages/pos/pos-components/PosMobileItemSheet.tsx:113`
- `client/src/pages/properties/property-rental/components/GuaranteeSummary.tsx:48`
- `client/src/pages/retail/RetailFinancialPanel.tsx:226`
- `client/src/pages/retail/RetailLedgerPanel.tsx:309`
- `client/src/pages/settings/CompanyDiagnosticCheckPanel.tsx:36`
- `client/src/pages/settings/ExcelAppearanceSettingsTab.tsx:239`
- `client/src/pages/settings/ExcelAppearanceSettingsTab.tsx:245`
- `client/src/pages/settings/GroupNetPositionPageParts.tsx:163`
- `client/src/pages/settings/SystemToolsTab.tsx:146`
- `client/src/pages/settings/datatoolstab/DataToolsView.tsx:102`
- `client/src/components/CreateMixBatchDialog.tsx:219`
- `client/src/components/CreateMixBatchDialogSection.tsx:70`
- `client/src/components/EditMixBatchDialog.tsx:165`
- `client/src/components/EditMixBatchDialogSection.tsx:83`
- `client/src/components/MobileWorkspaceControls.tsx:203`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:67`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:71`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:80`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:96`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:100`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:109`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:116`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:144`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:153`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:171`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:178`
- `client/src/components/SpOffloadDialogPostingPreview.tsx:192`
- `client/src/components/StockItemCreateDialog.tsx:162`
- `client/src/components/netposition/FxHistoryDialog.tsx:160`

### G. Inner scroll lists inside dialogs and sheets (29)

A capped `max-h-[…] overflow-auto` list inside a phone bottom sheet that already scrolls. That is two scroll areas: the inner list grabs the swipe, and on short phones only 2–3 rows show. Release the cap on phones (`max-sm:max-h-none max-sm:overflow-visible`).

- `client/src/pages/payroll/BulkDialogsContent.tsx:126`
- `client/src/pages/payroll/BulkBonusDialog.tsx:135`
- `client/src/pages/payroll/BulkDialogs.tsx:112`
- `client/src/pages/settings/datatoolstab/components/LocationCostPriceOverride.tsx:175`
- `client/src/pages/settings/FileStorageSections.tsx:134`
- `client/src/pages/settings/FileStorageSections.tsx:161`
- `client/src/pages/stock-transfer-order/StockTransferOrderPanel.tsx:209`
- `client/src/pages/stock-transfer-order/dialogs/ImportDialog.tsx:158`
- `client/src/pages/stock-transfer-order/SendStockTransferWhatsAppDialog.tsx:123`
- `client/src/pages/factory/FactoryPendingLoadingsDialogSection.tsx:120`
- `client/src/pages/factory/FactoryLoadingDispatchLifecycle.tsx:202`
- `client/src/pages/factory/productiontargets/ProductionBonusCheckoutPanelDialogSection.tsx:72`
- `client/src/pages/factory/factorypayrolltab/components/BatchRow.tsx:237`
- `client/src/pages/factory/factorypayrolltab/components/PayrollAttendanceDetailDialog.tsx:36`
- `client/src/pages/factory/factorystockallocationv5/components/FactoryStockAllocationV5Dialog5.tsx:36`
- `client/src/pages/factory/factorycontainerloadingscan/ImportBalesDialog.tsx:20`
- `client/src/pages/factory/factorycontainerloadingscan/ImportBalesDialog.tsx:52`
- `client/src/pages/factory/factorycontainerloadingscan/FinalizeLoadingDialog.tsx:17`
- `client/src/pages/factory/CustomerLoadingColumnsDialog.tsx:37`
- `client/src/pages/factory/factorysettings/NonBalePriorityManager.tsx:138`
- `client/src/pages/factory/FactoryPendingInvoiceProformaDialog.tsx:47`
- `client/src/pages/factory/factory-location-inventory/dialogs/StockOverloadWarningDialog.tsx:50`
- `client/src/pages/factory/factory-location-inventory/dialogs/PrintBarcodesDialog.tsx:72`
- `client/src/pages/factory/people/PersonFormDialog.tsx:51`
- `client/src/pages/daybook/RetailSupplierReceiptDetails.tsx:76`
- `client/src/pages/pos/pos-components/LocationStockReportDialog.tsx:47`
- `client/src/pages/pos/pos-components/POSDialogs.tsx:116`
- `client/src/components/ui/command.tsx:70`
- `client/src/components/LegacyQueueRecoveryPanel.tsx:79`

### H. Card cells capped by desktop `max-w-[Npx] truncate` (38)

Inside a phone card the field has room, but the desktop cap still clips names (for example a supplier name capped at 90px). Fix globally in `mobile-card-table.css` (M1.3).

- `client/src/pages/ChatbotSettingsAppliedPatches.tsx:64`
- `client/src/pages/CompanyCustomersDialogSection.tsx:134`
- `client/src/pages/OrphanedLocationVouchersSection.tsx:91`
- `client/src/pages/OrphanedRecords.tsx:81`
- `client/src/pages/POSItemReplacementCardSection.tsx:94`
- `client/src/pages/factory/FactoryBrokerVisualStatement.tsx:163`
- `client/src/pages/factory/FactoryBrokerVisualStatement.tsx:179`
- `client/src/pages/factory/FactoryContainerTracking.tsx:192`
- `client/src/pages/factory/FactoryLoadingDispatchCompareCardSection.tsx:168`
- `client/src/pages/factory/FactoryLoadingDispatchScannerCardSectionContent.tsx:140`
- `client/src/pages/factory/FactoryPendingInvoices.tsx:149`
- `client/src/pages/factory/FactorySheetsAndSacksCardSection.tsx:177`
- `client/src/pages/factory/FactoryShippingContainersTable.tsx:105`
- `client/src/pages/factory/factoryadvancestab/advances/AdvancesPanelSection.tsx:152`
- `client/src/pages/factory/factoryadvancestab/components/DeductionsView.tsx:144`
- `client/src/pages/factory/factoryadvancestab/components/RepaymentsView.tsx:191`
- `client/src/pages/factory/factorycontainerloadingscan/ProformaProgressPanel.tsx:83`
- `client/src/pages/factory/factorycontainerloadingscan/ProformaProgressPanel.tsx:153`
- `client/src/pages/factory/factoryimport/components/OpeningStockImport.tsx:205`
- `client/src/pages/factory/factorysheetsandsacks/components/MovementLogContent.tsx:86`
- `client/src/pages/factory/factoryshippingcontainers/components/DocumentsModalDialog.tsx:134`
- `client/src/pages/git-containers/ContainerTable.tsx:137`
- `client/src/pages/git-containers/ContainerTable.tsx:144`
- `client/src/pages/git-containers/ContainerTable.tsx:151`
- `client/src/pages/git-containers/ContainerTable.tsx:271`
- `client/src/pages/location-inventory/StockMovementDialogContent.tsx:263`
- `client/src/pages/payroll/AdvancesTabTabsContentSection.tsx:71`
- `client/src/pages/payroll/BulkBonusReviewStep.tsx:110`
- `client/src/pages/pos/POSCustomersDialogSection.tsx:159`
- `client/src/pages/settings/FileStorageSections.tsx:145`
- `client/src/pages/settings/FileStorageTabContent.tsx:75`
- `client/src/pages/settings/FileStorageTabContent.tsx:77`
- `client/src/pages/settings/datatoolstab/SilentProductionDialogContent.tsx:84`
- `client/src/pages/stock-transfer-order/dialogs/ImportDialog.tsx:175`
- `client/src/pages/stock-transfer-order/dialogs/RevisionDialog.tsx:77`
- `client/src/pages/supplierprofitcheck/SupplierProfitCheckDialogs.tsx:144`
- `client/src/pages/transactionjournal/components/JournalVoucherList.tsx:119`
- `client/src/pages/vouchers/stock-transfer-form/dialogs/SaveAsRevisionDialog.tsx:76`

### I. Dense automatic cards (11+ header cells in the file) (44)

Automatic cards from very wide tables produce 10–20 fields per card. Move these to `ErpMobileRecordCard`: a title, a headline value, 4–6 key fields, and the rest behind "More details".

- `client/src/components/HistoricalReplaySafetyPanel.tsx (12 header cells)`
- `client/src/components/financial/CostCenterReportsTables.tsx (22 header cells)`
- `client/src/components/financial/UnifiedAccountingBudgetBridge.tsx (12 header cells)`
- `client/src/pages/AiValidationPage.tsx (11 header cells)`
- `client/src/pages/BalanceRepair.tsx (14 header cells)`
- `client/src/pages/CompanyCustomersDialogSection.tsx (11 header cells)`
- `client/src/pages/FactoryProductionSourceReviewCard.tsx (12 header cells)`
- `client/src/pages/LedgerMonthlySummaryTable.tsx (12 header cells)`
- `client/src/pages/MonetaryFxAccounting.tsx (12 header cells)`
- `client/src/pages/StockEntryHistoryWorkerEntries.tsx (11 header cells)`
- `client/src/pages/StockItemVouchers.tsx (15 header cells)`
- `client/src/pages/UnifiedRentalAccounting.tsx (11 header cells)`
- `client/src/pages/analyticslegacy/components/SalesSectionPanelCards.tsx (11 header cells)`
- `client/src/pages/containerverification/ComparisonCards.tsx (17 header cells)`
- `client/src/pages/daybook/voucherdetailsdialog/LedgerVoucherEntries.tsx (12 header cells)`
- `client/src/pages/factory/DailyScanContent.tsx (17 header cells)`
- `client/src/pages/factory/FactoryCustomerStatementTransactionsTable.tsx (11 header cells)`
- `client/src/pages/factory/FactoryDispatchBatchDetailBody.tsx (11 header cells)`
- `client/src/pages/factory/FactoryDispatchInvoicePreviewDialog.tsx (11 header cells)`
- `client/src/pages/factory/FactoryInvoicesSection.tsx (17 header cells)`
- `client/src/pages/factory/FactoryKpis.tsx (13 header cells)`
- `client/src/pages/factory/FactoryMasterBales.tsx (11 header cells)`
- `client/src/pages/factory/FactoryMonthlyProductionDrilldown.tsx (13 header cells)`
- `client/src/pages/factory/FactoryOtwTrackingTable.tsx (14 header cells)`
- `client/src/pages/factory/FactorySheetsAndSacksCardSection.tsx (11 header cells)`
- `client/src/pages/factory/FactoryShippingContainersTable.tsx (17 header cells)`
- `client/src/pages/factory/FactoryStockQueryWorkspaceSection.tsx (12 header cells)`
- `client/src/pages/factory/PressingHistoryReportSection.tsx (13 header cells)`
- `client/src/pages/factory/bale-stock-entry/RemoveFromStockTable.tsx (12 header cells)`
- `client/src/pages/factory/factorycontainerloadingscan/ProformaProgressPanel.tsx (11 header cells)`
- `client/src/pages/factory/factorypayrolltab/components/BatchRow.tsx (12 header cells)`
- `client/src/pages/factory/factoryshippingcontainers/components/ShippingAvailabilityTable.tsx (11 header cells)`
- `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockHistoryPanel.tsx (12 header cells)`
- `client/src/pages/factory/productioncomparison/components/SupplierMixSection.tsx (17 header cells)`
- `client/src/pages/git-mockup/GitDetailFlatTable.tsx (14 header cells)`
- `client/src/pages/git-mockup/WorkbookBlock.tsx (14 header cells)`
- `client/src/pages/poimport/PropertiesIntercompanyPOImport.tsx (13 header cells)`
- `client/src/pages/properties/property-rental/components/LedgerView.tsx (12 header cells)`
- `client/src/pages/properties/property-rental/components/useLedgerViewState.tsx (17 header cells)`
- `client/src/pages/retail/RetailVariantReports.tsx (20 header cells)`
- `client/src/pages/settings/datatoolstab/SilentTransferValidationIssues.tsx (12 header cells)`
- `client/src/pages/stock-transfer-order/dialogs/StockMovementDialog.tsx (17 header cells)`
- `client/src/pages/suppliers/SupplierDetailDialogTabsSection.tsx (13 header cells)`
- `client/src/pages/useHistoricalAccountingState.tsx (14 header cells)`

### J. `type="number"` with no `inputMode` (206)

Phones show the full keyboard instead of the number pad. Counts are fields per file. A default in `components/ui/input.tsx` (M1.4) fixes all of them at once.

- `client/src/pages/factory/factoryworkers/FactoryWorkerEmploymentFields.tsx (7)`
- `client/src/pages/containerverification/LoadedItemsCard.tsx (6)`
- `client/src/pages/PurchaseOrderEditCharges.tsx (6)`
- `client/src/pages/retail/ProductVariantCard.tsx (4)`
- `client/src/pages/factory/factorynetposition/components/FactoryFxAgentWalletForms.tsx (4)`
- `client/src/pages/factory/FactoryWaste.tsx (4)`
- `client/src/pages/payroll/EmployeeCrudDialogsForm.tsx (3)`
- `client/src/pages/factory/production-raw-stock/OffloadChargeFields.tsx (3)`
- `client/src/pages/factory/factoryimport/components/RawStockImport.tsx (3)`
- `client/src/pages/factory/FactoryOpeningBalanceEdit.tsx (3)`
- `client/src/pages/factory/FactoryMixOptimizer.tsx (3)`
- `client/src/pages/factory/FactoryContainerCreateCard.tsx (3)`
- `client/src/pages/factory/EditProformaV5LinesTable.tsx (3)`
- `client/src/pages/factory/CreateProformaV5DrawerSectionContent.tsx (3)`
- `client/src/pages/daybook/VoucherEditDialogContent.tsx (3)`
- `client/src/pages/baleproducts/components/BaleProductsDialog1.tsx (3)`
- `client/src/pages/SpContainerDetailViewDialogSection.tsx (3)`
- `client/src/components/StockItemCreateDialog.tsx (3)`
- `client/src/components/OffloadDialog.tsx (3)`
- `client/src/components/CreateBaleProductDialog.tsx (3)`
- `client/src/pages/vouchers/stock-adjustment-form/AdjustmentSpreadsheet.tsx (2)`
- `client/src/pages/vouchers/stock-adjustment-form/AdjustmentMobileRows.tsx (2)`
- `client/src/pages/useSupplierProformasState.tsx (2)`
- `client/src/pages/settings/users/InlineRoleEditorContent.tsx (2)`
- `client/src/pages/settings/datatoolstab/SilentProductionDialogSectionContent.tsx (2)`
- `client/src/pages/properties/property-rental/components/StartContractForm.tsx (2)`
- `client/src/pages/properties/property-rental/components/PaymentForm.tsx (2)`
- `client/src/pages/payroll/WorkersTable.tsx (2)`
- `client/src/pages/payroll/BonusDialogBalesTab.tsx (2)`
- `client/src/pages/git-containers/ContainerDrawerForm.tsx (2)`
- `client/src/pages/factory/production-raw-stock/StockAdjustmentDialog.tsx (2)`
- `client/src/pages/factory/production-raw-stock/OffloadDialog.tsx (2)`
- `client/src/pages/factory/production-raw-stock/AddToBatchDialog.tsx (2)`
- `client/src/pages/factory/factoryshippingcontainers/components/ShippingAvailabilityTableContent.tsx (2)`
- `client/src/pages/factory/factorysheetsandsacks/components/RestockDialog.tsx (2)`
- `client/src/pages/factory/factorysheetsandsacks/components/DeductDialog.tsx (2)`
- `client/src/pages/factory/factorysettings/NonBalePriorityManager.tsx (2)`
- `client/src/pages/factory/factorysettings/FactorySettingsCostAndAttendanceCards.tsx (2)`
- `client/src/pages/factory/factorypayrolltab/components/PayrollRunDialogs.tsx (2)`
- `client/src/pages/factory/factoryimport/components/BaleImport.tsx (2)`
- `client/src/pages/factory/factorycustomers/FactoryCustomerFormDialogs.tsx (2)`
- `client/src/pages/factory/factory-suppliers/SupplierPaymentFxDialogs.tsx (2)`
- `client/src/pages/factory/factory-suppliers/SupplierOtherDialogs.tsx (2)`
- `client/src/pages/factory/factory-suppliers/SupplierFxConversionDialog.tsx (2)`
- `client/src/pages/factory/factory-suppliers/SupplierBulkFxDialogForm.tsx (2)`
- `client/src/pages/factory/factory-proformas/dialogs/AddPriceLineItemFields.tsx (2)`
- `client/src/pages/factory/factory-location-inventory/dialogs/FinalizeProformaDialog.tsx (2)`
- `client/src/pages/factory/factory-containers/ContainerFormCharges.tsx (2)`
- `client/src/pages/factory/daybook/EditEntryDialog.tsx (2)`
- `client/src/pages/factory/createFactoryLocationProductRowRenderer.tsx (2)`
- `client/src/pages/factory/bale-stock-entry/StockEntryCartTable.tsx (2)`
- `client/src/pages/factory/ProformaAddLine.tsx (2)`
- `client/src/pages/factory/FactoryTransportersPaymentDialog.tsx (2)`
- `client/src/pages/factory/FactoryPriceListTable.tsx (2)`
- `client/src/pages/factory/FactoryLocationInventoryProductRenderers.tsx (2)`
- `client/src/pages/factory/FactoryEmployeePayrollTabDialog.tsx (2)`
- `client/src/pages/factory/FactoryCustomerStatementSection.tsx (2)`
- `client/src/pages/SupplierProformaDetailCard.tsx (2)`
- `client/src/pages/PurchaseOrderEditSection.tsx (2)`
- `client/src/pages/AccountingOpenItemsMatchingPanel.tsx (2)`
- `client/src/components/vouchers/CreditNoteTab.tsx (2)`
- `client/src/components/stockitemdetailsdialog/StockItemDetailsDialogViewTabsContentSection.tsx (2)`
- `client/src/components/stockitemdetailsdialog/StockItemDetailsDialogViewTabsContent.tsx (2)`
- `client/src/components/stock-transfer/SmartTransferGeneratorDialog.tsx (2)`
- `client/src/components/report-builder/SectionEditorFields.tsx (2)`
- `client/src/components/report-builder/SectionEditor.tsx (2)`
- `client/src/components/report-builder/ReportLayoutEditorPanels.tsx (2)`
- `client/src/components/chat-widget/AccountVoucherCards.tsx (2)`
- `client/src/components/OffloadDialogSpChargeFields.tsx (2)`
- `client/src/pages/vouchers/stock-transfer-form/RetailTransferLinesCard.tsx (1)`
- `client/src/pages/vouchers/journalform/JournalEntriesMobileCards.tsx (1)`
- `client/src/pages/vouchers/journalform/JournalEntriesEditorSection.tsx (1)`
- `client/src/pages/useUnifiedRentalAccountingState.tsx (1)`
- `client/src/pages/useCompanyCustomersState.tsx (1)`
- `client/src/pages/transporterstatement/components/SettingsPopover.tsx (1)`
- `client/src/pages/supplierprofitcheck/SupplierProfitCheckTableQuantity.tsx (1)`
- `client/src/pages/supplierprofitcheck/SupplierProfitCheckTableParts.tsx (1)`
- `client/src/pages/supplierprofitcheck/SupplierProfitCheckSetupOtwContainerPicker.tsx (1)`
- `client/src/pages/supplierprofitcheck/AddItemDialogForm.tsx (1)`
- `client/src/pages/stockitems/StockItemsDialogs.tsx (1)`
- `client/src/pages/stock-transfer-order/dialogs/QuantityPickerDialog.tsx (1)`
- `client/src/pages/stock-transfer-order/StockTransferOrderPanel.tsx (1)`
- `client/src/pages/sp/SpReports.tsx (1)`
- `client/src/pages/settings/users/InlineRoleEditorView.tsx (1)`
- `client/src/pages/settings/FxRatesCard.tsx (1)`
- `client/src/pages/retail/retailLabels.tsx (1)`
- `client/src/pages/properties/property-rental/components/StartContractOpeningAmountField.tsx (1)`
- `client/src/pages/properties/property-rental/components/ModifyRentForm.tsx (1)`
- `client/src/pages/properties/property-rental/components/GuaranteePostToStatement.tsx (1)`
- `client/src/pages/properties/property-rental/components/GuaranteeMoveToCash.tsx (1)`
- `client/src/pages/properties/property-rental/components/GuaranteeApplyAsRent.tsx (1)`
- `client/src/pages/properties/property-rental/components/EndContractForm.tsx (1)`
- `client/src/pages/properties/property-rental/components/EditInfoForm.tsx (1)`
- `client/src/pages/properties/property-rental/components/BulkPaymentDialog.tsx (1)`
- `client/src/pages/pos/postransferorders/components/NewTransferItemsTable.tsx (1)`
- `client/src/pages/pos/pospricelist/PriceListTableParts.tsx (1)`
- `client/src/pages/pos/RetailOrderDiscountControl.tsx (1)`
- `client/src/pages/pos/RetailLineAdjustDialog.tsx (1)`
- `client/src/pages/pos/POSCustomerOpeningFields.tsx (1)`
- `client/src/pages/payroll/WithdrawalDialog.tsx (1)`
- `client/src/pages/payroll/RecordRepaymentDialog.tsx (1)`
- `client/src/pages/payroll/PayrollDialogs.tsx (1)`
- `client/src/pages/payroll/EditWorkerDialog.tsx (1)`
- `client/src/pages/payroll/EditEmployeeDialog.tsx (1)`
- `client/src/pages/payroll/EditEmployeeDetailsFields.tsx (1)`
- `client/src/pages/payroll/EditEmployeeBaleRatesSection.tsx (1)`
- `client/src/pages/payroll/BulkDialogsContent.tsx (1)`
- `client/src/pages/payroll/BulkBonusDialog.tsx (1)`
- `client/src/pages/payroll/BonusDialogTabsContent.tsx (1)`
- `client/src/pages/payroll/BalePercentRatesEditor.tsx (1)`
- `client/src/pages/payroll/AdvancesTabDialogSection.tsx (1)`
- `client/src/pages/payroll/AddWorkerDeductionDialog.tsx (1)`
- `client/src/pages/location-inventory/LocationDialogsView.tsx (1)`
- `client/src/pages/git-mockup/AgentCardSection.tsx (1)`
- `client/src/pages/git-containers/InlineCells.tsx (1)`
- `client/src/pages/factory/useFactoryWorkerBonusesTabState.tsx (1)`
- `client/src/pages/factory/productiontargets/ProductionWorkerLinkControl.tsx (1)`
- `client/src/pages/factory/productiontargets/ProductionTargetsEditorDialog.tsx (1)`
- `client/src/pages/factory/productiontargets/ProductionTargetDefaultsDialog.tsx (1)`
- `client/src/pages/factory/productiontargets/ProductionBonusRateDialog.tsx (1)`
- `client/src/pages/factory/productiontargets/ProductionBonusCategoryRatesPanel.tsx (1)`
- `client/src/pages/factory/productiontargets/ProductionBonusCategoryEvidencePanel.tsx (1)`
- `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockOperationsPanel.tsx (1)`
- `client/src/pages/factory/production-raw-stock/DeductStockDialog.tsx (1)`
- `client/src/pages/factory/productcomparison/useProductComparisonChartsState.tsx (1)`
- `client/src/pages/factory/people/EmployeeFormFields.tsx (1)`
- `client/src/pages/factory/factory-worker-detail/FactoryWorkerRepaymentFields.tsx (1)`
- `client/src/pages/factory/factory-worker-detail/FactoryWorkerAdvancesPanelCardSectionCardContent.tsx (1)`
- `client/src/pages/factory/factorystockallocationv5/components/FactoryStockAllocationV5Dialog2.tsx (1)`
- `client/src/pages/factory/factorystockallocationv5/components/FactoryStockAllocationV5Dialog1.tsx (1)`
- `client/src/pages/factory/factoryshippingcontainers/components/ScheduledContainersTableTableRow.tsx (1)`
- `client/src/pages/factory/factoryshippingcontainers/components/ScheduledContainersTable.tsx (1)`
- `client/src/pages/factory/factory-proformas/ProformaLinesTable.tsx (1)`
- `client/src/pages/factory/factorypayrolltab/components/PayrollPreviewDialog.tsx (1)`
- `client/src/pages/factory/factorypayrolltab/components/PayrollPreviewAdvancesSection.tsx (1)`
- `client/src/pages/factory/factoryinsurance/components/InsuranceImportDialog.tsx (1)`
- `client/src/pages/factory/factoryimport/components/SupplierObEdit.tsx (1)`
- `client/src/pages/factory/factoryimport/components/SupplierImport.tsx (1)`
- `client/src/pages/factory/factoryadvancestab/dialogs/RecordAdvanceDialog.tsx (1)`
- `client/src/pages/factory/factoryadvancestab/dialogs/CashAccountAdjustmentDialog.tsx (1)`
- `client/src/pages/factory/factoryadvancestab/dialogs/BulkAdvanceWorkerAmountsTable.tsx (1)`
- `client/src/pages/factory/factoryadvancestab/components/DeductionsView.tsx (1)`
- `client/src/pages/factory/factory-location-inventory/dialogs/RemoveBalesDialog.tsx (1)`
- `client/src/pages/factory/factory-containers/PostOffloadUndoChargeDialog.tsx (1)`
- `client/src/pages/factory/factory-containers/PostOffloadEditChargeFields.tsx (1)`
- `client/src/pages/factory/factory-containers/PostOffloadDialogDialogSectionContent.tsx (1)`
- `client/src/pages/factory/factory-containers/PostOffloadDialog.tsx (1)`
- `client/src/pages/factory/daybook/FactoryDaybookDialogs.tsx (1)`
- `client/src/pages/factory/bale-stock-entry/StockEntryDialogs.tsx (1)`
- `client/src/pages/factory/PressingHourlyTargetCells.tsx (1)`
- `client/src/pages/factory/FactorySupplierStatementUsdEstimate.tsx (1)`
- `client/src/pages/factory/FactoryPendingInvoiceVerifyCardSection.tsx (1)`
- `client/src/pages/factory/FactoryLoadingDispatchTripEditor.tsx (1)`
- `client/src/pages/factory/FactoryInvoiceLinesTable.tsx (1)`
- `client/src/pages/factory/FactoryInvoiceCreateSectionCard.tsx (1)`
- `client/src/pages/factory/FactoryInvoiceChargesCard.tsx (1)`
- `client/src/pages/factory/FactoryInvoiceAddChargeParts.tsx (1)`
- `client/src/pages/factory/FactoryInsuranceDialogSection.tsx (1)`
- `client/src/pages/factory/FactoryEmployeeWithdrawalsTabDialog.tsx (1)`
- `client/src/pages/factory/FactoryEmployeeWithdrawalsTab.tsx (1)`
- `client/src/pages/factory/FactoryEmployeeWithdrawDialog.tsx (1)`
- `client/src/pages/factory/FactoryEmployeeDetail.tsx (1)`
- `client/src/pages/factory/FactoryEmployeeBonusesTab.tsx (1)`
- `client/src/pages/factory/FactoryEmployeeAdvancesTabDialog.tsx (1)`
- `client/src/pages/factory/FactoryEmployeeAdvancesTab.tsx (1)`
- `client/src/pages/factory/FactoryContainerCreateCardSection.tsx (1)`
- `client/src/pages/factory/CreateProformaV5DetailsForm.tsx (1)`
- `client/src/pages/daybook/RetailTransferVoucherParts.tsx (1)`
- `client/src/pages/containerdetail/components/ContainerErpSellDialog.tsx (1)`
- `client/src/pages/containerdetail/components/ContainerDetailFreightDialog.tsx (1)`
- `client/src/pages/containerdetail/components/ContainerDetailDialog1.tsx (1)`
- `client/src/pages/accountslegacy/EditAccountOpeningBalanceFields.tsx (1)`
- `client/src/pages/accounts/HistoricalOpeningResolver.tsx (1)`
- `client/src/pages/accounts/EditAccountDialog.tsx (1)`
- `client/src/pages/accounts/AccountDialogsContent.tsx (1)`
- `client/src/pages/accountingcreate/components/SupplierForm.tsx (1)`
- `client/src/pages/accountingcreate/components/StockItemForm.tsx (1)`
- `client/src/pages/accountingcreate/components/LedgerAccountForm.tsx (1)`
- `client/src/pages/accountingcreate/components/EmployeeForm.tsx (1)`
- `client/src/pages/SupplierProfitReconciliation.tsx (1)`
- `client/src/pages/MonetaryFxAccountingCard.tsx (1)`
- `client/src/pages/EditSupplier.tsx (1)`
- `client/src/pages/BulkStockCorrection.tsx (1)`
- `client/src/pages/AccountingOpenItems.tsx (1)`
- `client/src/components/vouchers/VoucherEntryInputCells.tsx (1)`
- `client/src/components/vouchers/FxWalletPayment.tsx (1)`
- `client/src/components/vouchers/CreditNoteItemRow.tsx (1)`
- `client/src/components/stock-transfer/SmartTransferGeneratorDialogSectionTableBody.tsx (1)`
- `client/src/components/stock-transfer/SmartTransferGeneratorDialogSection.tsx (1)`
- `client/src/components/report-builder/SourcePeriodFields.tsx (1)`
- `client/src/components/report-builder/SourceMappingSections.tsx (1)`
- `client/src/components/report-builder/ImportedMappingReview.tsx (1)`
- `client/src/components/financial/CostCenterHistoricalContent.tsx (1)`
- `client/src/components/erprunpayroll/ERPRunPayrollViewSection.tsx (1)`
- `client/src/components/chat-widget/TransferContainerCards.tsx (1)`
- `client/src/components/chat-widget/POImportDraftCard.tsx (1)`
- `client/src/components/chat-widget/ConfirmCards.tsx (1)`
- `client/src/components/StockItemEditDialog.tsx (1)`
- `client/src/components/SpOffloadLandedCharges.tsx (1)`
- `client/src/components/ExchangeRateSettings.tsx (1)`
- `client/src/components/ExchangeRateInput.tsx (1)`
- `client/src/components/EditMixBatchDialogSection.tsx (1)`
- `client/src/components/EditMixBatchDialogContent.tsx (1)`
- `client/src/components/DailyRateModal.tsx (1)`
- `client/src/components/CreateMixBatchDialogSection.tsx (1)`
- `client/src/components/BaleWeightEditDialog.tsx (1)`
