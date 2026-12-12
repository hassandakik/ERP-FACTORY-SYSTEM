# Mobile audit, round 3 (2026-12-10): rendered check of every page, what is still wrong, and the plan

Follow-up to `docs/ui/mobile-audit-2026-12-round-2.md`, whose plan M1–M11 is fully merged.
Round 2 was a static code audit. **Round 3 rendered every page in a real browser at phone sizes**
and measured what a person actually sees. It reports what is still broken or awkward after M1–M11,
down to small alignment details, and ends with a plan (N1–N8).

## How this audit was done

- **Rendered audit.** A production build (`npm run build`) was served against a disposable local
  Postgres seeded with `scripts/prepare-browser-e2e-fixture.mjs`, `scripts/prepare-browser-smoke-fixture.mjs`
  (with `ERP_DUO_CREATE_FIXTURES=1`) and `scripts/seed-training-demo-data.mjs`, so lists hold real rows
  (17 vouchers and 7 items in the ERP company, 8 vouchers and 5 items in Factory, and so on).
- **Every route in every shell**: 384 routes (all `path=` routes in the router plus the harness route
  lists), signed in as the right role for each shell: ERP, Factory, Properties, Retail, Supplier Partner,
  and the POS role for the POS shell.
- **Viewports**: 360×780 (main pass, 515 screens including every tab, up to 12 tabs per page, and up to
  2 "New / Add / Create" dialogs per page), 320×640 (all 384 routes again), 393×852 spot checks, and
  an **Arabic (RTL)** pass over 39 key routes with an Arabic-language user.
- **What was measured on each screen**: page sideways scroll; elements outside the viewport; sideways
  tables and strips; inner scroll boxes (traps) and squeezed scrollers; tap targets under 32 and 44px;
  text under 11 and 12px; inputs under 16px (iOS zoom); number inputs without a number pad; truncated
  text; text spilling out of its box; overlapping controls; unnamed icon buttons; header height; fixed
  and sticky bars covering content; last row hidden under the bottom nav; desktop tables in phone
  view; card density; hidden or wrapping tab strips; ragged rows (one control alone on a line);
  lone half-width grid cells; mismatched control heights; keyboard hints on phone. Every flagged screen
  had a screenshot, and the top findings were checked by eye and traced to the source line.
- **False positives removed**: dialog content passing under sticky dialog footers, the stock-entry
  sticky confirm bar, the off-screen WhatsApp image template on Raw Stock, `sr-only` file inputs,
  and alias routes that redirect.
- **No CI or test suites were run** for this document (audit only).

### Headline numbers

| | Count |
| - | - |
| Screens rendered (360 EN) | 515 (384 routes) |
| Routes with at least one real finding | 153 |
| … worst finding critical / high / medium / low | 2 / 36 / 70 / 45 |
| Page-level sideways scroll | **0** (fixed by M1–M11) |
| Inputs that zoom on iOS (<16px) | **0** |
| Card lists trapped in inner scroll boxes | **0**, except one squeezed POS list (below) |
| Pages with a desktop table scrolling sideways | 10 routes (6 distinct tables) |
| Screens with overlapping controls | 24 routes |
| Screens with text spilling out of its box | 48 routes |
| Ragged rows (lone control on a line) | 76 screens |
| Unnamed icon buttons | 57 screens |
| Lone half-width grid cells | 31 screens |

Round 2's big structural problems are gone. What is left is (a) a handful of real breakages,
(b) one build bug that silently breaks colours, and (c) a long tail of alignment, density and
wording issues.

## Top 15 problems (fix these first)

| # | Problem | Where | Severity |
| - | ------- | ----- | -------- |
| 1 | **POS container list is 16px tall**: the list is unreachable on phones | POS role: `/pos`, `/pos-dashboard`, `/pos-containers`, `/pos-import` | Critical |
| 2 | **Build bug: `color-mix(… var(--x) N%, transparent)` is rewritten to the solid colour** → Daybook KPI icons invisible (solid squares), Production Targets bubbles solid, POS sale-grid hover/selected/focus tints lost | All Daybooks (ERP, Factory, Properties, POS), Production Targets, POS sale grid; desktop too | High |
| 3 | Chart of Accounts names squeezed to ~25px ("Fa c…", "A m..") | `/accounts`, `/factory/accounts`, `/properties/accounts` | High |
| 4 | Role Templates permission matrix is a 14-column desktop table (1152px in a 300px box), selects cut to "Inher" | Every Settings tab in ERP, Factory, Properties | High |
| 5 | Stock Query detail: last row hidden under the bottom nav | `/stock-query/:id` | High |
| 6 | POS "My Notes" floating button covers content on every POS page | POS shell | High |
| 7 | Factory POS: floating "+" covers the bottom bar's Save; two Save buttons | `/factory/pos` | High |
| 8 | Retail POS: header Save cut off at the right edge, scan/search below Complete Sale, cart table sideways | `/retail/pos` | High |
| 9 | Dispatch: "Charges" tab hidden under the "More" tab; status pills cut ("Finished (0") | `/factory/sales/loading/dispatch/:id` | High |
| 10 | Monthly Production Matrix: "View" and "Move…" overlap (10 places), drag hint on phone | `/factory/monthly-production-matrix` | High |
| 11 | Bales: select-all checkbox overlaps group checkboxes; text <11px | `/factory/bales-hub*`, `/factory/bales-history`, `/factory/bale-products` | High |
| 12 | Native date/month inputs clip their calendar icon when narrow ("12/10/2026 [") | 250 date inputs; seen on Factory POS, Factory Dashboard, Bales, Monthly Production, Payroll | Medium-High |
| 13 | Tracking / Containers OTW cards: 20–22 fields each (~680px per card), mostly "—"; ~500px of controls before the first record | ERP `/` and `/tracking`, POS, Properties tracking | Medium-High |
| 14 | Page headers with 5–7 actions stack into full-width buttons (header up to 45% of the screen); no overflow menu | Retail Inventory/Selling/Stock/Quick-add, Raw Production, Accounting pages | Medium |
| 15 | Arabic: hardcoded English labels, wrong bidi punctuation, active tab label overflowing its pill, company switcher truncating the wrong end | All shells in Arabic | Medium |

