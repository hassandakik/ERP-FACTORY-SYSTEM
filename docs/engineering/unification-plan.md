# Unification plan

Move repeated code onto one shared version, one small PR at a time. The rules in
[shared-helpers.md](shared-helpers.md) stop new copies; this plan removes the old
ones. Counts are from 2026-12-23. For covered items, get the current count with:

```bash
node scripts/audit-shared-helpers.mjs --list
```

## Phase 1: stop new copies (this PR)

The check, the guide, and a module map that is tested against the real folders.

## Phase 2: convert what already has a shared helper

| Order | Item | Left to convert | Risk and how to do it |
|---|---|---|---|
| Done | Browser dates, `escapeHtml` | all | Fixed yesterday's date showing just after midnight. The POS draft matcher in `usePosDrafts.ts` now compares the company's day too. |
| Done | Small helpers: `isRecord`, route ids, paging, old aliases | 1 `isRecord` left on purpose | Page sizes and the wider input the permission guards accept are unchanged. `chatRedaction.ts` skips dates and is pinned by the HMD connector audit, so it stays. |
| Done | Summary cards, print windows | 15 cards and 7 windows left on purpose | The cards left are thin wrappers around `StatCard`, a list panel and a row of small counters. The windows left print labels and receipts, which keep their own layout. |
| Done | Number display: plain, fixed-decimal, quantity, kg and US dollar amounts | 40 copies removed | `lib/format` has `formatFixed`, `formatQuantity` and `formatKg`; `lib/moneyDisplay` has `formatUsdOrZero`. |
| Done | "No company selected" replies | all but 5, in 656 files | `sendNoCompanySelected(res)`, with the same reply. Those left are in `rentalRouteFactory.ts` and `registerProductBulkEditRoutes.ts`, which cannot be formatted without a code or query review. |
| Done | Content fingerprints | all but 1, in 139 files | `sha256Hex(value)`. Stored fingerprints are unchanged. The one left is in `readOfflineSalesDetailPages.ts`, where formatting would lengthen a long function. |
| Done | Required ids and text inside services | 35 in 35 files | `server/lib/requiredValue.ts`: four checks that take the error to throw. Those left answer differently on bad input, or sit in files that must be formatted first. |
| Done | Golden Coast error replies and setup check | 11 error tables, 10 setup checks | `knownErrorReply` in `server/lib/knownErrorReply.ts` answers from one table, and `requireGoldenCoastCompany` picks the company. The table fits other routes too; see row 5. |
| Done | Stock balances, tracking days, date ranges and dates with a dash | 17 in 15 files | `formatStockBalance`, `formatTrackingDay` and `toIsoLocalDate`; in components `formatDateOrDash` from `useFormatters()`. Stored days no longer show one day early west of Greenwich. |
| Done | "No active company or role" replies | all, in 31 files | `replyToPermissionContextError(res, error)`, with the same status, code and message. |
| Done | Other error tables with a code | 15 tables in 14 files | The same `knownErrorReply` table, for imports, mix batches, loading charges, bank reconciliation and others. Tables of one error stay as they are. |
| Done | "Save failed" messages in the browser | 453 in 243 files | `onError: saveErrorToast(toast, { title })`. 274 of them replaced "saved, waiting to send" with a red failure when offline. 23 are left in 14 files: they do something else on a failure too, or were being changed in another PR. |
| Done | Names of downloaded files | all but 2, in 49 files | `contentDisposition(fileName)`. An employee document with an Arabic name could not be downloaded at all. The two left are the ticket export, whose reviewed SQL is tied to its text, and the protected file download, which has its own rules. |
| Done | Writing and sending Excel files | all but 2 | `sendWorkbook(res, workbook, fileName)`. Files are written off the main thread, so a large report no longer holds up other requests. 2 are left: the sales form and the HMD connector. |
| Done | Excel cell colours, logo and column widths | all but 7, in 48 files | `solidFill`, `companyLogoImage` and `fitColumns` in `server/lib/excelSheet.ts`. The files look the same. 4 of those left are in 2 files pinned by the HMD connector audit, and 3 are in `buildLocationInventoryExcelWorkbook.ts`, where formatting would lengthen a long function. |
| Done | Company name, logo and design on Excel files | 45 files | `loadCompanyDocumentIdentity(companyId)` or `loadCompanyExcelAppearance(companyId)`. Only 4 reports used the design saved in Settings, and 6 had "DAKZO SYSTEMS" typed at the top. The styling functions now need the design, so a report without it does not compile. Files over several companies use the system design; templates people send back are unchanged. |
| Done | Making and sending PDF files, the logo and Arabic names | all but 1, in 24 files | `server/lib/pdfDocument.ts`: `pdfBytes`, `streamPdf`, `drawCompanyLogo`, `registerArabicFont` and `createArabicLayout`. The files are the same byte for byte. The one left is pinned by the HMD connector audit. |
| Done | Dates on screens and in files the browser makes | 129 files | `lib/format`: `formatDate`, `formatDateTime`, `formatDayMonth`, `formatDayMonthTime`, `formatWeekdayDate` and `formatTrackingDay`. All follow the user's date format setting, as the owner decided. Month names, clocks, file names and date inputs do not change. Files the server makes are two rows down. |
| Done | Numbers that show blanks or signs their own way | all but 7, in 7 files | `lib/format`: `zero` and `placeholder` give the text for zero and for a blank, `formatTrimmed` and `formatUsdTrimmed` show cents only when there are some. The 7 left do another job: spreadsheet cells, saved receipt lines, ISO days, amounts in the viewing currency, and two with their own markup or minus sign. |
| Done | Dates in files and messages the server makes | 24 places in 19 files | `loadFileDates(userId)` in `server/lib/fileDates.ts` gives `day` and `dayTime` in the date format of the person who asked for the file. An automatic send has no such person, so it spells the month out. Left on purpose: the stock and container lists, which also go out on a schedule; the weekly bale report, whose day columns have a fixed layout; and reports with the company's own Excel design, which has its own date setting. |
| 5 | Error replies | 89 in 67 files | Low. Done except these: 31 small functions that translate one area's own errors and already end in `sendHttpError`; 22 replies in files pinned by the HMD connector audit; and 36 that send extra details, answer a failed WhatsApp send, or sit in three files that must be split first (account migration, rental, ticket reports). |
| Done | Today's date on the server and on pages | all but 3, in 2 files | `companyBusinessDate(companyId)`, `businessToday()` and `businessDayOf(moment, timezone)`; pages use `getAppDate()` and the day arithmetic in `shared/factoryIntelligence/calendar.ts`. Automatic vouchers, stock journals and default report periods follow the company's day (Beirut when none is set), and the nightly factory stock journal runs at 23:45 Beirut. Left on purpose: `aiTools.ts` and `aiAgentTools.ts`, which the HMD connector audit pins; the connector's plans, which count in UTC days; checks that a text is a real date and sums on a date without a time, which UTC does correctly; and days read from stored times inside database queries (about 200), because the reports that share them must change together. |
| Done | Company selection | 49 in 34 files | `resolveActiveCompanyId(req)` picks the company the access boundary has already checked and bound the database to: the selected company on ERP addresses, the Factory company on Factory and Properties addresses. The activity log now files an ERP action under the ERP company. On hold by the owner's decision of 2026-12-26: payments of ERP container freight (`/api/factory/freight/:freightId/payments`) still follow the Factory company. No screen uses them, and the fix changes a route access rule, so it needs a reviewed record in the HMD connector audit first. |
| 8 | Money | 60 copies | Closed: the owner decided on 2026-12-26 to leave these as they are, because changing one can move a total by a cent. The 16 copies that gave exactly the same result as `moneyString` are done, with a test that compares them. The rest throw on bad input, keep 4 or 6 decimals, or round negative half cents the other way. New copies are still refused. |

