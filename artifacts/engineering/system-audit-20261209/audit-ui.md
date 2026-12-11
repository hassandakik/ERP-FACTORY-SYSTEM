# UI Quality + UI Unification audit (desktop web)

Repo: `/home/user/ERP-FACTORY-SYSTEM`, HEAD `47b15f7f` (2026-12-09). Read-only audit.
Scope measured: `client/src`, non-test `.ts/.tsx` = **3,963 files / 585,229 LOC**; 85 CSS files / 14,292 LOC.
Scripts and raw outputs: `/tmp/claude-0/s/748928416110/scratchpad/ui/` (`metrics.mjs`, `tags.mjs`, `queries.mjs`, `wrappers.mjs`, `orphans.mjs`, `perfile.json`, `tag-examples.json`, `dataonly.txt`, `fmt.txt`, `colormaps.txt`, `destructive.txt`, `rawtable.txt`).
Method: regex/brace-aware JSX scans written for this audit, plus the repo's own two audit scripts. Counts are exact for the stated pattern; anything sampled or inferred is marked.

**Headline:** the "UI unification complete" claim holds for the five patterns the ratchet counts and for a handful of well-adopted primitives (PageHeader, SearchField, Select, export menus, toasts, confirmAction). It does not hold for tables, forms, formatters, status colours, page containers, KPI cards, per-page CSS skins or theming — and the ratchet itself **fails on HEAD**.

---

## (a) Metrics

### A1. Raw HTML vs design-system component, per module
Command: `node scratchpad/ui/metrics.mjs` (counts opening tags; tests excluded).

| Metric | ERP pages | Factory | Properties | Retail | POS | Payroll | Settings | components | components/ui | **Total** |
|---|---|---|---|---|---|---|---|---|---|---|
| Files | 1,098 | 1,362 | 86 | 114 | 170 | 67 | 189 | 374 | 65 | 3,963 |
| LOC | 167,160 | 206,578 | 9,169 | 17,565 | 25,712 | 11,440 | 28,217 | 56,460 | 7,026 | 585,229 |
| `<button` / `<Button` | 158 / 905 | 203 / 1,451 | 1 / 55 | 14 / 179 | 34 / 115 | 5 / 76 | 29 / 231 | 49 / 378 | 6 / 25 | **502 / 3,432** |
| `<input` / `<Input` | 92 / 292 | 59 / 528 | 3 / 35 | 10 / 53 | 17 / 21 | 0 / 63 | 7 / 74 | 36 / 168 | 2 / 6 | **226 / 1,247** |
| `<select` / `<Select` | 12 / 164 | 5 / 193 | 0 / 7 | **19 / 11** | 0 / 16 | 0 / 23 | 2 / 38 | 29 / 61 | 1 / 0 | **70 / 515** |
| `<table` / `<Table` | 76 / 137 | 86 / 149 | **12 / 1** | **21 / 0** | 5 / 10 | 0 / 10 | 7 / 14 | 23 / 14 | 2 / 1 | **232 / 337** |
| `<textarea` / `<Textarea` | 5 / 28 | 0 / 55 | 1 / 9 | 0 / 0 | 0 / 5 | 0 / 7 | 0 / 1 | 0 / 20 | 1 / 0 | 7 / 125 |
| `<dialog` / `<Dialog` | 0 / 88 | 0 / 209 | 0 / 5 | 0 / 9 | 0 / 10 | 0 / 21 | 0 / 22 | 0 / 35 | 0 / 3 | 0 / 404 |
| Inline `style={{` | 125 | 258 | 0 | 1 | 86 | 1 | 4 | 78 | 9 | **562** |
| Hex colours in TS/TSX | 362 | 306 | 27 | 5 | 45 | 1 | 9 | 136 | 5 | **991** |
| Arbitrary-value utilities (`w-[…]`, `text-[…]`, …) | 686 | 786 | 41 | 32 | 67 | 35 | 89 | 249 | 53 | **2,045** |
| `bg-[#…]`-style arbitrary colours | 109 | 43 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | **158** |
| Palette utilities (`bg-red-100` …) | 3,021 | 5,199 | 148 | 54 | 143 | 57 | 586 | 695 | 16 | **10,006** |
| Semantic token utilities (`bg-muted` …) | 4,104 | 5,267 | 148 | 386 | 491 | 226 | 805 | 1,267 | 223 | **12,994** |
| `dark:` variants | 1,443 | 2,429 | 69 | 22 | 55 | 18 | 195 | 252 | 9 | 4,511 |
| `bg-white` / `text-black` | 71 / 3 | 90 / 5 | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 9 / 1 | 0 / 0 | 171 / 10 |
| `window.confirm/alert/prompt` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0** |
| `useQuery` / `useMutation` | 439 / 255 | 470 / 392 | 19 / 25 | 50 / 22 | 54 / 18 | 13 / 25 | 96 / 66 | 108 / 55 | 0 / 0 | 1,290 / 870 |

