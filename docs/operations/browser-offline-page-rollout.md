# Browser offline saved pages: release and rollback

The saved-pages rollout uses two independent settings, both off by default:

- `OFFLINE_BROWSER_PAGE_READS_ENABLED=1` lets the access boundary mark eligible and already authorized reads for offline use.
- `VITE_OFFLINE_PAGE_READS_ENABLED=1` exposes Offline data, encrypted device preparation, saved responses, and the separate read-only workspace when reopening offline. Changing it requires a frontend rebuild.

Build and verify normal-route cold start with:

```sh
VITE_OFFLINE_PAGE_READS_ENABLED=1 npm run build
npm run test:offline:normal-route
```

The browser harness checks the bundle's build-time capability marker before it
seeds data. A normal server `503` never enables the saved workspace; entry still
requires an actual offline signal and a valid, unexpired actor/company ticket.

Leave the legacy full offline posting toggle and PC/LAN sync flags unchanged. The live, separately enabled POS cash feature retains its own date, company, role, till, and duplicate-posting controls.

Use Offline data while online, choose a passphrase, and prepare each company on each device. Offline pages can use only current encrypted snapshots of supported representations. An unvisited route, an unsaved date/filter, uncached assets, or an expired vault can still be unavailable. Reopening without an Internet connection uses a read-only saved workspace, not the normal posting screens. Permissions, settings, attachments, live integrations, and writes are not made available by enabling page reads.

For rollout qualification, verify at least one real screen and distinct date/filter presentations in each in-scope app mode against disposable fixtures; then repeat reload, offline unlock, locked vault, role/company change and reconnect. A nonempty saved result must match the authorized online result, and unavailable results must not look like successful empty collections. Do not use real company data in the pilot. Restore both page-read settings to zero and rebuild for rollback without touching the two existing POS cash settings.

## Offline browser regression coverage

The cache key excludes per-request tracing IDs, but keeps URL pagination, date, screen and representation headers. A repeat request while disconnected must return the same authorized data, including pagination metadata; a different unsaved page is not substituted. Prepared public app assets are retained in a separate service-worker cache so ordinary asset eviction does not prevent the saved workspace from opening. No business response is stored in Cache Storage.

On reload with the device offline, a paused live-auth query is not a reason to hide the read-only saved workspace. A confirmed sign-out still takes precedence. Company switching from the live shell is disabled during disconnection; use the encrypted saved-workspace chooser, which requires each company's own prepared ticket.

## Full-coverage release decision

The reviewed background catalog is a limited download list, not an app route
manifest. A completed refresh only means the reviewed requests in that run
were saved. A capped run must report the number of known downloads omitted.
Supplier Partner and other unlisted modes have no background catalog.

Do not enable these flags as a full ERP offline release on this evidence. The
cold-start workspace shows saved responses, not the normal application pages.
An ordinary route may need additional lazy assets, header/date/filter variants,
or protected data not present in the snapshot. Arbitrary uncached data cannot
be read during a network outage. Each company must be encrypted and prepared
while signed in online; one company's ticket must not open another company's
data or change the live session.

To qualify the full read experience, enumerate actual route dependencies per
mode and role; classify each as prepared, online-only, or incomplete; and run
the normal pages against nonempty, multi-page fixtures for every claimed route.
Cover fresh launch and reload, same-device offline company switching,
pagination, expiry, storage eviction, sign-out and reconnection. Record the
coverage denominator and exclusions before changing HMD. Transaction capture
and reconciliation are a separate release gate; a saved draft or cache hit
does not prove a successful posting.

The saved-workspace write guard stays active while the workspace is open,
including when it is locked, switching between companies, or its ticket
expires. It blocks both ordinary API writes and the direct voucher/POS
capture paths before a new outbox item can be created. This is not a normal
ERP route runner and does not make additional screens available offline.

### First normal-URL read-only route: ERP Stock Query

While connected, prepare the company and unlock its vault. Open Stock → Query
and visit the directory pages you want saved. On a cold offline browser launch,
open `/stock?tab=query` (or `/stock-query`), then select the saved company and
unlock its vault. The route renders the same responsive results component used
by online Stock Query, without mounting the authenticated ERP workspace, making
business requests, or offering edits and drilldowns.

This first route uses only explicitly saved directory responses for the exact
search and page size, with no column filters. An unavailable page is labeled
unsaved rather than replaced with another result. Other normal routes, new
filter combinations, and loading data for all companies are not part of this
increment. No offline write support or activation is added.

### Offline route navigation: Stock Query and Daybook

