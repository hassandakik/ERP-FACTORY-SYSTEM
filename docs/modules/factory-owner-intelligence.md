# Factory owner intelligence

Ten optional, read-only analysis features inside Factory Mode. Every feature has its own switch at
**Factory → Settings → Factory Intelligence** (`/factory/intelligence-settings`), all OFF by default and stored
per factory company. A switch takes effect at once, without a deployment or environment variable.

## Accounting isolation

- Reports only run `SELECT` statements. No feature posts, reverses, recalculates or deletes a business record.
- The only writes go to seven tables of migration `0103_factory_intelligence.sql`: settings, setting changes,
  user preferences, scenarios, analytical targets, stock reviews and optional count observations. The migration
  adds these tables only. There are no triggers and no background jobs.
- `tests/factory-intelligence-suite-db.test.ts` fingerprints every other table before and after all reports,
  drill-downs, scenarios, targets, counts and setting changes, and requires them to be identical.
- Production Profit on the Factory Overview is unchanged. Live Factory Profit shows its own figure and a
  line-by-line comparison with it.

## Features

| Feature | Page | API segment |
| --- | --- | --- |
| Owner Control Dashboard | `/factory/owner-control-dashboard` | `owner-dashboard` |
| Live Factory Profit | `/factory/intelligence/live-profit` | `live-profit` |
| Break-even Calculator | `/factory/intelligence/break-even` | `break-even` |
| Expected vs Actual Production | `/factory/intelligence/expected-actual` | `expected-actual` |
| Price Simulator | `/factory/intelligence/price-simulator` | `price-simulator` |
| Labor Cost per KG | `/factory/intelligence/labor-cost` | `labor-cost` |
| Stock Aging | `/factory/intelligence/stock-aging` | `stock-aging` |
| Dead Stock Detection | `/factory/intelligence/dead-stock` | `dead-stock` |
| Smart Production Planning | `/factory/intelligence/production-planning` | `production-planning` |
| Factory Reconciliation Dashboard | `/factory/intelligence/balance-control` | `balance-control` |

The API base is `/api/factory/intelligence-suite`: `/settings`, `/settings/history`, `/settings/options`,
`/:feature/report`, `/:feature/details`, `/:feature/preferences`, `/:feature/scenarios`,
`/expected-actual/targets`, `/dead-stock/reviews` and `/balance-control/observations`.

A switched-off feature has no menu entry and its page redirects. Its API answers `403 FEATURE_DISABLED` before
any calculation. Saved settings, layouts and scenarios stay for the next time it is switched on.

## Access

- The Owner Control Dashboard opens for Owners and Developers. An Owner can also allow Admins.
- The other nine are page permissions that nobody holds by default. Employees with full Factory access do not
  receive them either; an administrator grants each page.
- Reports that need costs or selling prices refuse accounts whose cost or price fields are hidden. Labor,
  aging, dead stock, targets and reconciliation leave out the hidden amounts instead.
- Targets, counts and stock reviews are shared data, so only Owners, Admins and Developers save them.
- Planning reads destination companies only where the reader has access. Without a saved choice it covers all of those.

## How the figures are made

- **Recorded, estimated, simulated:** each KPI says which it is and explains its calculation when opened.
  A missing price or cost is never counted as zero; the page says how many bales are affected.
- **Dates** follow the factory timezone. Stock of a past day is rebuilt from dated sales and removals; locations
  and prices are today's, and the page says so.
- **Labor** is accrued from attendance, pay rates, overtime and bonuses, or read from payroll (a setting).
  Payments, advances and loans are not labor cost. Each bale is credited once, to the worker who finished it.
- **Expenses** come from ledger accounts chosen in the settings, or from labeled assumptions. While none is
  chosen, the profit and break-even pages say so and offer the accounts posted in the last 90 days, sorted into
  suggested, to decide and left out (payroll, raw material, corrections). Nothing counts until a person saves it.
  An account can count as posted, spread over its month, or as its average of the last 90 days per working day.
- **Today** is a day in progress: salaries, expenses and targets count up to the current minute, and the
  comparison is the last working day up to the same minute. Break-even charges the whole day. Piecework is not
  spread, because it is earned per bale.
- **Factory target** is an analytical target, else the daily KG of the settings, else a typical day: the middle of
  the recent days of the same weekday. The hourly pressing targets cover only bales confirmed at a press, so they
  are compared with pressed KG and never with the whole output.
- **Comparisons** are like for like: a day with the last working day, up to a week with the same weekdays, a month
  or year to date with the same days of the one before.
- **Breakdowns** with nothing recorded for them are named under the tables instead of being shown.
- **Aging** uses the earliest production evidence. Transfers and new scans do not reset it.
- **Reconciliation** is green only when an independent record agrees within the tolerance: a stored stock
  balance for today, or a physical count. Balance on Table is itself calculated, so without a weighed count it is
  shown as an internal consistency check. The actual difference is always shown.

## Known limits

- The system stores no reason or product grade on some bales; those rows appear as not recorded.
- Purchased packaging, electricity and diesel appear only after an account or assumption is chosen.
- Granting one of these pages to an employee with full Factory access gives them an explicit page list.
- Report explanations written by the server are in English. Labels, titles and statuses are translated.

## Delivery checklist

| Part | Delivered |
| --- | --- |
| Settings | Ten switches, enable all, disable all, reset, per-feature configuration, change history |
| 1 Owner dashboard | KPIs of core and enabled features, hourly and comparison charts, breakdowns, alerts, saved layout |
| 2 Live profit | Full cost build-up, price basis, comparison with Production Profit, nine breakdowns, trends |
| 3 Break-even | Point, remaining, time to reach, forecast, schedule, history, cost curve, saved scenarios |
| 4 Expected vs actual | Existing and analytical targets, time-adjusted expectation, usual yield by category |
| 5 Price simulator | Scoped changes, cost and currency changes, target margin, saved and compared scenarios |
| 6 Labor cost | Accrued and payroll basis, by employee, department, machine, day, week and month |
| 7 Stock aging | Configurable age groups, breakdowns, bale list with history link |
| 8 Dead stock | Configurable rules, reasons, suggested action, owner confirmation |
| 9 Planning | Demand, transit, requirements, allocation, schedule, raw mix, items to check, saved plans |
| 10 Reconciliation | Three flows, valuation lines, ledger comparison, record checks, counts, tolerances |
| Shared | Date navigation, drill-down, column filters, Excel, PDF, print, refresh, full screen, phone, dark mode |

## Rollback

Switch the features off. To remove the code, revert the pull request; the seven tables can stay, as nothing
else reads them.