Notes: raw `<table>` appears in **197 files with 74 distinct className recipes** (`grep -rnE '<table(\s|>)'`, 193 JSX + 11 HTML-string). Most hex colours are in print/label/WhatsApp-image HTML builders (top files: `pages/stockentryhistory/reportsLegacy.ts` 47, `pages/useTransporterStatementPdfExport.ts` 47, `lib/labelHtmlHelpers.ts` 38). `text-[11px]` alone accounts for 706 of 799 arbitrary text sizes (an un-tokenised but consistent size).

### A2. CSS
Commands: `find client/src -name '*.css' | xargs …` (see transcript).

| Measure | Value |
|---|---|
| CSS files / LOC | 85 / 14,292 (every file ≤300 lines — the size policy caused pair-splitting, e.g. `productionTargetsPremium.css` 295 + `productionTargetsTableAndLightTheme.css` 296) |
| Page- or module-scoped skin files | 34 under `pages/**`, 14 `styles/pos-*`, 6 Christmas files (1,485 LOC), 3 shell themes |
| `!important` | 151 (top: `premium-shell-navigation.css` 22, `StockItemsModern.css` 15, `propertiesLedgerLightTheme.css` 11) |
| Hex / `rgb(` literals | 798 / 637 (vs 2,640 `var(--…)`) |
| Files defining their own `--x: #hex` palette | 20 |
| `[data-testid=…]` used as a styling hook | 251 selectors (test ids are load-bearing for layout) |
| Gradients | 406 declarations in 52 files; plus 203 `bg-gradient/linear-to-*` in 96 TSX files |
| Distinct `border-radius` px values | 23 (2px … 24px, 999px) |
| Distinct `font-size` values | 53 |
| "hero" blocks | 10 distinct classes (`daybook-hero`, `voucher-hero`, `stock-items-hero`, `attendance-hero`, `pt-hero`, `bales-explorer-hero`, `bale-stock-entry-hero`, `pos-orders-hero`, `properties-payments-hero`, `properties-rentals-hero`) although plan.md says "no bespoke gradient hero" |
| Built CSS bundle | 741 KB raw / 85 KB gzip in one file — **reported by the coordinator, not measured by me** |

### A3. Component families — every implementation and its call sites
Command: `grep -rlE "<Name(\s|>|/|$)" --include=*.tsx client/src | grep -v .test.` (files / uses).

| Family | Implementations (files / uses) | Canonical should be |
|---|---|---|
| **Table** | shadcn `Table` 288 / 337 · raw `<table>` 189–197 / 221–232 (74 class recipes) · `erp-core/ErpListTable` 17 / 17 · `ResponsiveDataList` 3 · `mobile-card-table` 14 importers · `ResponsiveTableFrame` **0** · `ResponsiveReport` **0** · `TableViewOptions` 1 · no virtualisation library anywhere (`@tanstack/react-table`, `react-virtual`, `react-window` = 0) | `ErpListTable` (wraps `Table`) for lists; `Table` for report grids |
| **Pagination** | `PaginationBar` 19 / 21 · `ErpListPagination` 1 · `ui/pagination.tsx` **0 importers** · hand-built Prev/Next in 12 files (5 retail, 3 factory, 2 poimport, 1 suppliers, 1 tickets) | `PaginationBar` |
| **Page container** | `PageHeader` 204 / 219 · `PageShell` 4 · `ErpPage` 2 · `WorkspacePage` **0** · 116 distinct wrapper class strings and 32 padding recipes around `PageHeader` (heuristic, `wrappers.mjs`) | `PageShell` + `PageHeader` |
| **Toolbar / filter bar** | `SearchField` 125 / 129 · `DataTableToolbar` 6 · `ErpListFilters` 5 · `WorkspaceToolbar` **0** · `PeriodFilter` 54 / 58 · `usePaginatedFilterState` 11 | `ErpListFilters` + `SearchField` + `PeriodFilter` |
| **Date input** | native `type="date"` 243 uses in 186 files · `PeriodFilter` 54 · `Calendar` 18 / 19 · `DateJumpDialog` 1 | `PeriodFilter` for ranges; one `DateField` wrapper for single dates (does not exist) |
| **Numeric / money input** | `type="number"` 336 uses in 226 files · `inputMode="decimal"` 57 · `MoneyInput` 8 / 9 · `DecimalInput` 3 / 5 | `MoneyInput` / `DecimalInput` |
| **Confirm** | `confirmAction()` 50 files · raw `AlertDialog` 55 / 73 · `ConfirmDialog` 14 / 18 · `DeleteConfirmDialog` 8 · `ConfirmationDialog` 3 · `ConfirmPasswordDialog` 2 · `AdminAuthDialog` 2 · `AdminOverrideDialog` 1 · `WorkflowDialog` **0** | `confirmAction()`; `ConfirmDialog` for custom content |
| **Loading** | `Loader2` spinner 270 / 401 · `Skeleton` 194 / 428 · `LoadingState` 104 / 114 · `LoadingSkeleton` 8 / 10 · `LoadingRows` 3 | `LoadingState` (page) / `Skeleton` (in-table) |
| **Empty / error** | `EmptyState` ×3 definitions (`ui/page-state.tsx`, `ui/empty-state.tsx`, `ui/display-state.tsx`) 173 / 192 · `ErrorState` 131 / 146 | `ui/page-state.tsx` only |
| **KPI card** | `StatCard` 5 / 15 · `FactoryKpiCard` 1 / 6 · `KPICard` 1 / 4 · hand-built `text-2xl/3xl font-bold` value blocks: **158 in 78 page files** | `StatCard` |
| **Status badge** | `StatusBadge` 37 / 47 · `Badge` 442 / 818 · `<Badge className=…palette…>` 70 · raw rounded-full `<span>` pills 52 · local colour maps (≥3 entries) in **29 files** · `lib/voucherTypeBadge.ts` 4 importers | `StatusBadge`, `voucherTypeBadge` |
| **Submit button** | `FormSubmitButton` 11 / 12 · `ErpPendingButton` 6 / 9 · `<Button isLoading>` 2 — against 870 `useMutation` calls | `FormSubmitButton` |
| **Form field** | shadcn `FormField` 56 / 215 · `ErpField` 4 / 12 · bare `Label`+`Input` everywhere else | shadcn `Form` |
| **Account picker** | `UnifiedAccountPicker` 77 / 86 · `AccountAutocomplete` 2 · ad-hoc `CommandInput` popovers 16 | `UnifiedAccountPicker` |
| **Export** | `RowsExportMenu` 75 / 82 · `ExportButton` 62 / 73 · `ReportExportMenu` 18 / 19 | as is (good) |
| **Toast** | single `use-toast` (440 importers, 2,346 calls); no sonner / hot-toast | as is (good) |
| **Number formatter** | shared: `formatAmount` 210 files, `formatMoneyDisplay/formatUsd` 122, `formatQuantity/Kg/Count` 23 · **234 local `fmt*/format*` declarations in 154 files** outside `lib/` (54 named `fmt`) · `.toLocaleString(` 554 calls / 310 files · `.toFixed(` 485 / 238 · `Intl.NumberFormat` 32 / 23 | `lib/formatNumber`, `lib/moneyDisplay` |
| **Date formatter** | `useDateFormat()` (user preference) 74 files · `toLocaleDateString` 185 calls / 133 files (119 are `"en-CA"` machine dates) · date-fns in 89 files with 15 display patterns (`dd MMM yyyy` ×22, `dd/MM/yyyy`, `MM/dd/yyyy`, `MMM d, yyyy`, `M/d/yy` …) | `useDateFormat()` |

