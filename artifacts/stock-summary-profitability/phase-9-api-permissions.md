# Phase 9 — API and permissions

No accounting data was changed. No deployment, migration or merge.

## Routes

| Route | Answer |
|---|---|
| `GET /api/reports/stock-summary-profitability/options` | The companies and locations the user may read |
| `GET /api/reports/stock-summary-profitability` | The report |

Parameters: `startDate`, `endDate` (both needed), `companyIds`, `locationIds`, `group` (repeat for each group), `search`.

- Without `companyIds` the report is about the active company.
- A location narrows only its own company. Other chosen companies stay whole.
- A group or a search changes what is shown, never what the checks cover.

## Rights

Both routes need a signed-in user who is not a POS user, with `mod_analytics` and `page_sales_report`. Then, for **each company on its own**:

- the user's role there must allow `mod_analytics`, `page_sales_report`, `fld_cost_price`, `fld_total_value`, `fld_sell_price` and `fld_profit_margin`, unless it is an administrator role;
- none of the hidden fields `stock_rates`, `voucher_amounts`, `sales_profit_cost`, `analytics_financials` may be set for the user;
- a user tied to locations sees only those, and no factory or Hassan Trading figures, which exist only for the whole company.

A company or location outside these rights answers 403 with `STOCK_REPORT_COMPANY_DENIED` or `STOCK_REPORT_LOCATION_DENIED`. Nothing is left out silently.

## Consistency

All chosen companies are read in one repeatable-read, read-only transaction. Each company's rows are read under its own database company scope, which refuses a company outside the request's rights. Answers are `private, no-store`.

## Tests

`tests/stock-summary-profitability-routes.test.ts` runs the real app on PostgreSQL: dates and filters, ERP figures, filters, POS, denied, hidden-field and unassigned companies, a location of another company, and a factory period before its history began.
