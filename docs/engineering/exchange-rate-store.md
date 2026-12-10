# Exchange rates: one store, one convention (audit item 4.5)

## What existed

| Where | Holds | Convention | Precision | Selection rule |
|---|---|---|---|---|
| `exchange_rates` (ERP, Rentals) | a quoted pair per company and date | `USD → X`: X units per 1 USD (amount ÷ rate); `X → USD`: USD per 1 X (amount × rate) | numeric(20,6) | monetary resolver: latest date on or before the day, same-day opposite quotes must agree (`FX_RATE_CONFLICT`); XOF is CFA |
| `factory_fx_rates` (Factory) | a rate per company, currency and date, with `source` manual / auto / archived | USD per 1 unit (amount × rate) | numeric(20,8) | confirmed rate: latest manual on or before the day, else latest auto; archived never |
| Per-document columns | `vouchers.exchange_rate`, `voucher_entries.historical_exchange_rate` (+ `rate_convention`) | units per 1 USD (`TRANSACTION_PER_BASE`) | 10 dp | the rate the document was posted at |
| | Factory `fx_rate_to_usd` columns (containers, supplier payments, FX transfers, offload charges, daybook entries) | USD per 1 unit | 8–10 dp | the rate the document was posted at |
| In-memory | `invalidateCompanyFxRateCaches` evicts financial summaries after a rate save | — | — | — |

`currencyAmountsCore.ts` (`erpTransactionPerUsdToFactoryUsdPerUnit`) already bridged the two
document conventions; nothing bridged the two rate tables.

## The choice

**One store: the `fx_rate_quotes` view (migration 0070).** It presents every saved rate of both
tables as one row shape:

| column | meaning |
|---|---|
| `store` | `company` (exchange_rates) or `factory` (factory_fx_rates) |
| `rate_id`, `company_id`, `effective_date`, `created_at` | from the row |
| `currency` | normalised code (XOF → CFA) |
| `quoted_currency` | the code exactly as quoted (exact-pair readers) |
| `direction` | `UNITS_PER_USD` or `USD_PER_UNIT` |
| `stored_rate` | the stored value, unchanged (no rounding, no reciprocal) |
| `source` | `company`, or the factory source (manual / auto / archived) |

Only pairs with USD on one side are in the view (the resolver never used cross pairs). The view is
`security_invoker`, so the company row security of both tables applies.

No data moved. A rate is a fact; moving factory rates into `exchange_rates` would have cut 8 dp
values to 6 dp (a CFA rate of 0.00166667 USD would become 0.001667) and changed amounts.

**One convention: an `FxQuote` (server/services/fx/fxQuote.ts).** A rate is spoken of as
*currency units per 1 USD* (`unitsPerUsd`: CFA 605.5, EUR 0.921659), and every conversion is done
in the stored direction:

- `convertToUsd(amount, quote)` = amount ÷ stored (UNITS_PER_USD) or amount × stored (USD_PER_UNIT),
  rounded half up to 6 dp (callers pass another scale for display);
- `convertFromUsd` is the inverse, in the stored direction;
- `unitsPerUsd` / `usdPerUnit` give the display value at 10 dp; they are never used to convert.

This is why amounts cannot move: the arithmetic is the one each store already used, and no
derived reciprocal enters a conversion.

**Historic per-document rates stay on their documents** and are read with the same convention
through `documentQuote(currency, storedRate, direction)`: ERP voucher rates are `UNITS_PER_USD`,
Factory `fx_rate_to_usd` columns are `USD_PER_UNIT`.

## The API (server/services/fx/exchangeRateService.ts)

- `latestQuote(executor, query)` — latest saved quote (effective date, then id) matching
  `{ companyId, store, currency | quotedCurrency, direction?, onOrBefore?, sources?, positiveOnly? }`.
- `listQuotes`, `quoteForExactDate`, `latestQuotePerCurrency` — the same filters for a day's
  quotes, an exact date, or a rate table per currency (with an optional `createdAtFilter`).
- `confirmedFactoryQuote(executor, companyId, currency, day)` — the Factory confirmed-rate rule.
- The ERP monetary resolver (`datedMonetaryRateTx`) keeps its conflict rule and reads through
  `listQuotes`.

Selection rules that differ by module stay in their module, expressed with these primitives, so a
moved reader picks exactly the row it picked before.

## Readers moved onto the service

`monetaryFxRates.datedMonetaryRateTx`, `latestCfaPerUsd`, `rentalPaymentRate`,
`factoryFxRateOnDate` (stored / confirmed / recorded-for-date), the FX agent wallet `configRate`,
`statsNetProfitRoutesStep` (CFA revaluation rate), the Factory supplier balances rate table and the
Factory Net Position config rates.

Proof: `tests/fx-rate-store-amounts.database.test.ts` compares every moved reader, for six ERP and
five Factory currencies on seven dates and four amounts, with a snapshot recorded from the code
before the move; `tests/fx-rate-service.database.test.ts` compares conversions with the old
arithmetic and the moved per-currency rate tables with the queries they replaced.

## What is left (guarded)

`tests/direct-fx-rate-readers.test.ts` lists the remaining direct readers
(`tests/direct-fx-rate-readers.remaining.json`); the list may only fall.

- Rate settings screens and storage (`storage/accounting/exchange-rates.ts`,
  `factoryFxRatesRoutes.ts`): list and edit the rows of one table; they stay on the table they edit.
- Company export / workbook sheets: back up the physical tables as they are.
- `netPositionFxActivity.ts`, `netPositionHistoryCoverage.ts`, `monetaryFxHistoricalRatePreview.ts`:
  rate-history listings and coverage counts; they can move to `fx_rate_quotes` next (the preview
  lists cross-pair currencies too, which the view leaves out, so it needs a decision).
- Writers (`exchangeRateWrites.ts`, `saveCompanyExchangeRate.ts`) still write the two tables.
  Folding the tables physically needs the writers, the two settings screens and the
  company import/export moved first, and a widened `exchange_rates.rate` (8 dp) so no factory value
  is cut.
- Per-document readers still multiply or divide inline in many places (see
  `audit-unification.md` U-05); new code should use `documentQuote` + `convertToUsd`.