### A4. Code-detectable UX defects
Commands: `node scratchpad/ui/queries.mjs`, `node scratchpad/ui/tags.mjs`.

| Check | Result |
|---|---|
| `const {…} = useQuery` destructures | 1,014; **537 (53%) take neither a loading nor an error flag**; only 254 (25%) take `isError/error`; 245 use `data: x = []` so a failed request renders as an empty list |
| `const q = useQuery` (named) | 245; 173 have no `.isError/.error/.status` read in the same file |
| Global query error surface | none — `QueryCache.onError` only swallows AbortErrors (`lib/queryClientGetQueryFn.ts:225-246`); `retry: false` |
| Buttons with inline `.mutate()` and no `disabled` | 31 of 526 |
| Mutation files with no pending/submitting token at all | 87 of 429 (file-level heuristic; hooks and views are split, so treat as upper bound) |
| Icon-only buttons with no `aria-label`/`title`/`sr-only` | **207 of 576 (36%)** — factory 106, ERP 59, components 22, settings 12, payroll 6 |
| Inline destructive `.mutate()` (`delete/remove/cancel/void/reverse/reset`) | 38 candidates; 10 opened, 6 had no confirmation step |
| Dialog files with inputs but no `<form>` and no `useForm` | **192 of 224 (86%)** |
| `useForm` + `zodResolver` files | 24 |
| `<label>/<Label>` without `htmlFor` | 1,074 of 1,562 (some wrap their control; unverified split) |
| `<input>/<Input>` with no `id`, `aria-label` or field spread | 782 of 1,472 |
| `aria-invalid` | 11 uses in 8 files |
| Validation reported by toast instead of inline | 67 toast titles of the form "Validation Error / Missing … / … required" |
| Raw `<button>` without `type=` | 201 of 502 |
| Dialog content with no title in the same file | 10 of 496 |
| Dialog content with no description / `aria-describedby` | 156 of 496 |
| `onClick` on non-interactive elements | 8 (lint rule `noClickOnlyStaticElement` works) |
| `<img>` without `alt` | 0 of 34 |
| `bg-white` lines without a `dark:` partner | 19 of 152; light palette backgrounds without `dark:` 14 of 768 |
| Distinct z-index utilities | 11 (`z-30` ×199, `z-10` ×94, `z-20` ×60, `z-50` ×35 … three `z-2147483645..7` overlays) |