While the saved company is unlocked, use the offline navigation to switch
between Stock Query and Daybook at their normal URLs. Daybook reopens only
captured, unfiltered paginated ranges for that company. Its saved voucher and
offload rows keep the original order, type, reference, date and narration.
Amounts, totals, original document details and edits remain online in this
increment. A missing or expired range is not substituted by a different date.

### Route coverage inventory

The current denominator is 22 verified normal route patterns: 16 reopen an
exact saved response (with an intentionally minimized projection), four derive
quantity-only views from one complete inventory response, and two are limited
identity directories. Six named normal report/editor patterns below are
explicitly unavailable. Combined Inventory remains pending and is not counted
as verified. “Verified” therefore means the useful projection described here,
not full online-screen parity.

Verified normal routes are `/stock?tab=query` (saved unfiltered directory pages),
`/daybook` (saved unfiltered date ranges), and `/stock?tab=items` (saved
unfiltered 100-row directory pages). Stock Items deliberately projects only
code, name, unit, and active status; rates, aliases, group/grade/category
lookups, edits, drilldowns, exports, searches, and header filters remain
unavailable offline. An unsaved page is labeled unavailable and is never
replaced by another page or an empty success.

`/stock?tab=offload` (and the `/offload-item-search` compatibility URL) lists
captured Offload Item Search responses. Each exact search is a complete,
company-scoped response and keeps its own capture time; searches and snapshots
are never combined. The encrypted projection contains only item name,
container number, offload date, quantity, price and line total. Supplier names,
purchase-order numbers, import dates, container status and currency metadata
are removed before persistence. A new search, export, drilldown or edit remains
online-only.

`/containers` covers the latest explicitly saved active-container directory.
It projects only container number, status, import date, ETA, and item name.
Costs, suppliers, documents, tracking links, sold containers, Supplier Partner
variants, details, exports, and edits remain unavailable offline.

`/inventory?tab=by-location` covers the latest explicitly saved location
directory and a separately captured complete company inventory response. Stock
rows project location, item identity, group/category, quantity, and unit only.
Costs, values, calculated totals, negative-stock checks, movements, location
drilldowns, exports, sharing, schedules, and edits remain unavailable offline.
The stock capture time is shown separately and no combined valuation or total
is reported.

`/closing-stock-summary` derives a quantity-only group summary from that same
single complete inventory capture. It shows the capture time and never combines
another snapshot. `/closing-stock/:groupId` reopens a saved group only when the
capture contains that exact non-sensitive group identifier, then aggregates
item quantities across its saved locations. Rates, values, grand totals, date
replay, exports, and carry-forward remain online-only.

`/location-summary` derives quantity and distinct-item counts by location from
the same single capture. Mixed units are listed, not collapsed into a claimed
business total. Costs, values, drilldowns, exports, and edits remain online.

`/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month`
reopens one exact saved calendar month only when the captured URL's start and
end dates are that month's boundaries and the response identity matches every
route dimension. It keeps dates, movement types, inward/outward quantities and
running closing quantities. References, voucher/PO IDs, rates, values, selling
data, document links, exports, filters, and edits are removed before storage.
Months and pages are never stitched.

`/ledger-monthly/:accountId` reopens the newest saved response only when it is
one complete calendar year for the exact company-scoped ledger account. The
stored projection contains account identity, posted monthly debit/credit and
closing aggregates, opening balance, grand totals, and the exact date range.
Voucher lines and IDs, narrations, contacts, non-posting special previews,
exports, drilldowns, filters, and edits are omitted. Months are accepted only
as one 12-row authoritative response and are never assembled across captures.

`/ledger-vouchers/:accountId/:year/:month` reopens only a summary of the exact
calendar-month response for the exact company-scoped account. It retains
opening, debit, credit and closing totals. Every voucher row, identifier,
description, narration, party reference and document link is removed before
storage; it is not presented as voucher-line parity. No pages are combined.

`/sales-report` reopens the newest saved single-company aggregate only when the
captured request has an exact start date, end date, grouping, merge mode and
profit filter. Optional location and stock-group identifiers remain part of the
encrypted representation identity. Stored rows contain period aggregates only;
customer names, voucher and sale rows, item drilldowns, company lists and raw
exports are removed before persistence. Dates, filters and snapshots are never
combined.

Net Position remains unavailable: `useNetProfitDetailsState` delegates to
`loadNetProfitSnapshots`, which combines closing and opening responses for a
range, while `registerStatsNetProfitRoutes` exposes `/api/stats/net-profit`
with `requireAuth` and `requireNonPOS` but no explicit financial-page permission
guard. The response also contains raw account breakdowns. A dedicated atomic,
permission-gated summary endpoint is required before offline capture.

