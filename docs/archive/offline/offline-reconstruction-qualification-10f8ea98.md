# Offline reconstruction qualification

This evidence belongs to the standalone reconstruction based on published
`feature/offline-mode-consolidated` commit
`e30c8343d6c62938e3aad9bd3a378d9471258ddb`. It does not inherit passes from a
lost worktree or add counts from another revision.

## Current result

- Candidate: `10f8ea98c80ac3966d9feee8e4737410dc43a389`
- Flagged production build: passed (8,909 modules plus server bundle, artifact,
  dependency and bundle-budget checks).
- Genuine Chromium outage: the server and browser were fully stopped, the
  browser relaunched with the same profile under CDP network outage, and normal
  URLs reopened saved encrypted data.
- Qualified on this revision: **30 of 31** tracked read routes.
- The five reconstructed limited views (Accounts, Parties, Vouchers, Analytics,
  and Net Profit) were additionally checked with distinct Alpha/Beta payloads,
  company switching, wrong-company sentinel exclusion, an unprepared-company
  refusal, wrong-password refusal, and zero offline writes.
- A failed replacement retained the prior coherent Inventory generation. An
  ordinary unrevisioned page response can no longer split an existing prepared
  multi-page revision.

## Route evidence on this exact revision

The following routes passed `verify-offline-normal-route-browser.mjs` after a
disconnected restart. They display only their stated saved scope; unsupported
filters, pages, actions, details, totals, or edits remain unavailable.

| # | Route | Current-revision evidence |
|---:|---|---|
| 1 | Stock Query | exact saved page/query |
| 2 | Stock Items | coherent later page |
| 3 | Offload Search | minimized exact search |
| 4 | Daybook | coherent exact date pages |
| 5 | Containers | minimized complete list |
| 6 | Inventory by Location | coherent quantity-only later page |
| 7 | Accounts | minimized balances; two-company cold test |
| 8 | Parties | minimized supplier/customer balances; two-company cold test |
| 9 | Vouchers | bounded genuine history, no posting; two-company cold test |
| 10 | Closing Stock Summary | derived from one complete Inventory generation |
| 11 | Closing Stock Detail | same generation as summary |
| 12 | Location Summary | quantity-only, no valuation |
| 13 | Combined Inventory | one atomic capture |
| 14 | Net Position | canonical saved basis only |
| 15 | Net Profit Report | exact dated canonical statement; two-company cold test |
| 16 | Analytics | bounded statement panels only; two-company cold test |
| 17 | Supplier Profit | exact saved filters |
| 18 | Location Stock Movements | exact item/location/month |
| 19 | Account Monthly Summary | exact account/year aggregates |
| 20 | Sales Summary | exact bounded filters |
| 21 | Sales Detail | coherent bounded pages; private columns absent |
| 22 | Account Period Summary | exact account/month aggregates |
| 23 | POS Customers | **blocked; not counted** |
| 24 | POS Daybook | exact assigned location/date |
| 25 | Price List | exact authorized location |
| 26 | Stock & Sales | exact bounded filters |
| 27 | Item Market | exact active-company filters |
| 28 | Transfer History | exact date range, read only |
| 29 | Opening Stock Summary | one atomic quantity-only capture |
| 30 | Opening Stock Detail | same revision as summary |
| 31 | Sales Comparison | exact authorized company set |

The other 25 passing routes above have one-company synthetic cold-browser
evidence on this revision. They are not described as two-company passes.

## POS Customers blocker

The current `/api/pos/customers` result is company-wide. The `customers` table
has no location ownership/assignment column, and the endpoint calls
`getCustomersWithBalances(companyId)` without a location dimension. The live
permission can allow a terminal to view that company-wide list, but
`offlinePageReadPolicy` deliberately refuses to persist it for a POS-terminal
actor. A last sale, the shop that opened a customer, or the currently selected
terminal is not an authoritative ownership record and must not be used to infer
scope.

Location-safe offline balances require an existing authoritative, durable
company/customer/location assignment (including exclusivity or effective
dates) **and** an authoritative balance contract whose opening and posted
receivable amounts are attributable to that same location. Those records do not
exist in the current customer/balance model, so POS Customers remains
online-only rather than caching company-wide balances for a cashier.

## Focused checks

- Frontend parser, sanitizer, financial seed, generation publication, and
  limited-view tests: 37 passed.
- Disposable PostgreSQL HTTP authorization tests for Accounts, Parties,
  Vouchers, Net Profit and POS denial: 9 passed.
- Atomic generation regression: a live single-page response is refused when it
  would split a revision; a complete newer revision replaces all pages.
- Full repository typecheck was not rerun at this checkpoint.