### A5. Navigation / routes
| Measure | Value |
|---|---|
| `<Route path=…>` elements | 307 (264 distinct paths) in 8 files; ~81–101 are redirects |
| Lazy page exports | 186 (`lazyPages.ts`), 236 `lazy(() => import(` in total |
| Nav definitions | ERP `app/erpPageRegistry.ts`; Factory `components/useFactoryVisibleSections.ts`; Properties `components/PropertiesSidebar.tsx` + `properties/config/propertiesNavigation*.ts`; Supplier Partner `lib/supplier-partner-navigation.ts`; POS `app/usePosNavigationItems.ts`; Retail `pages/retail/RetailNav.tsx` (one link); Command Palette (`CommandPalette*.ts`, `commandPaletteHubTabs.ts`); phone nav sheets ×2 and bottom navs ×2; `lib/parent-routes.ts` for Back |
| Static non-redirect routes with no literal inbound link outside route tables | 36 of 172 (`orphans.mjs`). Most `/…/accounting/*` are reached through prefixed links. **Likely true orphans (unverified beyond grep):** `/factory/reprint-labels`, `/factory/location-inventory-mockup`, `/factory/tickets/new`, `/tickets/new`, `/factory/transporters` |

### A6. The repo's own ratchets
| Ratchet | What it measures | State on HEAD |
|---|---|---|
| `scripts/audit-ui-unification-ratchet.mjs` | Per-file counts of 5 patterns only: native `confirm(`, raw export imports/blob downloads, `<h1` under pages, `<Tabs>` held in `useState`, `"$"` joined directly to `.toFixed/.toLocaleString` | **FAILS** — 8 new `raw-export` hits (7 in `pages/poimport/*.tsx`, 1 in `pages/suppliers/CentralizedSupplierHistoryPanel.tsx`), all from commit `b544d1bf` (2026-12-08) |
| Open baseline in `config/ratchets.json` | raw-export 17 hits / 16 files (factory 7) · bare-page-title 18 / 14 (factory 9) · component-state-tabs 3 / 3 · hand-built-usd **96 / 52 files (factory 68)** · native-confirm 0 | still open |
| `scripts/audit-ux-module-consistency.mjs` | Token presence only: 4 shells contain `WorkspaceRouteBoundary`; the boundary file contains 10 fixed strings; 10 named pages contain a filter-hook name and a `button-clear/reset-filters` test id; ≥180 lazy modules | passes (184 modules) |
| Layering ratchet | raw `fetch()` in pages/components 613 vs baseline 610 — **reported by the coordinator, not measured by me** | regressed |

Current totals from `node scripts/audit-ui-unification-ratchet.mjs --json` (3,963 files): raw-export **25 measured vs 17 baseline** (24 files, 8 failures), bare-page-title 18/18, component-state-tabs 3/3, hand-built-usd 96/96, native-confirm 0/0.

Not measured by either ratchet: raw `<table>/<select>/<input>/<button>`; local formatters that go through a helper named `fmt`; `$` followed by a function call (`` `$${fmt(x)}` `` — 18 such lines escape); local status colour maps; page containers and spacing; KPI cards; per-page CSS, hex, `!important`; form validation; pending/disabled states; aria labels; query error handling; date formats; label wording. `audit-ux-module-consistency` checks that strings exist, not that pages use the primitives.

### A7. Same screen type in four modules (one sample each; grep probes plus reading the files)

**List page**

| Aspect | ERP `pages/Customers.tsx` + `CompanyCustomersContent.tsx` | Factory `pages/factory/FactoryTransporters.tsx` | Properties `pages/properties/PropertyRentalPage.tsx` + `PropertyRentalUnitsTable.tsx` | Retail `pages/retail/RetailSalesHistory.tsx` |
|---|---|---|---|---|
| Header | `PageHeader`, actions as children (`:80`) | `PageHeader` nested in a hand-built flex row with a separate icon; actions outside it (`:171-200`) | `PageHeader` with `icon` prop and actions as children (`:120`), wrapped in the `properties-rentals-premium` skin (`:108`) | `RetailNav` pill + `PageHeader` |
| Stats | pill row, `Skeleton` while loading (`:86-118`) | hand-built uppercase `Card`s, hidden while loading (`:203-235`) | own `PropertyRentalStatCards` (hand-built `Card`s with `properties-rentals-stat` CSS, `:43-50`) | four bordered `div`s |
| Filters | `ErpListFilters` + "Reset filters" (`:122-148`) | column-header menus only, "Clear column filters", no search | own `PropertyRentalUnitFiltersBar` | `SearchField`, `PeriodFilter`, `Select` in a `Card` |
| Table | `ErpListTable` (`CompanyCustomersContent.tsx:47`) | raw `<table className="w-full text-sm">` (`FactoryTransportersFilterTable.tsx:32`) | shadcn `Table` (`PropertyRentalUnitsTable.tsx:50`) | no table: `Card` grid |
| Loading / error / empty | skeleton rows / `ErrorState` / empty | `Skeleton` / `ErrorState` / `EmptyState` (`:251-268`) | `LoadingState` / `ErrorState` / `EmptyState` | none / `ErrorState` / `EmptyState` |
| Export | none | `RowsExportMenu` | none on the list (payments log has one) | none |
| Pagination | none | none | none | `PaginationBar` |
| Status | — | — | `StatusBadge` plus `Badge className="bg-violet-600"` (`PropertyRentalTenantCell.tsx:13-15`) | raw `<span class="rounded-full bg-muted">` |
| Page padding | `py-3 sm:p-6` | `p-4 sm:p-6` | `space-y-4` + skin | `max-w-[1400px] p-3 md:p-5` |