Storage minimization runs before encryption for both initial preparation,
background refresh, and page snapshots. Inventory costs/values/company fields,
party contacts/tax/payment/balance fields, location messaging configuration,
and container cost/tracking fields are removed before IndexedDB persistence;
the UI projection is a second validation boundary, not the first.

`/accounts` renders the saved ledger identity directory; `/parties` renders
saved supplier and customer identity directories. These projections include
only code, name and active state. Contacts, tax IDs, payment terms, opening or
computed balances, groups, statements, statistics, orders, and edits remain
unavailable. Each directory shows its own capture time and is not presented as
statement or balance parity.

`/pos-customers` reopens the newest complete customer balance directory only
when the response was authorized by the existing POS customer permission and
`mod_pos` checks for the active company. The encrypted projection contains
customer identity, closing balance and Dr/Cr side only. Phone numbers, email,
ledger linkage, opening-balance inputs, statement/voucher rows, printing,
creation and edits are removed or remain online-only. It is one authoritative
response; no customer pages, statements or snapshots are combined.
Because that live endpoint is company-wide rather than location-scoped, a
location-bound POS terminal is deliberately refused the offline-response
header even when it may view the list online. Only an already authorized
non-terminal actor may capture it. The encrypted row, grant and ticket remain
keyed to that exact actor and active company; mismatched user/company scopes
cannot save or open it.

`/pos-daybook` reopens one complete unpaginated server-authorized date window.
The live voucher reader applies the active company and, for POS terminals, the
assigned sale/transfer locations before the response is marked for capture.
The encrypted projection retains only posted sale/transfer type, date/time,
authorized display location and posted sale amount/currency. Receipt and
voucher identifiers, descriptions, customers, cashier identity, item rows,
costs, profits, detail calls, printing, messaging and edits are removed or
remain online-only. Date windows, locations and snapshots are never combined.
An explicit `?date=` normal URL is accepted only when that exact single-day
window was saved; a different saved day is not substituted. The disconnected
browser fixture also proves that a response bearing another actor/company
scope header is rejected before persistence.

`/opening-stock` and `/opening-stock/:groupId` reopen the complete authorized
all-location summary and one exact group item response from
`mod_analytics`-guarded endpoints. These routes show configured item-master
opening quantities and the current counted closing quantities at capture time;
they are not a user-selected historical as-of stock balance. Both are
quantity-only projections: group or item identity plus those two configured/current
quantities. Rates, values, grand totals, location-filter variants, exports,
debug inventory, item dialogs and edits are removed or remain online-only. Each
screen uses one response and never combines groups, filters or snapshots. A true
historical opening/as-of route requires an authoritative dated server response.

`/vouchers` reopens with an explicit unavailable state because it is an editor
and posting workspace; Step 1 adds no offline posting. Qualified saved voucher
rows remain available only through `/daybook`.

`/pos-price-list` (and `/price-list`) reopens complete exact-location captures
made by the existing company- and location-authorized GET. The saved projection
contains only item identity/group, effective selling price and requested
location quantity. Privileged purchase/offload costs, sold-price history, sold
quantities, imports, exports and editing are stripped before encrypted storage
or remain online-only. Captures retain separate saved times and are never
combined. The all-location master-price editor is not qualified.

`/stock-in-sales-report` reopens one complete server-authorized summary for
each exact saved period, grouping, authorized location set, stock-group set and
search filter. The endpoint enforces `page_sales_report`, rejects POS actors,
resolves requested locations against the active company session and returns the
whole aggregate response without pagination. Saved rows retain only period,
opening/in/out/closing quantities, closing value, sales and gross profit. Raw
reconciliation data, generated metadata, cost breakdowns, detail transactions,
comparisons and exports are stripped or stay online-only. Captures and periods
are never combined.

`/item-market-analysis` reopens only an exact single-company response whose
normalized `companyIds` query contains the verified active company and no other
company. Capture rejects omitted, multi-company or mismatched company scope and
rejects any response row/summary outside that company before encryption; unlock
repeats the query and row-scope checks against the ticket company. The minimized
projection retains item identity/group, imported/sold quantities, revenue,
profit, margin and status. Purchase/cost fields, item IDs, sale-price drilldowns,
reconciliation, exports and all multi-company views remain online-only.

The six explicit unavailable patterns were reviewed individually:

- `/vouchers` is an editor/posting workspace. It needs a dedicated immutable
  list projection; no create, edit, optionalize, finalize or posting action.
