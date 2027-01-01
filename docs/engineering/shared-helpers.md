# Shared helpers: use these, do not write another

Every item below has one shared home. A PR that adds a new copy fails the
**Shared helper rules** check, for people and AI tools alike.

Check your branch before pushing:

```bash
git fetch origin main && npm run audit:shared-helpers
```

## What to use

| Rule | When you need | Use | Not |
|---|---|---|---|
| `session-company` | The company a request belongs to | `resolveActiveCompanyId(req)` in `server/routes/helpers/resolveActiveCompanyId.ts` | `factoryCompanyId \|\| currentCompanyId`, in either order |
| `business-date-client` | Today's date in the browser | `getAppDate()` in `client/src/lib/queryClientGetAppDate.ts` | `new Date().toISOString().slice(0, 10)`, which is the UTC date |
| `business-date-server` | Today's date on the server | `getClientDate(req)` for a date a person saves or views, `companyBusinessDate(companyId)` for one the company shares or that is saved without a choice, `businessToday()` (Beirut) for file names, job keys and reports over several companies, and `businessDayOf(moment, timezone)` for the day of a stored moment, in `server/lib/dateUtils.ts`. `utcToday()` is only for the HMD connector, which counts in UTC days | The same UTC expression |
| `money-helper` | Parse, add or round money on the server | `toMoney`, `sumMoney`, `roundCents`, `moneyString` in `server/lib/money.ts` | A local `money()`, `round2()` or `toCents()` |
| `error-reply` | Answer a failed request | `sendHttpError(res, error)` in `server/lib/httpHandlers.ts`; add `{ message, code }` to send your own fixed text or code for an unexpected failure (a refusal keeps its own), or `UNEXPECTED_FAILURE` when there is nothing better to say | `res.status(500).json(...)` |
| `error-responder` | Refuse with a status and message | Throw `HttpError` (`server/lib/httpError.ts`), then `sendHttpError`; when replies carry a code, `knownErrorReply([...])` in `server/lib/knownErrorReply.ts` | A local `sendError()` or `errorResponse()` |
| `clear-refusal` | Refuse from inside a route or transaction, so the user sees why | `throw new HttpError(status, message)`, or `throw HttpError.about(status, message, errorFacts({ bale: ref }))` to name the record, from `server/lib/httpError.ts`. To explain an error inside a page, add `<ErrorHelpButton />` from `client/src/components/error-help/ErrorHelpButton.tsx` | `throw new Error("Bale not found")`. It is answered as a server error |
| `no-company-reply` | Refuse a request when no company is selected | `sendNoCompanySelected(res)` in `server/lib/noCompanySelected.ts` | `res.status(400).json({ message: "No company selected" })` |
| `permission-context-reply` | Refuse a user who has no active company, or no role in it | `if (replyToPermissionContextError(res, error)) return;` from `server/lib/permissionContextReply.ts` | `if (error instanceof ActiveCompanyPermissionContextError) return res.status(...)...` |
| `sha256` | Fingerprint text or a file | `sha256Hex(value)` in `server/lib/sha256.ts` | `createHash("sha256").update(value).digest("hex")` |
| `route-id` | Read an id from a URL or query | `parseId` in `server/lib/parseId.ts` (`parseStrictId` when "01" must be refused), or `validateRequest` | A local `positiveId()` |
| `required-value` | Require an id or text inside a service | `positiveIdCheck`, `positiveNumberIdCheck`, `requiredTextCheck` or `limitedTextCheck` in `server/lib/requiredValue.ts`, given your own error | A local `positiveId()` or `requiredText()` |
| `list-pagination` | Read page and limit | `parseListPagination` in `server/lib/listPagination.ts` | A local `parsePagination()` |
| `escape-html` | Put text into generated HTML | `escapeHtml` in `shared/escapeHtml.ts` | A local `escapeHtml()` |
| `is-record` | Check an unknown value is an object | `isRecord` in `shared/typeGuards.ts` | A local `isRecord()` |
| `display-format` | Show a number, amount or date | `client/src/lib/format`: `formatNumber`, `formatFixed`, `formatQuantity`, `formatKg`, `formatTrimmed`, `formatStockBalance`, `formatMoney`, `formatDate`, `formatDateTime`, `formatDayMonth`, `formatWeekdayDate`, `formatTimeAgo`, `formatTrackingDay` (all follow the user's date format); US dollars: `formatUsd`, `formatUsdOrZero` or `formatUsdTrimmed` in `client/src/lib/moneyDisplay.ts` | A local `fmt()`, `formatQty()` or `fmtDate()` |
| `file-dates` | Print a date in a file or message the server makes | `(await loadFileDates(req.session.userId)).day(value)`, or `.dayTime(value)`, in `server/lib/fileDates.ts`. Leave the user out for an automatic send | `date.toLocaleDateString(...)` |
| `typing-delay` | Wait until someone stops typing before searching | `useDebounce(value, ms)` in `client/src/hooks/use-debounce.ts`; `useDebouncedState(value, ms)` when the search must also clear at once | `setTimeout(() => setDebouncedSearch(value), 300)` in an effect |
| `page-split` | Show a long list that is already loaded | `useClientTablePagination(total, stepSize, filters)` in `client/src/hooks/use-client-table-pagination.ts` (first step again when `filters` changes): `paginate(rows)`, `page`, `totalPages`, `setPage`, `resetPage`, with `PaginationBar` below the rows, which shows the next step as the reader scrolls. For a list the server pages, use `useLoadedPages` in `client/src/hooks/use-loaded-pages.ts` with the same bar: it asks for page 1, then one more page each time the reader nears the end | `rows.slice((page - 1) * 100, page * 100)`, or Previous and Next buttons |
| `stat-card` | A summary or KPI card | `StatCard` in `client/src/components/StatCard.tsx` | A new `SummaryCard` or `KpiCard` |
| `save-action` | Save something from a screen | `useSaveAction({ mutationFn, invalidate, success, onSaved, errorTitle })` in `client/src/hooks/use-save-action.ts`; see [Saving a change from a screen](#saving-a-change-from-a-screen) | `useMutation({ ..., onError: saveErrorToast(toast, { title }) })` with its own refresh and message |
| `save-error-toast` | Say that something other than a save failed | `saveErrorToast(toast, { title })(error)` from `client/src/lib/saveErrorToast.ts` | `onError: (e) => toast({ title, description: e.message, variant: "destructive" })`. It hides the "saved, waiting to send" message when offline |
| `content-disposition` | Name a file the server sends | `contentDisposition(fileName)`, or `contentDisposition(fileName, "inline")` to show it, in `server/lib/contentDisposition.ts` | A header written by hand, such as `attachment; filename="..."`. A name with Arabic letters makes the download fail |
| `excel-bytes` | Send or write an Excel file | `sendWorkbook(res, workbook, fileName)` in `server/excelHelper.ts`; for the bytes alone, `writeWorkbookBuffer(workbook)` in `server/lib/exportWorker/workbookWorker.ts` | `workbook.xlsx.writeBuffer()`. It runs on the main thread, where a large file holds up every other request |
| `excel-fill` | Colour a cell, add the logo or fit column widths in an Excel file | `solidFill(argb)`, `companyLogoImage(workbook)` and `fitColumns(sheet)` in `server/lib/excelSheet.ts`. For a plain table, `sendUniversalExcelWorkbook` in `server/services/universalExcelExport.ts` builds the whole file | A `{ type: "pattern", pattern: "solid", ... }` object |
| `business-day` | Know what day it is for a company | `companyBusinessDate(companyId)` in `server/services/accounting/companyBusinessDate.ts`, in the timezone saved in Settings, or Beirut (`shared/companyTimeZone.ts`) when none is saved. The pressing hall works on Beirut time: `pressingToday()` in `shared/pressingTimeZone.ts` | `timeZone: "Asia/Beirut"` in a report |
| `containers-on-the-way` | Tell which factory containers are on the way | `FACTORY_CONTAINERS_ON_THE_WAY.has(status)` in `shared/factoryContainersOnTheWay.ts` | `new Set(["PENDING", "IN_TRANSIT", "ARRIVED"])` |
| `document-heading` | Put the company's name, logo and design on a file the server makes | `loadCompanyDocumentIdentity(companyId)` in `server/services/companyDocumentIdentity.ts` gives `heading` and `appearance` (its `logoDataUrl` goes to `companyLogoImage(workbook, logo)`). The three Excel styling functions in `shared/universal-excel` need the `appearance` and do not compile without it. A file over several companies uses `DEFAULT_EXCEL_APPEARANCE_SETTINGS`; a template people send back passes `undefined`. To draw the logo and name on a sheet, use `addCompanyHeading` in `server/lib/excelSheet.ts`. To style and send a finished report in one call, use `sendFinancialReport`, `sendFactoryReport` or `sendDocumentWorkbook` in `server/services/companyReportWorkbook.ts` | `"DAKZO SYSTEMS"` typed at the top of a report |
| `company-number` | Treat one company differently | A rule in `shared/companyRules.ts`, saved per company and off for a new one: `companyHasRule(companyId, rule)` on the server, `hasCompanyRule(company, rule)` on a loaded company. For an agreement of one company (a rental contract, an opening balance), `COMPANY.ZAMBIA` in `shared/knownCompanies.ts` | `companyId === 19` |
| `role-list` | Ask whether a role may do something | `hasRolePermission(role, "company.privileged")` in `shared/accessControlV2RolePermissions.ts`, or `isRoleIn(MANAGEMENT_ROLES, role)` in `shared/roleGroups.ts` | `["Admin", "Owner", "Developer"].includes(role)` |
| `button-spinner` | Show that a button's work is running | `<Button isLoading={save.isPending && t("module.saving")}>` in `client/src/components/ui/button.tsx`: it shows the spinner and the text, and cannot be pressed twice | `{save.isPending ? <Loader2 className="animate-spin" /> : null}` in a button |
| `currency-symbols` | Show a currency's sign | `currencySymbol(code)`, or `currencyAmountPrefix(code)` straight before an amount, in `shared/currencyCatalog.ts`. The currencies of a factory container and its charges are `FACTORY_CHARGE_CURRENCIES` | `{ USD: "$", EUR: "€" }` in a page |
| `avatar-colors` | Show a coloured circle with a person's or supplier's initials | `avatarColor(name)` and `initials(name)` in `client/src/lib/avatars.ts` | `const AVATAR_COLORS = [...]` in a page |
| `report-colors` | Colour an Excel sheet or a PDF | `XL.brand`, `XL.danger`, … for Excel and `PDF.brand`, `PDF.danger`, … for a PDF, from `shared/reportColors.ts`. Name what the colour means. The brand colours become the company's accent colour by themselves; the ones with a meaning (paid, late, warning) never change | `argb: "FF1F3864"` |
| `company-pdf` | Start a PDF on the server | `createCompanyPdf(companyId, { margin: 40 })` in `server/services/companyPdf.ts`. Then `drawCompanyHeading(doc)` draws the company's logo and name, and `pdfCompanyName(doc)` gives the name, both from `server/lib/pdfDocument.ts`. Pass `null` for a file about several companies | `new PDFDocument({ margin: 40 })` |
| `pdf-document` | Make a PDF file on the server | `pdfBytes(doc)` for the bytes or `streamPdf(res, doc, fileName)` to send it, `drawCompanyLogo(doc)`, and `registerArabicFont`, `containsArabic` and `createArabicLayout` for Arabic names, in `server/lib/pdfDocument.ts` | `doc.on("data", ...)`, the logo's path, or a local Arabic shaper |
| `pdf-table` | Draw a table in a PDF file on the server | `createPdfTable(doc, { columns })` in `server/lib/pdfTable.ts`, then `table.row([...])` for each row, with `{ fill, bold, gap, line }` for a total and `keepWithNext` for a group heading. It repeats the headings on each page, makes a row taller when a name wraps, and draws Arabic names | `doc.text(value, colX[i], y, { width: colW[i] })` with its own page breaks. Long names print over the next row |
| `company-lock` | Make changes of one kind in a company wait for each other | `lockCompany(tx, "productionBonus", companyId)` in `server/lib/companyLocks.ts`, or `lockCompanyWithClient(client, ...)` with a plain database client. Add a new lock to its list | `pg_advisory_xact_lock(84023, companyId)`. A mistyped number locks nothing, and no error says so |
| `print-document` | Print generated HTML | `printDocument(html)` in `client/src/lib/printDocument.ts`. Give a report the shared look with `reportPrintCss({ landscape })` and the `PRINT` colours from `shared/printStyles.ts`; it then prints in the company's accent colour | `window.open("")` plus `.print()`. A button that prints the current page with `window.print()` is fine |
| `old-alias` | Debounce, confirm or KPI card | `useDebounce`, `ConfirmDialog`, `StatCard` | `useDebouncedValue`, `ConfirmationDialog`, `KPICard` |

### Saving a change from a screen

`useSaveAction` in `client/src/hooks/use-save-action.ts` is the shared save:

```ts
const save = useSaveAction({
  mutationFn: (values: Values) => apiRequest("POST", "/api/things", values),
  invalidate: [["/api/things"]],
  success: "Thing saved",
  onSaved: () => setOpen(false),
  errorTitle: "Save failed",
});
```

It loads the listed queries again, shows the message, then runs `onSaved`. On a
failure it shows `errorTitle` with the server's reason, except for errors the app
has already explained (`_handledGlobally`: a save kept on the device while
offline, another company opened).

| Option | When |
|---|---|
| `success` as a function | The message depends on the reply. Return nothing to show none; add `variant: "destructive"` when part of the work failed |
| `waitForRefresh: true` | The button must stay busy until the lists are loaded again |
| `errorFallback` | A text for a failure without a reason |
| `errorText` | The server's reason needs other words |
| `onFailed` | Something must close or reload after a failure. It also runs for a failure the app already explained, so check `isHandledGlobally(error)` when the form should stay as it is then |
| `networkMode` | The save must also be tried without a connection |
| `onStart` | Something must change as the save starts: the old error goes, the screen locks |
| `onAccepted` | With `waitForRefresh`, a step that must not wait until the lists are loaded |
| `errorTitle: () => undefined` | The screen shows the reason itself, from `onFailed` or `save.error` |

`errorTitle` is required, so a refused save never looks like a button that does
nothing. It may be a function: return a whole message for a failure that needs
other words, or nothing when the screen itself shows that failure. Use plain `useMutation` only when the screen shows the new value before
the server answers and takes it back after a failure. Name its type with
`SaveActionResult<Reply, Values>` when you pass a save to another component.

Lists that always go out of date together have a name in
`client/src/lib/refreshGroups.ts`: `invalidate: refreshGroups.stockItems`, or
`refreshLists(refreshGroups.stockItems)` outside a save (`await
refreshListsAndWait(...)` when the next step needs the new rows). For every query
of one company under an API path, list `companyApiFamily(path, companyId)`. Add a group when a third
place needs the same lists.

### Showing a total bar

A list with amounts, weights or quantities that can be added up ends in a total
bar. On a `DataTable`, give the column a `total`; the bar then follows the
filters and becomes a totals card on phones:

```tsx
{ id: "amount", header: "Amount", numeric: true, cell: (row) => fmt2(row.amount),
  total: (rows) => fmt2(sumRows(rows, (row) => row.amount)) }
```

Pass `totalRows` when `rows` is only one page of a longer list, and
`totalRows={null}` when the server left rows out, so a partial total is never
shown. A hand-written table uses `TableTotals` from
`client/src/components/ui/table-totals.tsx`. `sumRows` and `sumRowsByCurrency`
are in `client/src/lib/sumRows.ts`. Do not add up rates, prices per unit, or
amounts in different currencies.

These also have one home and are covered by existing checks: API addresses
(`client/src/lib/api/endpoints.ts`), role checks (`hasRolePermission`), long lists
(`sendBoundedList`), balances (the balance engine) and Excel exports
(`ReportExportMenu`).

## How the check decides

- **New code** must use the shared helper.
- **Existing code** is left alone until you rewrite the line. Moving or renaming a
  file is fine.
- **`escape-html`** is stricter: if you change a file that still has its own copy,
  replace it. Rules become this strict once the swap is known to be safe.

Swapping company, date or money code can change results. Do it on purpose, with a
test, one area at a time. See [unification-plan.md](unification-plan.md).

## Exceptions

Add one entry to `SHARED_HELPER_EXCEPTIONS` in
`scripts/lib/shared-helper-rules.mjs`: one rule, one file, a reason, an owner and
an end date. The repository owner approves it in the PR.

## Adding a rule

Create the shared helper first, then add the rule to
`scripts/lib/shared-helper-rules.mjs`, a row above, and an example in
`tests/ci-shared-helpers.node.test.mjs`.