---

## Part 1: System-wide defects (one fix repairs many pages)

### X1. `color-mix()` build rewrite drops transparency (High, verified)

`build/viteCssColorMixPlugin.ts` → `build/cssColorMixRewrite.ts` resolves `color-mix()` at build time
(for html2canvas screen capture). Two bugs:

1. `withAlpha()` (`build/cssColorMixRewrite.ts:103`) handles literal, `hsl()` and `rgb()` colours, but for
   any other colour (a `var(--x)`) it falls through to `return trimmed`, i.e. **the full-opacity colour**.
   So `color-mix(in srgb, var(--card-accent) 18%, transparent)` becomes `var(--card-accent)`.
2. When both colours are non-literal (`var(--a) 70%, var(--b) 30%`, or `var()` mixed with a literal),
   it returns the colour with the larger percentage (`:75`), dropping the mix.

Verified effect: the Daybook KPI icon tile background equals the icon colour (both `rgb(34,197,94)`),
so every icon is invisible.

| File | Lines | What breaks |
| ---- | ----- | ----------- |
| `client/src/components/daybook/daybook-frame.css` | 153, 155 | KPI icon tile border + background solid → icon invisible (ERP, Factory, Properties, POS Daybook) |
| `client/src/pages/factory/productiontargets/productionTargetsPremium.css` | 145, 187, 217 | Solid accent border, heavy solid shadow, solid bubble |
| `client/src/pages/factory/productiontargets/productionTargetsTableAndLightTheme.css` | 219 | Border becomes full accent |
| `client/src/pages/vouchers/voucher-premium.css` | 98, 170, 171 | Accent border/gradient lose their blend |
| `client/src/styles/pos-container-premium.css` | 54, 58, 62 | Status borders lose their tint |
| `client/src/styles/pos-workspace-sale-grid.css` | 117, 147 (+ hover rule) | Focus border, selected-row tint and hover (`--pos-soft-blue`) lost |

36 `color-mix()` uses in `client/src`; every one with a `var()` colour is affected.

**Fix**: for non-literal colours emit modern relative-colour syntax that browsers already support
(`rgb(from var(--x) r g b / 0.18)`) **or** leave the `color-mix()` untouched and only rewrite it
inside the html2canvas capture path. Add unit tests for `var()` + transparent and `var()` + `var()`.

### X2. Page header actions have no overflow menu (Medium)

`client/src/components/PageHeader.tsx` gives every action `*:flex-auto`, so 5–7 actions wrap into
2–4 rows of full-width buttons. Worst: Retail Inventory/Selling/Stock/Quick-add (7 buttons, header
353px = 45% of a 780px screen); Raw Production; Accounts Overview (orphan "Cost Centers" button above
the title); Sales Report (link buttons above the title). At 320px, accounting headers
(`/accounting/fiscal-review`, `factory-production`, `erp-inventory`, `/cost-centers`,
`/sales-report/detail`) are wider than the screen and clipped.

**Fix**: on phone keep the primary action (and at most one secondary) visible, move the rest into a
"⋯" menu; never place actions above the title; let the title wrap (`min-w-0 break-words`).

### X3. Native date / month inputs clip their calendar icon (Medium-High)

There is no phone rule for `input[type=date|month|time]`. When a date input is placed in a narrow flex
cell it shows "12/10/2026 [" with the picker icon cut. 250 date/month inputs in `client/src`. Seen on
Factory POS, Factory Dashboard, Bales hub/history, Monthly Production Matrix, Payroll, filters on
several reports.

**Fix**: global phone rule `min-width: 9.5rem` (month: 8rem) plus `w-full` inside filter sheets;
the shared `Input` can add it for date types.

### X4. Floating buttons cover content and action bars (High)

- `client/src/components/UserNotesPanel.tsx`: the "My Notes" FAB (fixed, `z-50`, `opacity-30`,
  expands only on hover) is hidden for ERP/Factory/Properties by
  `styles/mobile/mobile-browser-compat-phone-fixes.css` but **kept on POS**, where it floats over
  list rows and buttons. Hover never happens on touch.
- `client/src/pages/factory/factorypos/FactoryPosMobileSheets.tsx:155`: "+" FAB at `bottom-20 right-4`
  sits on top of the bottom bar's Save button.