**Create / edit form**

| Aspect | ERP customer form (`useCompanyCustomersState.tsx`) | Factory add transporter (`FactoryTransporters.tsx:60-118`) | Properties `property-rental/components/PaymentForm.tsx`, `StartContractForm.tsx` | Retail `RetailSackOffloadDialog.tsx`, `RetailProductEditor.tsx` |
|---|---|---|---|---|
| State | react-hook-form + shadcn `Form` | 6 `useState` | 3–4 `useState` | state in hooks, no `useForm` |
| `<form>` element (Enter submits) | yes | no | no | no |
| Inline field errors | 4 `FormMessage` | none (`disabled={!name}`) | none | none |
| Submit control | `FormSubmitButton` | `Button`, "Creating…" / "Create" | `Button` + `isPending` | `Button` + `isPending` |
| Amount / date inputs | `type="number"` | — | `type="number"` ×2, `type="date"` | raw `<select>` (`:214`) |
| Labels tied to fields | `FormLabel` | 3 bare `Label` | 6–8 bare `Label` | mixed |

The ERP sample is the only one on the documented pattern. Properties, aligned most recently, matches ERP on shell, header, table and states but not on forms, stats or filters.

---

## (b) Findings

### F-01 · The UI-unification ratchet fails on HEAD — **High**
Evidence: `node scripts/audit-ui-unification-ratchet.mjs` exits 1 with 8 `raw-export` failures (25 measured against a baseline of 17): `pages/poimport/{HistoricalOtwPreviewPanel,PropertiesCutoverAuditPanel,PropertiesParentCutoverPreviewPanel,PropertiesProductionCutoverPanel,PropertiesQuickCutoverReview,PropertiesTestCutoverPanel,SupplierTransferPreviewPanel}.tsx` and `pages/suppliers/CentralizedSupplierHistoryPanel.tsx:52`. `git log` dates all eight to `b544d1bf` (2026-12-08), six days after the completion record. The script is wired into `.github/workflows/pr-checks.yml:172`, and `2026-12-02-completion.md` itself records that GitHub Actions returned `startup_failure` and "main had required status checks disabled".
Impact: the guard rail that backs the "complete" claim is not gating merges; regressions land within a week.
Fix: move the eight JSON downloads to `downloadBlob`/`exportFileName`; make the audit a required check. Effort: **S**.

### F-02 · Newest screens ignore the design system and the formatter — **High**
Evidence: the same eight files are written as minified one-liners (max line length 1,819 chars in `CentralizedSupplierHistoryPanel.tsx`, 1,149 in `HistoricalOtwPreviewPanel.tsx`; 41 client files have lines >400 chars), which keeps them under the 300-line source-size policy without being small. `HistoricalOtwPreviewPanel.tsx:88-117` uses raw `<input>`/`<textarea>` with hand-typed classes, asks the operator to paste a "Reviewed mappings JSON" array (`:116-117`, parsed at `:59-62`) and to type voucher and account ids into free-text boxes (`:108`), and hand-builds Prev/Next paging.
Impact: financial cutover tooling with the weakest input validation and least readable code in the client; unreviewable diffs.
Fix: run Prettier on these files, count characters not lines in the size policy, replace JSON textareas with row editors and `UnifiedAccountPicker`. Effort: **M**.

### F-03 · Tables: three live implementations and 74 hand-rolled recipes — **High**
Evidence: A1/A3. 232 raw `<table>` in 197 files against 337 `<Table>`; `ErpListTable`, the documented standard, is in 17 files. Retail has **0** shadcn tables and 21 raw; Properties 12 raw vs 1. `<table className="w-full text-sm">` ×67, `"w-full text-xs"` ×13, plus 20+ `min-w-[NNNpx]` variants. No list virtualisation exists anywhere; only ~31 files paginate.
Impact: row height, header style, numeric alignment, sticky headers, hover and phone card fallback differ from page to page; large lists render every row.
Fix: `ErpListTable` for lists (add a `density` and `numeric` column API), `Table` for report grids; add a `raw-table` ratchet check. Effort: **L**.

### F-04 · Forms: 86% of dialog forms have no `<form>` and no validation library — **High**
Evidence: 192 of 224 dialog files that contain inputs have neither `<form` nor `useForm`; only 24 files use `useForm`+`zodResolver`; `aria-invalid` appears 11 times; 67 validations are delivered as toasts. Example `pages/factory/FactoryTransporters.tsx:104-113`: `useState` fields, `Button onClick`, `disabled={!name}`, label "Create". `FormSubmitButton` is used in 11 files, `MoneyInput` in 8, while `type="number"` appears 336 times.
Impact: Enter does not submit, required fields are signalled only by a disabled button, errors appear in a toast away from the field, screen readers get no invalid state; number inputs accept scroll-wheel changes and locale-dependent decimals on money fields.
Fix: shadcn `Form` + zod schema + `FormSubmitButton` as the one dialog-form pattern; `MoneyInput`/`DecimalInput` for amounts and quantities. Effort: **XL** (do the 30 highest-traffic dialogs first: **L**).

