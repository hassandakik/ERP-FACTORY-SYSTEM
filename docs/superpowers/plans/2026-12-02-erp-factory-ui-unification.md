# ERP and Factory UI Unification Follow-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Resolve the confirmed ERP and Factory presentation and interaction gaps from the 2 December 2026 audit, with evidence that equivalent controls behave consistently.

**Architecture:** Reuse the application's existing page-state, header, tab, filter, table, export, confirmation and formatting components. Keep data acquisition and business rules in their current mode-specific models; expose the query state that the presentation needs. Use independently reviewable phases and focused behavioral checks alongside each change.

**Tech Stack:** React, TypeScript, TanStack Query, the existing shadcn/Radix controls, Tailwind CSS, Vitest and Testing Library.

**Spec:** Repository `docs/ui-unification/plan.md`, `docs/ui-unification/closeout.md`, and the confirmed audit coverage register in this document.

**Reviewed baseline:** `Hassan-Merhi/ERP-FACTORY-SYSTEM`, main commit `357d2f11d69d574924ad7bebdd3bb0f087a271b4`.

**Status:** All eleven phases are implemented and verified on the unified branch. The [completion record](../../ui-unification/2026-12-02-completion.md) identifies the source revisions, results, retained exceptions and GitHub Actions startup limitation. Pull request #3585 tracks the single integration into `main` and its current merge status.

## Global Constraints