- `/analytics` combines independently timed datasets, including financial
  summaries. No existing response is the hub's atomic state; it needs one
  report-specific immutable projection rather than combined captures.
- `/supplier-profit-reconciliation` does produce its seven datasets in one
  repeatable-read transaction, but both its options and report GETs stop at
  `requireNonPOS`; neither enforces the normal page's sales-report permission.
  It needs that existing permission applied and negative role tests before its
  already-atomic result can be minimized for offline storage.
- `/sales-report/detail` reads `/api/sales-report`, which stops at
  `requireNonPOS` and lacks the page permission. It also exposes voucher/item
  transaction rows. It needs matching page authorization plus a bounded,
  minimized exact-filter projection.
- `/sales-report/comparison` reads the multi-company
  `/api/dashboard/sales-report-comparison`, which likewise lacks the page
  permission and scopes data to a membership-derived company set not encoded in
  the offline ticket. It needs matching authorization and a signed selected-
  company scope; independently captured periods cannot be combined.
- `/net-profit-report` requests `/api/reports/net-profit-statement`, but no
  handler for that main path is registered in the current route tree (only its
  drill-down paths are present, and those have no financial-page permission).
  It needs the separately reviewed authoritative summary route, server-session
  company resolution, explicit financial-page authorization and negative tests.
  Its separate pending worktree was not touched.

Stock-transfer history was reviewed as the next operational candidate. Its
date-scoped list response is complete, and POS rows are location-scoped, but
the normal UI declares `erp.stock_transfers` while
`GET /api/stock-transfers/list` only requires authentication for non-POS actors.
Qualifying it would preserve an existing endpoint/page authorization mismatch
offline. It therefore remains explicitly unavailable until that GET enforces
the same existing page permission (with negative role/location tests), after
which a minimized immutable projection can retain date, safe route names, item
count/names and applied status while stripping voucher IDs/numbers, notes and
values. Creation, editing, approval and voucher drilldown stay disabled.

An explicit unavailable route means the normal URL opens the saved workspace
and explains why no qualified dataset is shown. It is not offline data. True
offline coverage is counted only when a minimized authorized response renders
useful rows from encrypted storage after a disconnected restart.

Pagination snapshots do not carry a common dataset revision. The offline
screens therefore label pages as independently saved, show each page's own
capture time, and do not report a combined total. For example, an older page 2
saved before an online insert is not reconciled with a newer page 1 in either
Daybook or Stock Query.

No additional normal report response beyond the exact Sales Report, Stock &
Sales summary and ledger monthly aggregates currently qualifies for saved
rendering; future coverage requires a separate scoped adapter and
fixture/restart qualification.

Combined Inventory remains pending rather than verified. Its live
`useCombinedInventoryData` path combines `/api/inventory?page=1&pageSize=100`
with a container directory and one independently loaded detail response for
every OTW container. The inventory request may be truncated, and those captures
have no common dataset revision, so they cannot support a complete combined
quantity/value claim offline. A single authoritative, permission-scoped,
complete projection (or a common revision across every input) is required.
That revision must identify the same company and atomic source state on the
complete inventory set, container directory, and every included OTW container
detail. Every component must be authorized for the same actor and captured
within that revision before quantities or values can be combined.
The existing `/api/containers/otw-items?profile=stock-otw-v2` response is a
complete OTW projection but contains no in-hand inventory, so it cannot serve
as an authoritative Combined Inventory snapshot by itself. No existing route
returns the complete joined dataset with a shared revision.
Administrative, settings, integration, file,
attachment, export, download, and write routes remain unsupported by policy.

### Phase 1 completion update: Sales Comparison

`/sales-report/comparison` is now a verified read-only saved route. The normal
screen requests `offlineScope=exact-v1` only after at least two companies are
selected. The server rejects duplicate, missing, or unauthorized company codes
instead of silently dropping them, then reads the exact selected set in one
repeatable-read transaction under the existing `mod_analytics` and
`page_sales_report` guards. The immutable response binds the canonical company
IDs/codes, exact start/end dates, basis version, capture time, completeness and
minimized aggregate rows.

Before encryption, capture requires the response company set and dates to
match the exact request and rejects partial, stale-basis, unknown-filter, or
out-of-scope rows. The vault and cold-start ticket continue to bind every saved
response to the verified actor and active-company unlock; their expiry requires
reconnection to refresh permissions. The offline screen never joins captures,
never keys the multi-company result as an active-company total, and instructs
the user to reconnect before changing companies, dates, filters, or access.
Voucher/customer details and raw transactions are not persisted. Creation,
editing, posting and export remain unavailable offline.