### F-05 · Status and voucher-type colours contradict each other across pages — **High**
Evidence: `lib/voucherTypeBadge.ts:6-14` Payment = red, Receipt = green, Journal = slate, Sales = blue. `pages/transactionjournal/utils.tsx:24-28` Payment red, Receipt green, **Journal blue, Sales purple**. `pages/useCompanyCustomersState.tsx:13-15` **Payment green, Receipt blue, Journal purple**. `pages/suppliers/supplierDisplay.ts:75-77` same as customers. `pages/agents/AgentStatementPanelTypes.ts:8-9` Journal blue, Invoice purple. 29 files hold local colour maps; `StatusBadge` is in 37 files against 442 using `Badge` directly.
Impact: a Payment is red in the journal and green on a customer statement; users cannot learn one colour language. plan.md states "one colour meaning per status across the system" as done.
Fix: route every voucher-type pill through `voucherTypeBadge` and every status through `StatusBadge`; add a ratchet for `Record<string,string>` maps of palette classes. Effort: **M**.

### F-06 · Theming is done by aliasing Tailwind colour families to one hue — **High**
Evidence: `styles/erp-unified-theme.css:11-98`, `styles/factory-unified-palette.css`, `styles/properties-unified-theme.css` each redefine 66 variables (`--color-{blue,indigo,purple,violet,sky,fuchsia}-{50…950}`) to a single hue 217. TSX contains 1,380 uses of the purple/indigo/violet/sky/fuchsia utilities, which therefore render blue in ERP, Factory and Properties but keep their real colour in the POS shell (no alias there). Combined with F-05, "Journal blue / Sales purple" badges are the same colour on screen. The Properties shell loads both the ERP theme (scoped to `erp` and `properties`) and its own theme; 198 of 263 unique lines in the Properties theme are identical to the ERP theme after renaming the prefix.
Impact: class names lie about colour, category distinctions collapse silently, the same component looks different in POS, and three files must be edited to change one brand value.
Fix: one `theme.css` keyed by `data-app-shell`, semantic tokens (`bg-primary`, `text-info`) in components, codemod the 1,380 utilities, then delete the aliases. Effort: **L**.

### F-07 · 34 page-scoped "premium/modern/redesign" stylesheets override the system, then the shell theme overrides them — **Medium**
Evidence: A2. `pages/stockitems/StockItemsModern.css:2-9` defines a purple hex palette and 15 `!important` rules on buttons (`:100-112`); `components/daybook/daybook-frame.css:2-40` defines a purple rgba palette for the shared Daybook; `styles/erp-unified-theme.css:223-262` then re-colours `.daybook-premium` and `.daybook-hero` back to blue per shell, including selectors on `[data-testid="page-header"]`. `pages/accounts/propertiesLedgerLightTheme.css` has 36 `data-testid` selectors and 79 hex values. Border radii of 9–24 px and 53 font sizes live outside the Tailwind scale.
Impact: each flagship page (Stock, Daybook, Vouchers, Ledger, Attendance, Production Targets, Bales, POS orders, Rent payments) has its own card radius, shadow, hero and button look; renaming a test id changes layout.
Fix: extract one `PageHero`/`SurfaceCard` variant into the component library with tokens, delete per-page palettes, forbid `data-testid` in CSS. Effort: **L**.

### F-08 · Number and date formatting: 234 local formatters next to the shared ones — **Medium**
Evidence: A3. Same name, different behaviour: `pages/git-containers/gitContainerTypes.ts:142` `fmt` = `en-US`, 0 decimals; `pages/AccountMultiSelect.tsx:64` `en-US`, 2 decimals; `pages/useBalanceRepairState.tsx:10` browser locale, 2 decimals; `components/InvoiceSummaryBarHelpers.ts:19` browser locale, 0–2 decimals; `pages/factory/wastedispatch/utils.ts:7` prepends `$` and drops decimals on whole numbers. Dates: `FactoryStockBaleList.tsx:30` `en-GB` "09 Dec 2026"; `FactoryContainerTracking.tsx:29` and `gitContainerTypes.ts:146` "09/12/26"; `customerLoadingFormat.ts:11` browser locale; Retail uses bare `toLocaleString()`. The user's date-format preference (`contexts/DateFormatContext.tsx`) is honoured in 74 files. Retail's `money()` (`pages/retail/retailInventoryTypes.ts:170`, 80 call sites) has no currency at all. 96 hand-built `$` strings remain in the ratchet baseline (68 in Factory) and 18 more escape it.
Impact: the same amount shows as 1,234.5 / 1,234.50 / 1234.50 / $1,235 depending on the page; the date preference setting works on roughly a third of screens; `$` is asserted in a multi-currency system.
Fix: `formatAmount` / `formatMoneyDisplay` / `formatQuantity` and `useDateFormat()` only; ban `toLocaleString`/`toFixed` in `.tsx` by lint with an allowlist for export builders. Effort: **L**.