- Original scope: “presentation and interaction only.” Existing accounting, stock, permission and posting logic remain the governing contracts.
- “PageHeader” is the page-frame standard. Embedded panels do not repeat the hub title.
- “LoadingState / EmptyState / ErrorState” distinguish loading, a successful empty response and a failed request.
- “PDF” means a real PDF file; “Print” means the browser print dialog. Offline PDF uses “PDF needs a connection.”
- “Add <thing>”, “Save” / “Saving…”, “Update”, “Delete”, “Refresh”, “Export”, “Print” and “Clear filters” follow the existing action vocabulary. Preserve explicit business-operation labels where the operation is more specific.
- Shared table numbers are right-aligned with `tabular-nums`; money, quantity and status presentation uses the established helpers.
- Preserve company scoping, hidden cost columns, export permissions, existing filtered/full/monthly export variants, date semantics and current rounding.
- Preserve scanner-specific inputs and kiosk headers, print/label layouts, normal form date inputs, approved mobile header variants and the documented V5 workbook exception.
- Preserve supported old links and intentional nested URL keys. A parent and its child must not both own the same query parameter.
- Do not raise the UI ratchet baseline to make a newly introduced inconsistency pass.
- The user authorized implementation of all eleven phases on the single branch `feature/ui-unification-all-phases-20261202`, followed by one merge to `main` after the combined work is complete. [Pull request #3585](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/pull/3585) tracks that merge.

## Review Focus

1. A statement's transactions succeed while its opening-balance request fails: show an incomplete/error state, not a fabricated zero opening balance. Covered in Phase 1.
2. A company changes while access is pending or failing: do not display another company's data or erase the requested permitted deep link before access resolves. Covered in Phases 2 and 4.
3. A bookmarked nested tab or old URL is opened, then browser navigation occurs: restore the permitted selection without an outer/inner query-key collision. Covered in Phase 4.
4. PDF export is offline, denied or returns an empty response: no print fallback or silent failed download; give the specific connection or failure message. Covered in Phase 3.
5. Filters shrink a paginated result, or figures include zero, negative values and hidden costs: keep a valid page and preserve financial/quantity meaning and visibility. Covered in Phases 5 and 6.

## Delivery sequence

| Phase | Deliverable | Depends on | Status |
|---|---|---|---|
| 1 | Correct data loading, empty and error states | Updated baseline inventory | Complete |
| 2 | Correct Factory access-loading and restricted states | Phase 1 conventions | Complete |
| 3 | Standard exports and correct Print/PDF behavior | Existing shared export helpers | Complete |
| 4 | Persistent page and hub navigation | Phase 2 access handling | Complete |
| 5 | Shared filters, dropdowns and pagination | Phase 4 navigation | Complete |
| 6 | Shared tables, numbers and statuses | Phase 5 controls | Complete |
| 7 | Unified headers, tab appearance and wording | Phase 4 navigation; Phase 6 table presentation | Complete |
| 8 | Shared confirmations and accessible controls | Existing operation contracts | Complete |
| 9 | Complete developer-only screens | Phases 1–8 conventions | Complete |
| 10 | Strengthen regression prevention | Tests added during Phases 1–9 | Complete |
| 11 | Final integration and acceptance review | Phases 1–10 | Complete |

The phases land as independently reviewable changes on one branch. Shared files have a single owner at each step. Focused checks accompany each phase, and Phase 11 runs the repository gates against the combined revision.

## Existing interfaces to reuse

Paths in the phase file lists below are relative to `client/src/` unless they begin with `tests/`, `scripts/`, `config/` or `docs/`.

| Concern | Current implementation and contract |
|---|---|
| Query states | `components/ui/page-state.tsx`: `LoadingState`, `EmptyState`, `ErrorState`; retry uses the existing `onAction` and `actionLabel` props. |
| Access restrictions | `components/RestrictedTabsState.tsx`; show it only after a successful access result establishes that no tabs are permitted. |
| URL state | `useHubQueryState<T>({ key, allowedValues, defaultValue, ... })` from `hooks/use-hub-query-state.ts` returns the selected value and its setter. It also supports `knownValues`, `clearKeys`, `omitDefault`, `enabled`, `legacyQueryKey` and `parentSection`. Supported keys are `section`, `tab` and `mode`. Local selections replace the current URL, and Back and Forward restore existing entries. |
| Page and tabs | `components/PageHeader.tsx`; `components/ui/tabs.tsx`: existing `Tabs` and `PillTabButton` patterns. |
| Search / dropdowns | `components/ui/search-field.tsx`; `components/ui/select.tsx`. Preserve scanner and editable-combobox exceptions. |
| Period | `components/ui/period-filter.tsx`: `PeriodFilterValue = { fromDate: string; toDate: string; preset: PeriodPreset }`; `onChange(value)`; `requireBoundedRange` only for reports that already require both dates. |
| Pagination | `components/PaginationBar.tsx`: one-based `page`, `totalPages`, `total`, `pageSize`, `onPageChange`. Adapt existing zero-based local indices at the component boundary. |
| Tables and formatting | Existing `Table` / `ErpListTable`; `lib/moneyDisplay.ts`; `lib/formatNumber.ts`; `components/StatusBadge.tsx`. |
| Exports | `ReportExportMenu` from `components/export/ReportExportMenu.tsx` takes page-owned options with `id`, `label` and `onSelect`, plus optional `kind` and `disabled`. `ExportButton` supports a single format. |
| Download and filename | `lib/exportFile.ts`: `downloadFromUrl(url, { fileName, ...options }): Promise<string>`; `exportFileName(subject, extension, options)`. The caller catches rejection and displays “Export failed.” |
| Confirmation | `components/ConfirmHost.tsx`: `confirmAction(options): Promise<boolean>`; `components/ConfirmDialog.tsx` for operation-specific content, pending states and stronger confirmations. |
| Settings save state | `components/SectionSaveBar.tsx`: `isDirty`, `isSaving`, `onSave`, `onReset`, optional `disabled`. |

No second UI framework or generic query wrapper is required by this plan.

---

## Phase 1 — Correct loading, empty and failure states

**Outcome:** A request failure cannot be presented as a legitimate zero balance, no sales, no stock or missing customer.

**Affected screens:** ERP Sales Report details; Agent Ledger statements and opening balance; shared Shops/Warehouses; Factory Containers; Customer Statement; Sheets & Sacks. Also bring existing state presentation in Net Position Details, GIT Truck/Location, linked-PO/receiving, Containers/Stock OTW, Accounts, Stock Item Detail and Master Bales onto the common controls.

**Primary files:**

- `pages/salesreportdetail/useSalesReportDetailModel.ts`; `pages/SalesReportDetail.tsx`.
- `pages/agents/useAgentLedger.ts`; `pages/agents/AgentStatementTransactionsTable.tsx`; `pages/Agents.tsx`.
- `pages/properties/usePropertyRentalPageUiState.ts`; `pages/properties/PropertyRentalPage.tsx`; `pages/properties/PropertyRentalUnitsTable.tsx`.
- `pages/factory/useFactoryContainersState.ts`; `pages/factory/FactoryContainers.tsx`.
- `pages/factory/useFactoryCustomerStatementData.ts`; `pages/factory/FactoryCustomerStatement.tsx`.
- `pages/factory/useFactorySheetsAndSacksState.tsx`; `pages/factory/FactorySheetsAndSacksCardSection.tsx`.
- Secondary state panels: `pages/NetProfitDetails.tsx`, `pages/git-mockup/TabTruckLocation.tsx`, `pages/intercompany/LinkedTradesEditorContentCardSection.tsx`, `pages/intercompany/IntercompanyLifecycleContentCard.tsx`, `pages/Containers.tsx`, `pages/StockOTWContent.tsx`, `pages/AccountsTabs.tsx`, `pages/StockItemDetail.tsx`, `pages/factory/FactoryMasterBales.tsx`.

**Tasks and checks:**

- [x] Reconcile these findings against the implementation starting SHA. Record already-fixed items with current evidence.
- [x] Create `tests/ui/ui-unification-data-states.test.tsx`. Assert that failed initial requests render a retryable error and do not render the corresponding empty-success copy. Assert successful empty responses still render an empty state.
- [x] Include an Agent Ledger case where transactions succeed and the opening-balance fetch fails: no zero opening balance is displayed as a successful result.
- [x] Expose the existing query `error`, `isError`, loading and refetch values through the page models. Remove the failed-pre-period-request-to-zero fallback.
- [x] Render the shared states in the affected views. Preserve valid 404/not-found distinctions, existing retry controls and company/filter context.
- [x] Keep stale/refetch failures visibly distinct from fresh success; do not replace a previous valid report with silently fabricated zeros.
- [x] Run the focused test file. Commit the phase as an independently reviewable change.

**Complete when:** Failure, loading, successful-empty and successful-data cases are distinct for every listed screen; retry recovers without discarding the user's filters.

## Phase 2 — Correct Factory access-loading states

**Outcome:** Access pending, access failure and successful restriction have distinct presentations.

**Primary files:** `pages/factory/FactoryPartiesHub.tsx`, `FactoryDaybook.tsx`, `FactoryPayrollHub.tsx`, `FactorySupplierHub.tsx`, `FactoryProductionIntelHub.tsx`, `FactoryBalesHub.tsx`, `FactoryImport.tsx` in the same directory; `pages/AccountsLegacy.tsx`.

**Tasks and checks:**

- [x] Create `tests/ui/ui-unification-access-states.test.tsx` for pending, failed, permitted and successful-no-tabs responses, including a company switch.
- [x] Carry access-query error/refetch state into each hub. A failed access request shows `ErrorState`; a pending request shows loading; a successful response with no permitted tabs shows `RestrictedTabsState`.
- [x] Keep protected content hidden until access for the selected company is established.
- [x] Preserve the requested tab while access is unresolved; do not normalize it to a different tab because the permission response has not arrived.
- [x] Replace the Factory Import message that currently conflates loading/failure with no permitted tabs, and align Accounts' restricted presentation.
- [x] Run the focused cases and commit.

**Complete when:** Access failures can be retried, no affected hub stays in an indefinite loading state after failure, and permissions/deep links remain correct.

## Phase 3 — Standardize exports and Print/PDF behavior

**Outcome:** Export controls and failures behave consistently while retaining every current export variant.

**Primary files:**

- `pages/factory/useFactoryLocationInventoryProformaActions.ts`; `pages/factory/factory-location-inventory/dialogs/FinalizeProformaDialog.tsx`.
- `pages/factory/factoryproformas/ProformaCardDetails.tsx`.
- `pages/factory/FactoryInvoiceLoadingActiveSession.tsx`; `pages/factory/factoryinvoiceloadingscan/components/SessionHistoryCard.tsx`.
- `pages/NetProfitDetailsPageHeaderSection.tsx`; `pages/containers/ContainerToolbar.tsx`; `pages/StockOTWContent.tsx`; `pages/factory/FactoryRefSacReportPanel.tsx`.

**Tasks and checks:**

- [x] Create `tests/ui/ui-unification-export-behavior.test.tsx`. For the saved-proforma action, offline PDF displays “PDF needs a connection” and invokes neither printing nor downloading.
- [x] Test a successful PDF, a denied response and an empty response; failure produces the common toast and no success presentation.
- [x] Replace direct API-window PDF actions with the existing downloader and filename helper. Retain Proforma Card's already-correct offline behavior.
- [x] Move existing export options onto `ReportExportMenu` / `ExportButton`. Preserve Net Position Full/Monthly, Containers filtered/full, existing columns, selected dates and REF SAC scope.
- [x] Keep WhatsApp and Refresh as their own actions; standardize the Export trigger and supported format order.
- [x] Verify representative exported content against its pre-change fixture, including hidden-cost/export permissions. Do not add unsupported export formats or expand paged-list exports.
- [x] Run the focused tests and commit.

**Complete when:** Print opens printing, PDF downloads a PDF, offline PDF has the agreed message, failed downloads are explained, and all existing export variants remain available.

## Phase 4 — Preserve page and hub navigation

**Outcome:** Permitted tabs can be reopened from links and restored on refresh or browser navigation.

**Primary files:** `pages/TrackingHub.tsx`, `pages/GITMockup.tsx`, `pages/ImportStockItems.tsx`; Factory `FactoryImport.tsx`, `FactoryKpis.tsx`, `useFactoryKpisState.ts`, `FactoryCustomerStatement.tsx`, `useFactoryCustomerStatementData.ts`, `FactorySheetsAndSacks.tsx`, `useFactorySheetsAndSacksState.tsx`, `DailyProductionReport.tsx`, `FactoryLoadingDispatchOverview.tsx`, `FactoryLoadingDispatchOverviewTabs.tsx`.

**Tasks and checks:**

- [x] Create `tests/ui/ui-unification-navigation.test.tsx` covering each migrated page, direct links, remount/refresh, URL navigation events and restricted tabs.
- [x] Adopt `useHubQueryState` with the current tab IDs; do not rename data or permission keys.
- [x] Use `tab` for standalone pages. For nested hubs, use the existing `section` / `tab` convention and retain compatibility with current links such as `/tracking?tab=git-tracking`.
- [x] Ensure the standalone and embedded GIT and Sheets & Sacks variants do not compete with their parent for a query key. Record the final canonical and legacy URL mapping in the phase change.
- [x] Replace Loading Dispatch's hand-built management tabs with the shared keyboard-operable tab controls.
- [x] Preserve the shared hook's existing history behavior; Back/Forward must synchronize existing navigation entries, without requiring every tab click to create a new history entry.
- [x] Run the navigation cases and commit.

**Complete when:** The intended permitted tab is restored, parent/child selections coexist, old links still work, and access loading does not erase the requested selection.

## Phase 5 — Unify filters, dropdowns and pagination

**Outcome:** Equivalent list and report controls have the same interaction while preserving their result sets.

**Primary files:**

- `pages/factory/FactoryMasterBales.tsx`; `pages/factory/RefSacReportTables.tsx`.
- `pages/factory/FactoryKpis.tsx`; `pages/factory/factorysheetsandsacks/components/MovementLog.tsx`.
- `pages/factory/FactoryStockQueryWorkspace.tsx`; `pages/factory/FactorySupplierScoreboard.tsx`; `pages/factory/FactoryWaste.tsx`.
- `pages/NetProfitDetailsPageHeaderSection.tsx`.
- `pages/intercompany/LinkedTradesEditor.tsx`; `pages/intercompany/RedistributeInvoiceCard.tsx`; `pages/intercompany/IntercompanyLifecycle.tsx`; `pages/vouchers/useNormalIntercompanyVoucher.tsx`.

**Tasks and checks:**

- [x] Create `tests/ui/ui-unification-filter-behavior.test.tsx` for one-sided date ranges, reset behavior, status filtering and a filtered result shrinking below the current page.
- [x] Migrate list searches, native dropdowns and report dates to `SearchField`, `Select` and `PeriodFilter`.
- [x] Preserve blank/all-values sentinels, query parameters, existing default periods and current debounce behavior.
- [x] Replace Master Bale and REF SAC pagers with `PaginationBar`. Adapt zero-based indices to its one-based API; keep existing page sizes.
- [x] Preserve the current bounded/unbounded date contract. Do not migrate normal transaction/form dates as though they were report period filters.
- [x] Run behavior checks and visually inspect control layouts; commit.

**Complete when:** Results before and after migration match, filters can be cleared consistently, and a filter change never leaves the user stranded on an invalid page.

## Phase 6 — Unify tables, numbers and statuses

**Outcome:** Equivalent tables and values share their presentation without altering values or visibility.

**Primary files:**

- `pages/properties/PropertyRentalUnitsTable.tsx`; `pages/properties/usePropertyRentalPageState.tsx`; `pages/factory/FactoryRentalShops.tsx` and its imported Factory Shops stylesheet.
- `pages/factory/FactoryMasterBales.tsx`; `pages/factory/RefSacReportTables.tsx`.
- `pages/IntercompanyRequests.tsx`; `pages/intercompany/LinkedTradesEditorContentCardSection.tsx`; `pages/intercompany/IntercompanyLifecycleContentCard.tsx`.
- Local formatter owners used by those live screens: `pages/intercompany/useLinkedTradesEditorContentState.ts`; `pages/intercompany/useIntercompanyLifecycleContentStateHelpers.ts`.

**Tasks and checks:**

- [x] Move the rental listing onto the existing shared table pattern, preserving its phone layout, visible columns, actions and row identity.
- [x] Remove the separate Factory Shops table skin where it conflicts with the common presentation.
- [x] Apply right alignment and `tabular-nums` to numeric report cells.
- [x] Replace local dollar strings and formatter definitions with the existing money/quantity helpers, explicitly preserving currency and displayed precision.
- [x] Map the live Master Bale, REF SAC and Intercompany Request statuses to the shared status component; preserve their meanings and underlying values.
- [x] Verify representative fixtures containing zero, negative and large values and hidden-cost users. Run existing formatter tests; add a behavioral test only where a concrete transformation or visibility regression needs coverage.
- [x] Visually compare the tables in both themes and phone/desktop sizes, then commit. Do not add tests that merely repeat CSS class names.

**Complete when:** Shared table presentation is used, matching statuses look consistent, and amounts, quantities, precision and cost visibility retain their intended meaning.

## Phase 7 — Unify headers, tab appearance and wording

**Outcome:** Equivalent screens use the same page hierarchy and ordinary action vocabulary.

**Primary files:** `pages/agents/AgentListPanel.tsx`, `pages/Agents.tsx`, `pages/PartiesHub.tsx`, `pages/Suppliers.tsx`, `pages/Customers.tsx`, `pages/Daybook.tsx`, `pages/TrackingHub.tsx`, `pages/GITMockup.tsx`, `pages/git-mockup/TabTruckLocation.tsx`; Factory `FactoryPartiesHub.tsx`, `FactoryCustomers.tsx`, `FactoryPayrollHub.tsx`, `FactorySheetsAndSacks.tsx`, `FactoryMasterBales.tsx`.

**Tasks and checks:**

- [x] Give Agent Ledger the shared page-header/actions layout while preserving its two-pane and phone workflows.
- [x] Use one Parties header hierarchy. Proposed common order: Suppliers, then Customers; append Factory-only sections in their existing relative order. On an unkeyed URL, select the first permitted common tab; preserve explicit supported links.
- [x] Remove the duplicate embedded Tracking hero. Keep appropriate standalone page headings.
- [x] Remove the custom Tracking/GIT, Payroll and Sheets & Sacks tab appearance overrides; retain the selected-state and keyboard behavior delivered in Phase 4.
- [x] Use consistent “Add Account”, “Add Customer”, “Add Voucher” and ordinary Master Bale/REF SAC create/save wording, with shared primary-button styling. Preserve specific workflow labels such as Finalize or Reverse.
- [x] Inspect desktop/phone and light/dark presentation. Verify each embedded panel has the intended heading hierarchy, then commit.

**Complete when:** Shared concepts have consistent header placement, tab styling and ordinary action labels, with no duplicate parent heading.

## Phase 8 — Unify confirmations and accessible controls

**Outcome:** Removal/confirmation interactions are clear, cancellable and keyboard-operable.

**Primary files:** `pages/agents/AgentListPanel.tsx`, `pages/agents/useAgentLedger.ts`, `pages/Agents.tsx`, `pages/Daybook.tsx`, `pages/factory/daybook/FactoryDaybookDialogs.tsx`, `pages/properties/PropertyRentalPage.tsx`, `components/daybook/DaybookFilterBar.tsx`, `pages/daybook/DaybookFilters.tsx`, `pages/factory/daybook/FactoryDaybookFilters.tsx`.

**Tasks and checks:**

- [x] Create `tests/ui/ui-unification-confirmation-accessibility.test.tsx`. Assert cancelling Agent Ledger removal performs no mutation; confirming removes only the listing once.
- [x] Add the shared confirmation before Agent Ledger unpinning. Wording must say “Remove from Agent Ledger” and explain that the account and transactions remain.
- [x] Migrate the ERP/Factory Daybook and rental confirmation presentation to the existing shared API. Preserve void/reversal/hard-delete distinctions, warning text, pending disabling and any stronger confirmation requirements.
- [x] Render removable Daybook chips as real buttons, with names such as “Remove [filter]”, and verify keyboard activation.
- [x] Add the selected/pressed state to ERP Detailed/Condensed controls and verify its announcement.
- [x] Standardize the equivalent optional-entry filter labels as “All entries”, “Exclude optional” and “Only optional”, retaining each mode's existing values and behavior.
- [x] Run focused interaction tests, verify focus return/cancel behavior and commit.

**Complete when:** The affected controls work with keyboard and assistive technology, cancellation performs no action, and confirmation labels accurately describe each existing operation.

## Phase 9 — Complete developer-only screens

**Outcome:** Developer tools follow the same presentation rules while remaining developer-only.

**Primary files:**

- `pages/UnifiedAccountingDashboard.tsx`; `pages/useUnifiedAccountingDashboardState.tsx`.
- `pages/GroupConsolidationAccounting.tsx`; `pages/useGroupConsolidationAccountingState.tsx`.
- `pages/UnifiedAccountingRollout.tsx`; `pages/useUnifiedAccountingRolloutState.tsx`.
- `pages/settings/ExcelAppearanceSettingsTab.tsx`; `pages/settings/useExcelAppearanceSettingsTabState.ts`.

**Tasks and checks:**

- [x] Migrate developer dashboard/consolidation/rollout page tabs and relevant states, table presentation and report dates using the conventions already established.
- [x] Replace Excel Appearance's native selectors and add the shared per-section save/dirty presentation.
- [x] Create `tests/ui/ui-unification-settings-save.test.tsx`: editing makes the section dirty; discard restores saved values; failed save keeps the draft and dirty indication; successful save clears it; company switching does not carry a draft to another company.
- [x] Keep Restore Defaults distinct from Discard: defaults change the draft; discard restores the last saved settings.
- [x] Verify non-developer access remains restricted and displayed accounting results match their fixtures.
- [x] Run the relevant focused tests, visually inspect and commit.

**Complete when:** Developer screens have consistent tabs/controls, settings show reliable unsaved/saving/saved feedback, and access/calculation contracts are preserved.

## Phase 10 — Strengthen regression prevention

**Outcome:** The behavioral gaps found by this audit cannot be hidden by a passing legacy-pattern count.

**Primary files:** `scripts/audit-ui-unification-ratchet.mjs`, `config/ratchets.json`, the focused behavioral test files created in Phases 1–9, and `docs/ui-unification/plan.md`.

**Tasks and checks:**

- [x] Confirm that failure-state, access-recovery, tab-navigation, offline-PDF, keyboard-chip, pressed-state and Agent-removal checks are included in the normal relevant frontend test command.
- [x] Demonstrate that each behavioral regression check fails on its old behavior; do not rely on assertions that only inspect imports or class strings.
- [x] Lower per-file ratchet baselines where migrated patterns were removed. Preserve justified print/scanner/workbook exceptions.
- [x] Keep the existing static rules and exceptions. Make baseline regeneration refuse any per-file increase. Use focused tests for query outcomes and accessible interactions.
- [x] Update the finding/exception register and document which properties are checked by tests, the ratchet and visual inspection.
- [x] Run the ratchet and relevant frontend cases, then commit.

**Complete when:** Meaningful behavior checks cover the confirmed regressions, no baseline was raised to conceal them, and the remaining exceptions have specific reasons.

## Phase 11 — Final integration and acceptance review

**Outcome:** One exact combined code revision has evidence for the completed audit scope. The [completion record](../../ui-unification/2026-12-02-completion.md) lists the browser, workbook, PDF and local database evidence already collected. The final application checkpoint includes main `af0edda7`; its source tree, complete verification evidence and remote-CI limitation are recorded there.

**Tasks and checks:**

- [x] Reconcile every row in the coverage register below with the implementation and final commit SHA.
- [x] Run the applicable repository gates: `npm run check`, `npm run lint`, `npm run test:frontend`, `npm run audit:ui-unification`, and `npm run build`. Record failures accurately and distinguish unrelated existing failures.
- [x] Verify the affected routes in both ERP and Factory with representative desktop/phone sizes, light/dark themes, normal and restricted roles, and keyboard navigation.
- [x] Exercise failed requests and retry, company switching, nested deep links, valid empty results, report filters, pagination and export variants in a controlled environment.
- [x] Verify representative exports contain the expected filtered rows, columns, totals and permitted cost information. Confirm the action labels match actual file/print behavior.
- [x] Compare UI changes against existing display and operation contracts; use nonproduction fixtures for interactions that would otherwise mutate business records.
- [x] Publish a completion record: final SHA, completed phases, evidence, preserved exceptions and any unresolved blockers. Treat live deployment verification as a separate recorded result if a release is requested.

**Complete when:** Every finding is evidenced as fixed, a documented approved exception, or an explicit unresolved blocker. Claim completion only for the scope actually verified.

## Verification commands and reporting

For a new focused frontend file, use the repository's existing frontend runner:

```bash
npm run test:frontend -- tests/ui/ui-unification-data-states.test.tsx
npm run test:frontend -- tests/ui/ui-unification-access-states.test.tsx
npm run test:frontend -- tests/ui/ui-unification-export-behavior.test.tsx
npm run test:frontend -- tests/ui/ui-unification-export-costs.test.tsx
npm run test:frontend -- tests/ui/ui-unification-navigation.test.tsx
npm run test:frontend -- tests/ui/ui-unification-filter-behavior.test.tsx
npm run test:frontend -- tests/ui/ui-unification-table-values.test.tsx
npm run test:frontend -- tests/ui/ui-unification-headers.test.tsx
npm run test:frontend -- tests/ui/ui-unification-confirmation-accessibility.test.tsx
npm run test:frontend -- tests/ui/daybook-page-behavior.test.tsx
npm run test:frontend -- tests/ui/ui-unification-developer-screens.test.tsx
npm run test:frontend -- tests/ui/ui-unification-settings-save.test.tsx
```

The unfiltered `npm run test:frontend` command discovers these suites through `vitest.config.frontend.ts`. `npm run test:backend -- tests/ui-unification-ratchet.test.ts` checks the static audit separately. The Chromium fixture matrix runs with `node tests/e2e/ui-unification-browser.mjs` after `npm run build` and Chrome installation. The [UI unification standards](../../ui-unification/plan.md#regression-coverage-and-retained-exceptions) describe the checks and the retained exceptions.

Each phase's implementation record should name its SHA, affected screens, checks performed, results and remaining exceptions. A static source pass is not proof of runtime behavior or production deployment.

## Audit coverage register

| Confirmed finding group | Owning phase(s) | Implementation and evidence |
|---|---|---|
| Sales Report details failed request shown as no sales | 1 | Shared retry state, successful empty response and last complete report are distinct in the data-state fixtures. |
| Agent Ledger transactions and opening balance | 1 | The ledger withholds opening, running and closing values after either required read fails. Data-state fixtures exercise a failed opening read with successful transactions and a failed opening refresh after a complete result. |
| Agent Ledger custom header and inconsistent Add wording | 7 | `PageHeader` and Add Account are shared across both layouts. Heading and data-state review preserves selection and the phone statement workflow. |
| Agent Ledger immediate unpin without confirmation | 8 | Confirmation identifies the account and explains what removal does. Accessibility fixtures cover Cancel, return focus, pending actions and one unpin request. |
| Shops and Warehouses failed load shown as empty | 1 | The shared rentals page shows retryable errors separately from successful empty units. Focused data-state cases exercise both entry points. |
| Rental table differences and separate Factory Shops skin | 6 | Shared desktop table preserves columns, group counts and unit actions. The populated Chromium probe checked ERP and Factory rows and phone cards in both themes. |
| Rental delete dialog presentation | 8 | `ConfirmDialog` retains the active-contract guard. Interaction fixtures exercise the guard and cancellation without a request. |
| ERP and Factory Parties header, order and customer action differences | 7 | Both hubs use one heading and Suppliers before Customers. Heading tests and Chromium verify order, permitted fallback, direct links and Add Customer. |
| Daybook filter-chip keyboard behavior | 8 | Native Remove buttons respond to Enter and Space. Accessibility fixtures and Chromium exercise keyboard removal. |
| ERP Daybook Detailed and Condensed selected state | 8 | Layout buttons expose `aria-pressed`. The Daybook suite reproduces the original missing state, and Chromium checks the announced selection. |
| Daybook New Voucher and optional-entry wording | 7, 8 | Add Voucher and the three shared optional-entry labels use the established action vocabulary. Interaction tests check each mode's original filter values. |
| ERP and Factory Daybook inline confirmation patterns | 8 | Shared dialogs preserve operation-specific warnings, pending locks and the Factory authorization handoff. Tests exercise cancellation, Escape and focus return. |
| Intercompany Payment Requests local status and dollar display | 6 | Shared badges and money display preserve request status and exact whole and fractional amounts. Table-value fixtures cover amounts beyond JavaScript's safe integer range. |
| Intercompany linked PO and receiving states, selectors and numeric formatting | 1, 5, 6 | Retryable read states, shared Select and aligned numeric cells preserve charge scope and receiving validation. Filter fixtures cover relationship and warehouse choices. |
| Tracking and GIT nested tab persistence and custom appearance | 4, 7 | Parent `section` and child `tab` remain independent. Focused navigation tests exercise legacy URLs and Back/Forward. Chromium checks keyboard navigation and reload. |
| GIT Truck/Location duplicate hero and error presentation | 1, 7 | The embedded panel uses the Tracking heading and shared request states. Standalone GIT keeps its own header. |
| Import Stock Items tab persistence | 4 | Standalone `tab` values survive a direct link, remount and navigation events in the navigation suite. |
| Net Position Details exports, date filter and error retry | 1, 3, 5 | Shared states, Full and Monthly exports, and `PeriodFilter` preserve distinct as-of and balance-change semantics. Export and filter fixtures check the request dates. |
| Containers and Stock OTW export controls and states | 1, 3 | The filtered export waits for a complete list while the full server export remains available. Parsed XLSX tests verify permitted monetary cells and restricted quantity-only workbooks across ERP, Supplier Partner and Stock OTW paths. |
| Factory Containers failed request shown as zero or empty | 1 | Retryable error and complete snapshot handling replace the false zero or empty display. The data-state suite exercises the failed read. |
| Factory Customer Statement failed request and local tabs | 1, 4 | A 404 retains Customer not found. Other failures offer retry. The data-state and navigation suites exercise direct links and recovery. |
| Sheets & Sacks failures, local tabs, styling and Movement Log filter | 1, 4, 5, 7 | Shared states and tabs, deliberate URL ownership and the Movement Log period selector preserve stock and movement scopes. Focused state, navigation and period checks cover the changes. |
| Factory access-query failures across the six hubs | 2 | Parties, Daybook, Payroll, Supplier Intel, Production Intel and Bales distinguish loading, failed access and confirmed restriction. Focused cases verify retry and company isolation. |
| Factory Import access state and local tabs | 2, 4 | Permission results settle before the Import route normalizes its tab. Access and navigation fixtures exercise pending and restricted states. |
| Factory KPIs local tabs and date pair | 4, 5 | Company-scoped settings resolve available tabs and report dates stay bounded. Focused checks cover pending settings, failed settings and retry with the deep link retained. |
| Payroll hub active-tab gradients | 7 | The Payroll hub uses the default pill appearance. Header and navigation review preserves tab access and URLs. |
| Loading Dispatch management tabs and keyboard behavior | 4 | Shared tabs provide keyboard navigation and tab-to-panel associations. Focused tests cover financial restrictions and Arrow-key selection. |
| Master Bales and REF SAC controls, pager, states, values and wording | 1, 5, 6, 7 | Shared controls, pager and badges preserve weights, status and access. Chromium checks that filtering resets to page one, and that Clear search stays aligned and returns focus. |
| REF SAC reports status filter, pager, values and export wording | 3, 5, 6 | Export, status filtering and pagination preserve the report scope. Numeric and browser fixtures cover signed values, fixed-scale weights and hidden price, receipt and reconciliation cells. |
| Location Inventory saved-proforma offline PDF opened printing | 3 | The offline PDF action reports **PDF needs a connection**. The focused fixture checks the message and absence of printing or download. |
| Proforma and Invoice Loading Scan PDF download handling | 3 | Authenticated downloads preserve report scope and show errors for denied, empty or invalid responses. Local PostgreSQL tests verify proforma permissions and loading PDFs. |
| Factory Stock Query, Supplier Scores and Waste Tracking date filters | 5 | Shared period controls retain one-sided and bounded contracts, existing defaults and saved dates. Filter fixtures include expired relative preset labels. |
| Accounts loading and restricted state presentation | 1, 2 | Factory Accounts waits for a successful current-company grant, with distinct failure and restriction states. Access fixtures also cover ERP Accounts. |
| Stock Item Detail custom states and retry | 1 | Shared page states preserve retry and distinguish a missing item from a failed request. Both run in the data-state suite. |
| Developer accounting dashboard, consolidation and rollout | 9 | Shared tabs, tables and report periods preserve developer-only access and booked accounting values. Focused and Chromium checks cover deep links, values, release states and the phone checkbox. |
| Developer Excel Appearance selectors and save feedback | 9 | Shared controls preserve draft, discard, save and company-switch behavior. Chromium verifies draft discard and preview contrast across the tested palettes. |
| Passing static ratchet misses behavioral failures | 10, 11 | Phase 10 completed focused regression discovery, baseline protection and the tightened caps. Phase 11 records final combined verification in the completion record. |

## Evidence and approved exceptions

Source standard: [UI Unification Plan](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/blob/357d2f11d69d574924ad7bebdd3bb0f087a271b4/docs/ui-unification/plan.md).

Prior closeout and retained exceptions: [UI Unification Closeout](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/blob/357d2f11d69d574924ad7bebdd3bb0f087a271b4/docs/ui-unification/closeout.md).

Reviewed revision: [357d2f11d69d574924ad7bebdd3bb0f087a271b4](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/commit/357d2f11d69d574924ad7bebdd3bb0f087a271b4).

Keep the documented scanner/label/print layouts, normal form date inputs, deliberate nested hub keys, special mobile header contracts and V5 styled workbook exception. Do not revive retired V2/V3 allocation screens or source-test-only legacy pages as part of this work. The already-fixed theme-toggle accessible name is not an outstanding finding.

The proposed common Parties ordering in Phase 7 is an implementation-plan decision; it is not represented as a previously approved owner decision. Existing explicit deep links and mode-specific sections remain supported.