**Fix**: hide the notes FAB on POS phones and add "My notes" to the POS More sheet; move the Factory POS
"+" into the bottom bar (or lift it above the bar's height plus safe area). Add a harness check:
no fixed element may overlap a visible button.

### X5. Card mode still shows desktop-only table controls (Medium)

When tables render as cards, the "Columns" picker, per-column filter chips and sort headers still show
(Tracking, Retail Inventory, Sheets & Sacks, Transaction Journal). They do nothing useful and push
records down; the chips wrap raggedly. The Tracking container link is 18px tall and partly covered by a
column-filter button.

**Fix**: in `mobileLayout="cards"` hide "Columns", move column filters into `ErpMobileFilters`, offer a
"Sort by" select instead of sortable headers.

### X6. Very tall cards from wide tables (Medium)

Automatic cards show every column. Tracking / Containers OTW: 20–22 fields per card, ~680px each,
mostly "—". Also Location stock history/vouchers, Factory Others, Production Comparison.

**Fix**: per-table `mobilePrimary` / `mobileSecondary` field lists (title, 3–5 key fields, status pill),
hide empty values, put the rest behind "Details".

### X7. KPI tiles are inconsistent (Low-Medium)

Same page mixes icon-left and icon-top tiles (Tracking); 3-column KPI rows cramped at 360px
(POS Orders); lone last tile at half width (Payroll "Total Remaining", Properties Tracking, 31 screens);
tile text spilling out (Sheets & Sacks 184px text in a 144px tile); Item Market Analysis has 7
full-width KPI cards.

**Fix**: one phone KPI primitive (2 columns, icon-left, last odd tile spans 2, `min-w-0 break-words`,
compact variant for >4 tiles or a horizontal snap strip).

### X8. Tab strips (Medium)

- Two stacked tab bars with duplicate entries (Payroll & Benefits: both have "Workers").
- At 320px tabs are pushed off-screen: Factory Invoicing ("Invoices" hidden), single-tab strips on
  production-hub, supplier-hub, bale-relabeling, raw-stock/recalculate, bales-hub customer-loading.
- Dispatch "Charges" tab covered by the "More" button.
- Arabic: the active tab label overflows its pill (Tracking "حاويات في الطريق").

**Fix**: hide strips with one tab; make the shared tab list scroll with `scroll-snap` and scroll the
active tab into view; the "More" overflow must reserve its own width.

### X9. Ragged rows, misaligned toolbars, mismatched heights (Low-Medium)

76 screens have a control alone on its own line after a wrap (Export, a print icon, a toggle). Toolbars
mix a half-width search with Columns/Export/Print. Controls in one row have different heights (Stock,
Factory Invoicing, Financial Snapshot). Voucher form bottom bar: the "Optional" toggle label and
"0 lines · —" sit flush at x=0 with no padding (`client/src/pages/vouchers/VoucherActionBar.tsx:135`).

**Fix**: phone toolbar rule: search full width on its own row, then an equal-width grid of actions
(or overflow menu); one control height (44px) for buttons, inputs and selects in a row.

### X10. Truncated placeholders and labels (Low)

Search placeholders cut ("Voucher # or", "Search by na"); company switcher cut to "Phase …"
(Arabic cuts the wrong end: "…er ERP"); "Fixed Production Planner" spills out of its 150px box.
34 truncated texts still rely on a `title` tooltip that touch can't show.

**Fix**: short phone placeholders ("Search"), switcher shows the company short name and wraps, remove
fixed widths on labels.

### X11. Remaining desktop tables in phone view (High where listed)

| Table | Routes | Size |
| ----- | ------ | ---- |
| Role Templates permission matrix (`pages/settings/RolePermissionMatrixTable.tsx`) | all Settings tabs ×3 shells | 14 columns, 1152px in 300px |
| Item Market Analysis item table | `/item-market-analysis` | 11 columns |
| POS Daybook | `/pos-daybook` | 7 columns |
| Retail POS cart | `/retail/pos` | 617px in 287px |
| Accounting Statements | `/accounting/statements` (+factory, properties at 320) | 3 columns, slightly sideways |
| Factory Production Report sheets | `/factory/production-report?tab=sheets` (320) | sideways |

### X12. Inner scroll boxes and the one squeezed scroller

- **POS containers list** (critical, see P1 below).
- `/ai-command-center`: the textarea box and the Approvals/History panels scroll inside fixed boxes.
- `/factory/intelligence/settings`: user list inside a 286px box.
- `/chat`, `/factory/chat`, `/pos-chat`: message list only 159px tall at 320×640.

### X13. Dialogs (Low-Medium)

Mostly fine after M1. Remaining: 12 dialogs with two inputs side by side at 360px (Add Customer,
New Employee, Add Worker, Create Product, Add Item, Add Product…); nested scroll inside Add Account,
Add Item (stock transfer order) and Add Container Items; "Add User" has unnamed icon buttons.

### X14. Small text and tap targets (Low-Medium)

Text under 11px remains on Bales hub, Factory Production Report, Properties Rentals, POS containers and
transfer orders, Retail POS. Tap targets under 32px: Tracking container link (18px), Retail "Bulk
actions" summary (20px), Net Position details links, POS container rows. 57 screens have icon
buttons with no accessible name (screen readers announce "button").

### X15. Arabic / RTL (Medium)

- Hardcoded English: Daybook KPI labels (`pages/daybook/DaybookOverview.tsx`), Create Master Data,
  Add Voucher, Show 0 Balance, Arrange accounts, ETA DAS / MAX OFFLOAD / BL DOCS, Good morning,
  Payroll Actions, New Employee, Payment Voucher, Pay from.
- Bidi: punctuation lands on the wrong side (".below"); mixed strings render out of order
  ("row · Click any row to drill in 1 · يومي Sales by"). Wrap numbers/Latin runs in `<bdi>` and build
  sentences from whole translated templates, not concatenated fragments.
- Native selects in the role matrix show "ıherit".
- Company switcher truncates the start instead of the end.

---

## Part 2: Page-by-page details (what you see, and where it comes from)

### POS shell (role = POS)

- **P1 Containers list unreachable (critical).** `POSContainerTracking.tsx:66` wraps the page in
  `flex h-full min-h-0 flex-col overflow-hidden`; the phone list
  (`POSContainerTrackingPosContainerMobileList.tsx:34`, `section.min-h-0 flex-1 overflow-y-auto md:hidden`)
  gets **16px** of height for 1000px of content. A sweep of every route confirmed this is the only
  squeezed scroller in the system. Fix: on phones drop `h-full overflow-hidden` from the wrapper and let
  `#main-content` scroll; remove `flex-1 overflow-y-auto` from the list below `md`.
- "My Notes" FAB over content on every page (X4).
- Daybook: 7-column desktop table sideways; KPI icons invisible (X1).
- Sale grid: hover, selected row and focus border have no tint (X1).
- Price List cards: hole in the field grid (one empty cell); text spill at 320.
- Container detail: "QTYQTY" duplicated label.
- Orders: 3-column KPI row cramped.
- Containers / transfer orders: text under 11px; row tap targets under 32px.
- Customers: a 403 from `GET /api/pos/customers` shows a generic "Something went wrong" (not a layout
  bug; show a permission message).
- Chat: message list 159px at 320×640.

### Retail (`/retail/*`)

- **POS** (`pages/pos/RetailPOS.tsx`): header "Save" cut off at the right edge (header row too wide
  with "Return / Exchange"); item search/scan section renders **below** Complete Sale (should be first
  on phone); Cashbox select text centred with a stray chevron; cart table 617px in 287px; text <11px.
- **Inventory / Selling / Stock / Quick-add**: 7 header buttons stacked full width (header 353px);
  keyboard hints ("↑/↓ … Enter saves … Escape cancels") shown on phone; "Bulk actions" summary tap
  target 20px; ragged column-filter chips; disabled "No pages" pagination shown; Add Product dialog
  has side-by-side inputs and a lone half-width field.
- **Reports**: KPI text spills; lone half-width card.
- **Stock count**: ragged toolbar.
- Retail dashboard shows "3 imported" activity from another company (possible cross-company leak, not
  a layout bug; check the query's company filter).

### Factory

- **POS** (`/factory/pos`): "+" FAB covers Save (X4); Save in both header and bottom bar; date input
  clipped; at 320 controls overlap.
- **Dispatch Management** (`/factory/sales/loading/dispatch/:id`, `FactoryLoadingDispatchOverviewTabs.tsx:72`):
  "Charges" tab clipped under "More"; status pills "Finished (0" cut.
- **Monthly Production Matrix**: "View" and "Move…" overlap (10 overlaps); full-width "Move…" in
  every card; "drag rows to reorder" text on phone; month input clips its icon.
- **Bales hub / history / products** (`BalesHistoryTable.tsx:86`): select-all checkbox overlaps the
  group checkboxes; each card wastes a row on checkbox + "5 bales"; text <11px; date input clipped;
  Create Product dialog with side-by-side inputs.
- **Raw Production / Raw Materials / Raw Stock**: "Fixed Production Planner" spills (160/150px) into
  Add Batch; ragged header actions; 9 audit/CSV developer buttons piled raggedly (put them in a
  "Tools" menu). Raw stock recalculate at 320: header >42%, tabs off-screen, overlaps.
- **Payroll & Benefits / Payroll hub**: two stacked tab bars, both with "Workers"; lone "Total
  Remaining" tile; Add Worker / New Employee dialogs with side-by-side inputs; ragged rows on every
  section.
- **Sheets & Sacks**: KPI text spills (184/144px); ragged toolbar (half-width search,
  Columns/Export/Print); Add Item dialog side by side.
- **Production Report**: card-inside-card padding narrows content to ~270px; text <11px; sheets tab
  sideways at 320; shipping tab mismatched heights.
- **Bale Stock Entry**: three stacked titles; overlaps at 320.
- **Dashboard**: "Container OTW" list looks cut off in a short box; date input clipped.
- **Accounts Overview**: orphan "Cost Centers" button above the title. **Sales Report**: orphan link
  buttons above the title; ragged KPI chips; hardcoded "Hassan's Price/Profit" labels.
- **Transaction Journal**: 11 filter pills wrapping to 4 rows; "Voucher # or" placeholder.
- **Invoicing**: at 320 the "Invoices" tab is off-screen; mismatched heights and a lone card on
  the Invoices tab.
- **Bale Relabeling / Wipers re-entry**: sideways strip, text spill, tabs off-screen.
- **Intelligence**: production-hub and supplier-hub single-tab strips off-screen at 320; settings user
  list in a 286px box; KPIs text spill.
- **Others / Production Comparison**: tall dense cards.
- **Pending invoice verify**: nested scroll in "Add Container Items".
- **Containers new**, **Stock entry** (320): overlapping controls.

### ERP / accounting / reports

- **Chart of Accounts** (`pages/accounts/AccountTable.tsx:95`, `renderAccountTableRowGroup.tsx:69–132`):
  table is `max-sm:table-fixed` but `max-sm:w-28` is only on body cells; fixed layout sizes columns
  from the header row, so columns split 50/50. The name cell also holds a 14px spacer, a 28px icon
  and a pencil forced to 44px by the global phone button min-width → names get ~25px. Fix: put the
  widths on the header cells, make the pencil 32px inside the cell, drop the spacer below `sm`.
- **Account Groups** (320): names squeezed to 40–60px (12–24 per page), ERP/Factory/Properties.
- **Settings** (all tabs): Role Templates matrix (X11). Fix: on phone show one role at a time as a
  list of permission rows with a segmented Allow / Deny / Inherit control.
- **Stock Query detail** `/stock-query/:id`: last row 7px under the bottom nav (add bottom padding
  equal to nav height + safe area).
- **Tracking** (`/` and `/tracking`): X5, X6, X7; Arabic tab overflow.
- **Accounting Statements**: slightly sideways 3-column table; ragged report-switch buttons.
- **Item Market Analysis**: 7 full-width KPI cards + 11-column table.
- **Fiscal Review, Factory-production, ERP-inventory, Cost Centers, Sales report detail, Ledger
  monthly**: header text spills / clipped at 320; Fiscal Review card text clipped.
- **Voucher forms** (ERP, Properties): bottom bar padding (X9); transfer tab text spill.
- **Stock transfer order**: overlapping controls; nested scroll in Add Item.
- **AI Command Center**: inner scroll boxes on all three tabs.
- **Location stock history / vouchers**: tall cards, header >42% at 320.
- **Sales report comparison** (320): overlapping controls, text spill.
- **Net position details**: links under 32px.

### Properties

- Accounts Overview says "No accounts found" while the KPI says 3: hidden by the "Show 0 Balance"
  default. Show "3 accounts with zero balance hidden — Show".
- `/properties/create` highlights "Rentals" in the bottom nav.
- PO Import uses unstyled native select and file inputs.
- Tracking: lone third KPI.
- Rentals (all tabs): text <11px.
- Settings: role matrix (X11). Accounts / Account Groups: same squeeze as ERP.
- Dashboard shows another company's "3 imported" activity (same note as Retail).

### Supplier Partner

- `/sp/setup`: text spills out of its box. `/spreadsheet`: unnamed icon buttons. Otherwise clean.

---

## Part 3: The plan

Ordered so each PR is independent and the biggest visible wins land first.

### N1: Critical fixes (one small PR)

1. POS containers list: remove the phone height trap (P1).
2. `color-mix()` rewrite: correct `withAlpha()` for `var()` and the two-variable case, with tests (X1).
3. Chart of Accounts / Account Groups column widths on the header row; 32px inline pencil.
4. `/stock-query/:id` bottom padding.
5. Hide the POS notes FAB on phones, add "My notes" to the POS More sheet; move the Factory POS "+"
   into its bottom bar and remove the duplicate header Save.

### N2: Shared primitives (one PR, fixes most of the long tail)

1. `PageHeader` phone overflow menu; no actions above the title; title wraps (X2).
2. Global phone rule for date/month/time inputs (X3).
3. Card mode: hide "Columns", move column filters into `ErpMobileFilters`, add "Sort by" (X5).
4. `mobilePrimary` field lists for automatic cards and hiding empty values (X6).
5. Phone KPI tile primitive (X7).
6. Tab list: hide single tabs, snap-scroll, scroll active into view, reserve "More" width (X8).
7. Phone toolbar layout and one control height (X9); short placeholders, switcher wrap (X10).
8. Dialog forms: single column below `sm`; no nested scroll (X13).

### N3: Desktop tables → phone layouts

Role permission matrix (per-role list with segmented control), Item Market Analysis, POS Daybook,
Retail POS cart, Accounting Statements, Production Report sheets (X11).

### N4: POS and Retail pass

Retail POS order (search/scan first), header Save, cashbox select, keyboard hints hidden on touch,
Bulk actions tap target, pagination hidden when there is one page; POS price-list grid hole,
"QTYQTY", Orders KPIs, sale-grid tints (after N1), 403 message on Customers.

### N5: Factory pass

Dispatch tabs and pills, Monthly Production Matrix (overlaps, a "Move" menu instead of a full-width
button, remove drag hint), Bales checkboxes and card header, Raw Production label and tools menu,
Payroll tab bars, Sheets & Sacks, Production Report padding, Bale Stock Entry titles, Dashboard OTW
box, Accounts Overview / Sales Report orphan buttons, Transaction Journal filters in a sheet,
320px tab strips.

### N6: ERP, accounting and Properties pass

Accounting headers at 320, Tracking cards, AI Command Center and chat scroll boxes, Intelligence
settings list, voucher bottom bar padding, Properties empty-state wording, bottom-nav highlight on
`/properties/create`, PO Import inputs, small text on Rentals.

### N7: Arabic / RTL

Translate the listed hardcoded strings, `<bdi>` around numbers and Latin runs, whole-sentence
templates, tab pill sizing, switcher truncation end (X15).

### N8: Harness and contract hardening, then re-run this audit

Add to `tests/ui/mobile-layout-contract.test.ts` / the mobile harness:

- **Squeezed scroller**: any visible `overflow-y:auto` element under 50px tall with more content fails.
- **Bottom clearance**: after scrolling `#main-content` to the end, the last row must clear the
  bottom nav.
- **Fixed overlap**: no fixed/sticky element may cover a visible button.
- **color-mix guard**: build test that `color-mix(… var(--x) N%, transparent)` never comes out as a
  bare `var(--x)`.
- **table-fixed widths**: a `table-fixed` table must set widths on header cells.
- **Overlapping controls / text spill / tabs off-screen**: run the rendered checks used here on the
  harness route lists at 360 and 320, and an Arabic subset.
- Add the POS role routes and Retail routes to the rendered harness permanently.

Then re-run this audit (same viewports) and record the counts.

### Non-mobile issues found along the way

- POS Customers: 403 shown as a generic error.
- Retail and Properties dashboards show "3 imported" from another company: check the company filter
  on the recent-activity query.
- "Hassan's Price/Profit" hardcoded labels on the Sales Report.

---

## Implementation status

| Phase | Status | Notes |
| ----- | ------ | ----- |
| N1 | Done (this PR) | POS containers: the POS shell's full-height routes now scroll on phones, and the card list is no longer a flex-1 inner scroller. `color-mix()`: Daybook and Production Targets accents are channel variables (`rgb(var(--card-accent-c))`, `hsl(var(--pt-accent-c))`), so the build can add alpha; POS sale-grid tints are translucent layers; the rewriter now emits relative colour syntax instead of the solid colour for a bare `var()`, and a test keeps app CSS free of that shape. Chart of Accounts: the balance width is on the header cell, with tighter phone gaps and a 32px edit button. Account Groups: the name gets its own line on phones. Stock Query: the real cause was a 256px inner scroll box around the card lists (`h-64`), not the bottom nav; it now grows with the page on phones. Notes button hidden on POS phones ("My notes" is in the workspace menu); Factory POS "+" moved into the Save bar, and the duplicate header Save is hidden on phones. Re-measured at 360 and 320: no spills, covered rows or overlaps on these pages. |
| N2–N8 | Not started | |

## Appendix: every route with a finding (153 routes)

Generated from the rendered measurements after removing false positives. "[320px]" means only at
320×640; "[Arabic]" only in the RTL pass; "(tab …)" / "(dialog …)" says where on the page. The POS
containers squeeze (P1) and the colour bug (X1) were found by separate probes and are not repeated
here.

### A. ERP (51 routes with findings)

| Route | Worst | Findings |
| --- | --- | --- |
| `/stock-query/1` | critical | last row under bottom nav |
| `/stock-query/3` | critical | last row under bottom nav |
| `/accounting/statements` | high | desktop table (sideways); ragged wrap (lone control) |
| `/ai-command-center` | high | inner scroll box; inner scroll box (tab “Approvals”); inner scroll box (tab “History”) |
| `/chat` | high | inner scroll box [320px]; unlabelled icon buttons |
| `/item-market-analysis` | high | desktop table (sideways) |
| `/sales-report/comparison` | high | overlapping controls [320px]; text spills out of box [320px] |
| `/settings` | high | desktop table (sideways); unlabelled icon buttons (dialog “Add User”) |
| `/settings?tab=companies` | high | desktop table (sideways); unlabelled icon buttons (dialog “Add User”) |
| `/settings?tab=data-tools` | high | desktop table (sideways); unlabelled icon buttons (dialog “Add User”) |
| `/settings?tab=system-tools` | high | desktop table (sideways); unlabelled icon buttons (dialog “Add User”) |
| `/settings?tab=users` | high | desktop table (sideways); unlabelled icon buttons (dialog “Add User”) |
| `/stock-transfer-order` | high | overlapping controls; nested scroll in dialog (dialog “Add Item”); unlabelled icon buttons |
| `/` | medium | tap targets <32px; dense/tall cards |
| `/account-groups` | medium | text spills out of box; ragged wrap (lone control) |
| `/accounting/erp-inventory` | medium | text spills out of box; lone half-width card |
| `/accounting/factory-production` | medium | text spills out of box; lone half-width card |
| `/accounting/fiscal-review` | medium | text spills out of box |
| `/accounting/rollout` | medium | text spills out of box [320px] |
| `/accounts` | medium | text spills out of box |
| `/agents` | medium | nested scroll in dialog (dialog “Add Account”) |
| `/cost-centers` | medium | text spills out of box; ragged wrap (lone control) |
| `/ledger-monthly/1` | medium | text spills out of box; ragged wrap (lone control) |
| `/locations/1/stock-items/3/history` | medium | text spills out of box; dense/tall cards; header >42% of screen [320px]; ragged wrap (lone control) [320px] |
| `/locations/1/stock-items/3/vouchers/2026/12` | medium | dense/tall cards; header >42% of screen [320px]; ragged wrap (lone control); unlabelled icon buttons |
| `/net-position-details` | medium | tap targets <32px |
| `/net-profit-report` | medium | sideways strip [320px] |
| `/parties?tab=customers` | medium | side-by-side inputs in dialog (dialog “Add Customer”) |
| `/payroll` | medium | side-by-side inputs in dialog (dialog “New Employee”) |
| `/sales-report/detail` | medium | text spills out of box |
| `/stock-items/3/history` | medium | header >42% of screen [320px]; lone half-width card |
| `/tracking` | medium | tap targets <32px; dense/tall cards; text spills out of box [Arabic]; text spills out of box (tab “GIT Track”) [Arabic]; dense/tall cards (tab “GIT Track”) [Arabic]; text spills out of box (tab “بيان النقل”) [Arabic] |
| `/tracking?tab=git-tracking` | medium | text spills out of box; dense/tall cards |
| `/voucher-detail/1` | medium | text spills out of box [320px] |
| `/vouchers?tab=transfer` | medium | text spills out of box; unlabelled icon buttons |
| `/account-migration` | low | ragged wrap (lone control) |
| `/accounting/dashboard` | low | unlabelled icon buttons |
| `/accounting/history` | low | ragged wrap (lone control); lone half-width card |
| `/bale-ledger` | low | lone half-width card |
| `/chatbot-settings` | low | unlabelled icon buttons |
| `/containers` | low | unlabelled icon buttons; ragged wrap (lone control) [Arabic] |
| `/daybook` | low | ragged wrap (lone control) |
| `/help-training` | low | ragged wrap (lone control) |
| `/inventory` | low | ragged wrap (lone control) |
| `/inventory?tab=by-location` | low | ragged wrap (lone control) |
| `/inventory?tab=containers` | low | unlabelled icon buttons |
| `/sales-tools?tab=pricelist` | low | ragged wrap (lone control) |
| `/stock` | low | mismatched control heights |
| `/stock?tab=items` | low | mismatched control heights |
| `/transaction-journal` | low | ragged wrap (lone control) |
| `/vouchers` | low | unlabelled icon buttons |

### A. Factory (74 routes with findings)

| Route | Worst | Findings |
| --- | --- | --- |
| `/factory/accounting/statements` | high | desktop table (sideways); ragged wrap (lone control) |
| `/factory/bale-products` | high | overlapping controls; side-by-side inputs in dialog (dialog “Create Product”); ragged wrap (lone control); unlabelled icon buttons |
| `/factory/bale-relabeling/wipers-re-entry` | high | overlapping controls [320px]; tabs off-screen; text spills out of box; sideways strip (tab “Bale Relabeling”); text spills out of box (tab “Bale Relabeling”); tabs off-screen (tab “Wipers Re-Entry by Date”); text spills out of box (tab “Wipers Re-Entry by Date”) |
| `/factory/bales-history` | high | overlapping controls |
| `/factory/bales-hub` | high | overlapping controls; text <11px |
| `/factory/bales-hub?tab=history` | high | overlapping controls; text <11px |
| `/factory/bales-hub?tab=products` | high | overlapping controls; ragged wrap (lone control); unlabelled icon buttons |
| `/factory/chat` | high | inner scroll box [320px]; unlabelled icon buttons |
| `/factory/containers/new` | high | overlapping controls [320px] |
| `/factory/intelligence/production-hub` | high | overlapping controls [320px]; tabs off-screen [320px] |
| `/factory/intelligence/production-hub?section=container-tracking` | high | overlapping controls [320px]; tabs off-screen [320px] |
| `/factory/intelligence/production-hub?section=production-summary` | high | overlapping controls [320px]; tabs off-screen [320px] |
| `/factory/intelligence/settings` | high | inner scroll box; unlabelled icon buttons; ragged wrap (lone control) [320px] |
| `/factory/intelligence/supplier-hub?section=statement` | high | overlapping controls [320px]; tabs off-screen [320px] |
| `/factory/monthly-production-matrix` | high | overlapping controls |
| `/factory/pos` | high | overlapping controls [320px] |
| `/factory/production-report?tab=sheets` | high | overlapping controls [320px]; desktop table (sideways) [320px]; text spills out of box [320px] |
| `/factory/raw-stock/recalculate` | high | overlapping controls [320px]; text spills out of box; tabs off-screen [320px]; header >42% of screen [320px]; unlabelled icon buttons |
| `/factory/sales/loading/dispatch/1` | high | overlapping controls; tabs off-screen; tabs off-screen (tab “Charges”) |
| `/factory/settings` | high | desktop table (sideways); unlabelled icon buttons (dialog “Add User”) |
| `/factory/stock-entry` | high | overlapping controls [320px] |
| `/factory/account-groups` | medium | text spills out of box; ragged wrap (lone control) |
| `/factory/accounting/fiscal-review` | medium | text spills out of box |
| `/factory/accounting/production` | medium | text spills out of box; lone half-width card |
| `/factory/accounting/rollout` | medium | text spills out of box [320px] |
| `/factory/accounts` | medium | text spills out of box |
| `/factory/agents` | medium | nested scroll in dialog (dialog “Add Account”) |
| `/factory/bale-relabeling` | medium | sideways strip; text spills out of box; tabs off-screen (tab “Wipers Re-Entry by Date”); text spills out of box (tab “Wipers Re-Entry by Date”) |
| `/factory/bales-hub?tab=customer-loading` | medium | tabs off-screen [320px] |
| `/factory/cost-centers` | medium | text spills out of box; ragged wrap (lone control) |
| `/factory/intelligence/kpis` | medium | text spills out of box |
| `/factory/invoicing` | medium | tabs off-screen [320px]; mismatched control heights (tab “Invoices”); lone half-width card (tab “Invoices”); ragged wrap (lone control) (tab “الفواتير”) [Arabic]; lone half-width card (tab “الفواتير”) [Arabic] |
| `/factory/invoicing?tab=invoices` | medium | tabs off-screen [320px]; mismatched control heights; lone half-width card; mismatched control heights (tab “Invoices”); lone half-width card (tab “Invoices”) |
| `/factory/invoicing?tab=loadings` | medium | tabs off-screen [320px]; mismatched control heights (tab “Invoices”); lone half-width card (tab “Invoices”) |
| `/factory/invoicing?tab=pending` | medium | tabs off-screen [320px]; mismatched control heights (tab “Invoices”); lone half-width card (tab “Invoices”) |
| `/factory/invoicing?tab=proformas` | medium | tabs off-screen [320px]; mismatched control heights (tab “Invoices”); lone half-width card (tab “Invoices”) |
| `/factory/ledger-monthly/23` | medium | text spills out of box; ragged wrap (lone control) |
| `/factory/location-inventory` | medium | text spills out of box [320px] |
| `/factory/location-inventory-mockup` | medium | text spills out of box [320px] |
| `/factory/others` | medium | text spills out of box; dense/tall cards |
| `/factory/others?tab=comparison` | medium | text spills out of box; dense/tall cards |
| `/factory/others?tab=product-comparison` | medium | text spills out of box; ragged wrap (lone control) |
| `/factory/parties?section=customers` | medium | side-by-side inputs in dialog (dialog “Add Customer”); unlabelled icon buttons (tab “Suppliers”) |
| `/factory/payroll` | medium | side-by-side inputs in dialog (dialog “New Employee”) |
| `/factory/production-comparison` | medium | dense/tall cards |
| `/factory/production-report` | medium | text <11px; ragged wrap (lone control) |
| `/factory/production-report?tab=container-tracking` | medium | text <11px; ragged wrap (lone control) |
| `/factory/production-report?tab=production` | medium | text <11px; ragged wrap (lone control) |
| `/factory/production-report?tab=shipping` | medium | text spills out of box [320px]; mismatched control heights; ragged wrap (lone control) [320px] |
| `/factory/raw-materials` | medium | text spills out of box |
| `/factory/raw-stock` | medium | text spills out of box |
| `/factory/sales/pending-invoices/1/verify` | medium | nested scroll in dialog (dialog “Add Container Items”) |
| `/factory/sheets-sacks` | medium | text spills out of box; text spills out of box (tab “Movement Log”); side-by-side inputs in dialog (dialog “Add Item”); ragged wrap (lone control) (tab “Movement Log”) |
| `/factory/accounting/dashboard` | low | unlabelled icon buttons |
| `/factory/accounting/history` | low | ragged wrap (lone control); lone half-width card |
| `/factory/chatbot-settings` | low | unlabelled icon buttons |
| `/factory/employees/1` | low | unlabelled icon buttons |
| `/factory/financial-snapshot` | low | mismatched control heights; unlabelled icon buttons |
| `/factory/help-training` | low | ragged wrap (lone control) [320px] |
| `/factory/label-banners` | low | unlabelled icon buttons |
| `/factory/parties` | low | unlabelled icon buttons |
| `/factory/parties?section=suppliers` | low | unlabelled icon buttons |
| `/factory/payroll-hub` | low | ragged wrap (lone control); lone half-width card; ragged wrap (lone control) (tab “Employees”); ragged wrap (lone control) (tab “Insurance”); unlabelled icon buttons (tab “Insurance”); ragged wrap (lone control) (tab “التأمين”) [Arabic]; unlabelled icon buttons (tab “التأمين”) [Arabic] |
| `/factory/payroll-hub?section=employees` | low | ragged wrap (lone control); ragged wrap (lone control) (tab “Workers”); lone half-width card (tab “Workers”); ragged wrap (lone control) (tab “Employees”); ragged wrap (lone control) (tab “Insurance”); unlabelled icon buttons (tab “Insurance”) |
| `/factory/payroll-hub?section=insurance` | low | ragged wrap (lone control); unlabelled icon buttons; ragged wrap (lone control) (tab “Workers”); lone half-width card (tab “Workers”); ragged wrap (lone control) (tab “Employees”); ragged wrap (lone control) (tab “Insurance”); unlabelled icon buttons (tab “Insurance”) |
| `/factory/payroll-hub?section=workers` | low | ragged wrap (lone control); lone half-width card; ragged wrap (lone control) (tab “Employees”); ragged wrap (lone control) (tab “Insurance”); unlabelled icon buttons (tab “Insurance”) |
| `/factory/sales/loading/dispatch/1/1/report` | low | ragged wrap (lone control) |
| `/factory/sales/loading/dispatch/1/report` | low | ragged wrap (lone control) |
| `/factory/sales/proformas/1/add-line` | low | ragged wrap (lone control); lone half-width card |
| `/factory/stock-allocation-v5` | low | ragged wrap (lone control) |
| `/factory/stock-query` | low | ragged wrap (lone control); lone half-width card |
| `/factory/vouchers` | low | unlabelled icon buttons |
| `/factory/waste-dispatch` | low | lone half-width card |
| `/factory/workers/1` | low | unlabelled icon buttons; unlabelled icon buttons (tab “Statement”) |

### A. Properties (17 routes with findings)

| Route | Worst | Findings |
| --- | --- | --- |
| `/properties/accounting/statements` | high | desktop table (sideways) [320px]; ragged wrap (lone control) |
| `/properties/settings` | high | desktop table (sideways); unlabelled icon buttons (dialog “Add User”) |
| `/properties/account-groups` | medium | text spills out of box; ragged wrap (lone control) |
| `/properties/accounting/fiscal-review` | medium | text spills out of box |
| `/properties/accounting/rollout` | medium | text spills out of box [320px] |
| `/properties/accounts` | medium | text spills out of box |
| `/properties/import-cycle-diagnostics` | medium | text spills out of box [320px] |
| `/properties/net-position-details` | medium | tap targets <32px |
| `/properties/rentals` | medium | text <11px |
| `/properties/rentals?tab=shops` | medium | text <11px |
| `/properties/rentals?tab=warehouses` | medium | text <11px |
| `/properties/accounting/dashboard` | low | unlabelled icon buttons |
| `/properties/accounting/history` | low | ragged wrap (lone control); lone half-width card |
| `/properties/chatbot-settings` | low | unlabelled icon buttons |
| `/properties/daybook` | low | ragged wrap (lone control) |
| `/properties/tracking` | low | lone half-width card |
| `/properties/vouchers` | low | unlabelled icon buttons |

### A. Retail (4 routes with findings)

| Route | Worst | Findings |
| --- | --- | --- |
| `/retail/inventory` | medium | tap targets <32px; header >42% of screen; side-by-side inputs in dialog (dialog “Add Product”); ragged wrap (lone control); unlabelled icon buttons; lone half-width card (dialog “Add Product”) |
| `/retail/pos` | medium | sideways strip; text <11px |
| `/retail/reports` | medium | text spills out of box; lone half-width card |
| `/retail/stock-count` | low | ragged wrap (lone control) |

### A. Supplier Partner (2 routes with findings)

| Route | Worst | Findings |
| --- | --- | --- |
| `/sp/setup` | medium | text spills out of box |
| `/spreadsheet` | low | unlabelled icon buttons |

### A. POS shell (5 routes with findings)

| Route | Worst | Findings |
| --- | --- | --- |
| `/pos-chat` | high | inner scroll box [320px]; unlabelled icon buttons |
| `/pos-daybook` | high | desktop table (sideways) |
| `/pos-containers` | medium | tap targets <32px; text <11px |
| `/pos-price-list` | medium | text spills out of box [320px]; ragged wrap (lone control) |
| `/pos-transfer-orders` | medium | text <11px |