### F-09 · Half of all queries render nothing useful on failure — **Medium**
Evidence: A4. 537 of 1,014 destructured `useQuery` calls take only `data`; there is no global error toast for queries and `retry` is off. Examples: `pages/pos/RetailReturnDialog.tsx:41` and `RetailExchangeDialog.tsx:61` (`{ data: accounts }` feeding the refund-account dropdown), `pages/pos/hooks/usePosQueries.ts:79-193` (nine lookups), `pages/retail/RetailSalesHistory.tsx` renders neither a loading state nor a skeleton while `historyQuery` is pending.
Impact: a failed lookup shows as an empty dropdown or "no records", which users read as "nothing exists".
Fix: a `useLookupQuery` wrapper that returns `{options, state}` and a `Select` that renders "Couldn't load — Retry"; add a `QueryCache.onError` toast for non-abort failures of queries flagged `meta.silent !== true`. Effort: **M**.

### F-10 · Destructive actions without confirmation, and double-submit gaps — **Medium**
Evidence: 6 of 10 sampled inline destructive mutations have no confirm: `pages/BarcodeManager.tsx:83-87` (bulk delete in a `forEach`, no confirm, no disabled), `:153`, `:183`; `pages/factory/factoryshippingcontainers/components/DocumentsModalDialog.tsx:123`; `pages/stockitems/ManageGradesDialog.tsx:113`; `pages/factory/CustomerLogosSettings.tsx:253`; `pages/properties/property-rental/components/GuaranteeSummary.tsx:40` (reset guarantee posting status); `pages/retail/RetailStockCountSessionCard.tsx:154` (cancel a stock-count session, also not disabled while pending). 31 buttons call `.mutate()` inline with no `disabled`.
Impact: one mis-click deletes master data or cancels a count; rapid clicks can fire duplicate writes. plan.md says "Every delete is confirmed".
Fix: `confirmAction({tone:"destructive"})` on all 38 candidates after review; `FormSubmitButton`/`useSingleFlightAction` on the 31. Effort: **S–M**.

### F-11 · 207 icon-only buttons have no accessible name — **Medium**
Evidence: `tags.mjs` → 207 of 576. Examples: `pages/factory/factorypos/FactoryPosCartTable.tsx:92` (Trash2), `pages/LiveSheetsSheetList.tsx:64`, `pages/containerverification/LoadedItemsCard.tsx:179-182` (Save and X at `h-3 w-3`). 156 dialog contents have no description; 782 inputs have no `id`/`aria-label`.
Impact: screen-reader and voice-control users hear "button"; no tooltip for sighted users either; 12 px icons are small targets on desktop too.
Fix: an `IconButton` component whose `label` prop is required (sets `aria-label` and tooltip); lint `size="icon"` without `aria-label`. Effort: **M**.

### F-12 · Retail is the least unified module — **Medium**
Evidence: `pages/retail` (115 files): 0 shadcn `Table` importers, 18 raw-table files, 19 raw `<select>` vs 11 `Select` (e.g. `RetailSackProfitFilters.tsx:106,137,166`, `RetailSackLocationFilters.tsx:12,25`), 0 `StatusBadge` (status is a raw `<span>` in `RetailSalesHistory.tsx`), 0 `LoadingState`, 13 "Loading" literals, 5 hand-built pagers, 2 of 115 files use the shared money formatters, `RetailNav` is a pill bar with a single link, page wrapper `max-w-[1400px] p-3 md:p-5` unlike ERP's `py-3 sm:p-6`. It does use `PageHeader`, `SearchField`, `PeriodFilter`, `PaginationBar`, `ErrorState` on its main list.
Impact: Retail screens look and behave like a different product from ERP lists.
Fix: apply F-03, F-05, F-08 fixes to Retail first; it is small (17.5k LOC). Effort: **M**.

### F-13 · Cross-module list pages differ in header composition, filter wording and KPI cards — **Medium**
Evidence: ERP `pages/Customers.tsx:76-150`: `PageHeader` with actions as children, pill stats, `ErpListFilters`, "Reset filters". Factory `pages/factory/FactoryTransporters.tsx:171-200`: `PageHeader` nested inside a hand-built flex row with a separate icon, actions outside the header, hand-built uppercase KPI `Card`s (`:203-235`), "Clear column filters", no search. Retail `RetailSalesHistory.tsx`: card list instead of a table, own wrapper. 158 hand-built KPI value blocks in 78 files vs `StatCard` in 5. Pending labels mix "Saving…" ×73 and "Saving..." ×41; create buttons mix "Add X" 59, "New X" 32, "Create X" 15.
Impact: the same task (find, filter, add) needs relearning per module.
Fix: a `ListPage` scaffold (header + stats + filters + table + pager + states) in `erp-core`, adopted by one list per module as reference, then rolled out. Effort: **L**.

### F-14 · Shared-primitive sprawl: three parallel kits, several with zero users — **Medium**
Evidence: `erp-core/*` (ErpPage 2, ErpField 4, ErpListFilters 5, ErpListPagination 1, ErpNativeSelect 1, ErpRecordAction 5), `components/ui/workspace-layout.tsx` (WorkspacePage 0, WorkspaceToolbar 0, ResponsiveTableFrame 0, FormActionBar 1), `components/ui/page-shell.tsx` (4), `ui/workflow-dialog.tsx` 0, `ui/pagination.tsx` 0, `ResponsiveReport` 0, three `EmptyState` exports. `PageHeader.tsx:44-54` inspects the DOM for buttons whose label starts with "Back" to hide duplicates.
Impact: a developer cannot tell which primitive is the standard, so new pages hand-roll (F-02).
Fix: one documented kit; delete zero-user exports; replace the back-button DOM sniffing by removing manual back buttons. Effort: **M**.