## Phase 3: build the shared version, then convert

These have no agreed shared version yet. Each gets one, then a rule.

| Item | Found | Shared version to build |
|---|---|---|
| Save actions in the browser | 789 `useMutation` calls in 415 files | Done: every save uses `useSaveAction` for the refresh, the message and the failure. 6 are left on purpose, listed [below](#left-on-purpose). The `raw-save` UI ratchet fails on a new one |
| List refresh after a save | 1,475 `invalidateQueries` calls in 470 files | Done: pages name their lists in the `invalidate` option of `useSaveAction` or use a group from `client/src/lib/refreshGroups.ts`. The calls left are inside the shared refresh, live update and offline code. The `raw-refresh` UI ratchet fails on a new one |
| Search, filter and page state | 112 files hold their own search state | Typing delay: done, 15 of 16 private timers use `useDebounce` and the `typing-delay` rule stops new ones; waste dispatch keeps its own because it changes page in the same step. Page splitting: 10 more lists use `useClientTablePagination` and the `page-split` rule stops new copies. Filters with a page number: the audit log and the retail sales history now use `usePaginatedFilterState` too, which can remember a list for Back (`viewKey`) without keeping it for the whole session. Left alone: Tickets, whose address changes with each opened ticket, and small lists inside pop-ups |
| Database locks | 279 mentions in 226 files | Locks used in several places for a whole company: 17 now have a name in `server/lib/companyLocks.ts`, a database test proves each is still the same lock, and the `company-lock` rule stops new copies. Still typed out: files the HMD connector pins, seven files that first need formatting, the raw stock locks 9003 and 9004, and locks used in one place or for one record |
| PDF documents | 22 files start their own PDF | Done: making, sending, logo and Arabic font, and one table with page breaks, `createPdfTable` in `server/lib/pdfTable.ts`, used by 14 reports. Each keeps its own columns and colours; the `pdf-table` rule stops new copies. Left alone: the sales and Factory invoices, the stock report, the two worker bales reports and the loading report, whose layouts really differ and already break pages correctly, and the file pinned by the HMD connector audit |
| Server Excel files | 47 files build their own workbook | Writing, sending, colours, logo and widths are done. Plain tables already have a builder, `sendUniversalExcelWorkbook`: use it for new reports. Moving an existing report to it changes how the file looks, so the owner decides report by report |
| Container tracking | Separate ERP and Factory versions | Done: the weekly arrival-date refresh (`jsonCargoEtaService`), saving events and checks (`trackingRecorder`), and the status, container number and date rules (`tracking-rules.ts`). Left: the steps that try each carrier in turn, the live progress list and the monthly limit for 17track, which really differ between the two |

## Phase 4: easier navigation

- Done: joined the folder pairs into `stock-transfer-order` and `factory-proformas`.
- Left: `factorylocationinventory` with `factory-location-inventory`, and `factoryworkerdetail`
  with `factory-worker-detail`. Their paths are in the page list the HMD connector pins, so the
  connector repository has to change with them.
- Use kebab-case folder names that do not repeat the parent: `factory/invoices`,
  not `factory/factoryinvoices`.
- Sort the 125 loose files in `server/services/factory/` into topic folders.
- Do moves in their own PRs, with no other changes, using
  `scripts/codemods/move-to-feature-folders.mjs`: it updates every import and path list.

## Phase 5: one look and one set of lists

| Item | Shared version | Left on purpose |
|---|---|---|
| Company name, logo and colours on PDF, Excel and printed files | The design saved in Settings, else the company's own name | Labels, receipts and scanner screens keep their own layout |
| Failed loads, the business day and containers on the way | `FailedLoadBanner`, `companyBusinessDate`, `FACTORY_CONTAINERS_ON_THE_WAY` | A company with no time zone uses Beirut time: `companyTimeZone` in `shared/companyTimeZone.ts` |
| Currency signs, charge currencies and avatar colours | `shared/currencyCatalog.ts`, `client/src/lib/avatars.ts` | Nothing |
| Status, type and role badges | `client/src/lib/statusColors.ts` | Solid fills and chart categories |
| Colours written on a page (`bg-blue-600`) | The tokens in `client/src/styles/foundation/index-theme-tokens.css` and `index-brand-tone-tokens.css`: `brand` for the module colour, `success`, `warning`, `destructive`, `ink` for dark panels, `tone-*` where colours only tell things apart | Nothing: the `theme-token-ratchet` baseline is 0 |
| Stylesheets of one page | Shared pieces such as `PageHeader`, `StatCard`, `Card` and `DataTable`, with the shared tokens for colour | Nothing: the 32 page stylesheets are gone and the `theme-token-ratchet` baseline is 0 |
| Dollar amounts, page titles, tabs, buttons and browser export code | `formatUsd` in `@/lib/format`, `PageHeader` or `PlainPageTitle`, `useHubQueryState`, the sizes of `Button`, `@/lib/exportFile` | Nothing: the UI ratchet is at 0 for all five. Two tab groups inside a pop-up say why they are not in the address |
| Tables | `DataTable` from `@/components/ui/data-table` | 17, listed [below](#left-on-purpose). The `raw-table` UI ratchet fails on a new one |
| Pop-up forms | `FormDialog` from `@/components/form-dialog/FormDialog` | 12, listed [below](#left-on-purpose). The `ad-hoc-dialog-form` UI ratchet fails on a new one |
| Buttons that show a save in progress | `isLoading` on `Button` | 61 files that would grow past the size limit |
| Role lists | `shared/roleGroups.ts` | `requireRole(...)` on a route, which reads as its own list, and 6 files |
| Companies named by number | `COMPANY` in `shared/knownCompanies.ts` | 7 files: 5 would grow and 2 hold individually reviewed SQL. The rules themselves stay in code: each is tied to live contracts, accounts or vouchers, so moving one into Settings is an owner decision |

Joining ERP and Factory suppliers, workers, products and containers is separate
work: see [single-masters.md](single-masters.md).

## Left on purpose

Converting these would change what they do. Each is counted in `config/ratchets.json`, so the
number can only fall.

| Kind | Where | Why |
|---|---|---|
| Table | `FactoryProductionTargetsReportCapture`, `AttendanceReportImage`, `FixedProductionPlannerImage`, `MixBatchWhatsAppPreview` | Turned into a picture that is sent as a report or on WhatsApp |
| Table | `FactoryPosPrintTemplateParts` (2), `POSDialogs`, `PosImportPrintTemplate`, `vouchers/PrintTemplate`, `TabTruckLocationPrintTable` | Printed receipts and sheets with their own layout |
| Table | `FactoryStatusBuilder`, `VoucherEntriesTableSection`, `location-inventory/InventoryTable` | Typing grids, used like a spreadsheet |
| Table | `AccountTransactionRows`, `git-containers/ContainerTable` | Draw only the rows in view, for thousands of rows |
| Table | `ChatMessageBubble`, `report-builder/EditorGrid` | A table the assistant writes, and a sketch of a report layout |
| Pop-up form | `LabelPrintSettings`, `StockTransferOrderHeader`, `ProductionRawStockHelpers`, `FactoryMonthlyProductionMatrixDialogSection`, `StockItemDetailsDialogView` | Each change or tab is saved by itself; there is no single Save |
| Pop-up form | `RemoteSupportWatchDialog`, `SupplierDetailDialog`, `SalesSectionPanel`, `RetailReceiptFilterFields`, `DateJumpDialog` | Nothing to save: a viewer, a list, a filter or a date to jump to |
| Pop-up form | `SmartTransferGeneratorDialog`, `FixedProductionPlannerDialog` | A full working screen, not a form |
| Save | `useAccountDisplayOrder`, `useAgentCardPrepaid` | The screen changes before the server answers and goes back if it refuses |
| Save | `useRecordChangeMutation` | Itself a shared version: it checks the right to change an existing record before saving |
| Save | `ApplicationLanguageContext` | Changes the language of the whole app |
| Save | `useExcelAppearanceSettingsTabState` | A save that ends after switching company must touch only the first company's design |
| Save | `useFactoryWorkerAttendanceReportData` | Attendance ticks must be saved strictly one after another |