### F-15 · Consistency enforced by descendant selectors instead of components — **Low**
Evidence: `components/ui/workspace-route-boundary.tsx` applies `max-sm:[&_button]:min-h-11`, `**:[[role=dialog]]:max-w-[calc(100vw-1rem)]` to everything beneath it (the audit script asserts these strings exist); 251 CSS selectors key on `data-testid`.
Impact: works as a safety net, but hides non-conforming markup and makes spacing bugs hard to trace.
Fix: keep as a net; do not count it as unification. Effort: n/a.

### F-16 · Print / PDF / image output uses at least five engines and several font stacks — **Low**
Evidence: `window.print()` 18 calls in 15 files; `lib/printDocument` pop-ups in 9 files with 22 `document.write`; html-to-image capture in 16 files; `jspdf` in 4; server PDF helpers (`server/helpers/generateInvoicePdf*.ts`, `server/lib/accountStatementPdfGenerator*.ts`, `server/routes/payroll/**`); Tailwind `print:` in 38 files; 15 CSS files with `@media print`. Fonts in print strings: Arial/Helvetica ×20, Segoe UI ×7, monospace ×5, system-ui ×2 — the app itself uses Inter. `server/templates` holds one xlsx template only. Plan row 7/9 (single receipt source) is still open by the repo's own record.
Impact: a statement, a payslip and a label printed the same day do not share a letterhead, font or number format.
Fix: one print stylesheet + `PrintDocument` layout for pop-ups; server PDF for documents sent to customers. Effort: **L**.

### F-17 · Navigation is defined in ~7 places; a few routes look unreachable — **Low**
Evidence: A5. Shared sidebar primitives are good, but ERP, Factory, Properties, SP, POS, Retail and the Command Palette each hold their own lists. `/factory/reprint-labels`, `/factory/location-inventory-mockup`, `/tickets/new`, `/factory/tickets/new` have no inbound literal link (unverified beyond grep).
Fix: generate sidebar, phone nav, palette and parent-routes from one registry per shell; remove or link the orphans. Effort: **M**.

---

## (c) What is genuinely good

- **No native dialogs:** 0 `window.confirm/alert/prompt`; one toast system with action-named titles (0 bare "Error"/"Success" in 2,346 calls).
- **Dark mode is carefully paired:** only 14 of 768 light palette backgrounds and 19 of 152 `bg-white` lines lack a `dark:` partner.
- **Basic a11y hygiene is enforced by lint:** 8 `onClick` on static elements in 3,963 files; 0 images without `alt`; 486 of 496 dialogs have a title; 271 `role="alert"`, skip navigation, RTL hardening CSS.
- **Well-adopted primitives:** `PageHeader` 204 files, `SearchField` 125, shadcn `Select` 339 (only 70 raw selects left), `ErrorState` 131 with retry, export menus in ~150 files with one filename helper, `confirmAction` 50, `UnifiedAccountPicker` 77.
- **Shell architecture is shared:** four shells use one `WorkspaceRouteBoundary` (Suspense + ErrorBoundary + loading state), one set of sidebar primitives, URL-backed hub tabs.
- **Z-index is disciplined** (four main levels).
- **The program is honest in its own records** about retained exceptions and that remote CI never ran.

## (d) Scores

**UI quality: 60 / 100**
| Area (weight) | Score | Why |
|---|---|---|
| Accessibility basics (20) | 13 | lint-enforced semantics, alt, dialog titles; but 207 unnamed icon buttons, weak label/field association |
| States & feedback (20) | 11 | ErrorState/retry widely used; 53% of queries ignore loading/error, no global query error |
| Forms & data entry (20) | 8 | 86% of dialog forms are ad-hoc; little inline validation; native number/date inputs |
| Safety of actions (15) | 10 | no native confirms, good toasts; unconfirmed deletes and ~31 undisabled mutation buttons |
| Visual polish & theming (15) | 11 | dark mode solid; per-page skins, 23 radii, hue aliasing |
| Performance-related UX (10) | 7 | route-level lazy loading; no list virtualisation, few paginated lists |

**UI unification: 46 / 100**
| Area (weight) | Score | Why |
|---|---|---|
| Shell, nav, headers (20) | 15 | shared shells and PageHeader; ~7 nav sources, 32 padding recipes |
| Component reuse (25) | 10 | tables, KPI cards, forms, badges, pagers largely hand-built; dead parallel kits |
| Tokens & theming (20) | 8 | 10,006 palette utilities, 66×3 colour aliases, 34 page skins, 151 `!important` |
| Formatting & wording (15) | 6 | 234 local formatters; contradictory status colours; toasts and export wording good |
| Cross-module parity (10) | 4 | Retail and new cutover panels diverge; Factory headers composed differently |
| Guard rails (10) | 3 | ratchet covers 5 patterns, fails on HEAD, CI not gating |
