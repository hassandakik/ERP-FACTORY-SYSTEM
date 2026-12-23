/**
 * The one exchange-rate read service (audit item 4.5,
 * docs/engineering/exchange-rate-store.md).
 *
 * Normalized quotes are read from the fx_rate_quotes view (migration 0070), which
 * presents exchange_rates (ERP, Rentals) and factory_fx_rates (Factory) as one
 * store with an explicit direction, and comes back as an FxQuote (./fxQuote.ts)
 * whose conversions are exact in the stored direction.
 *
 * The primitives here select rows; they do not decide policy. The selection
 * rules that differ by module (the ERP monetary resolver's conflict check, the
 * Factory "manual before auto" rule, the rental exact-pair-then-inverse rule)
 * stay in their modules and are expressed with these primitives, so moving a
 * reader here changes no rate it picks.
 *
 * No fetching, no writing, no default of 1 for a missing rate.
 */
import { exchangeRates } from "@shared/schema";
import { and, desc, eq, lte, type SQL, sql } from "drizzle-orm";

import type { DatabaseOrTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { type FxDirection, type FxQuote, identityQuote, normalizeFxCurrency } from "./fxQuote";

export type FxStore = "company" | "factory";

export interface FxQuoteQuery {
  companyId: number;
  store: FxStore;
  /** Normalised currency (XOF matches CFA). */
  currency?: string;
  /** The code exactly as quoted on the row (XOF does not match CFA). */
  quotedCurrency?: string;
  direction?: FxDirection;
  /** Only rates dated on or before this day; omitted = any date (legacy "latest ever" readers). */
  onOrBefore?: string;
  /** Only rates dated exactly this day. */
  exactDate?: string;
  /** Only these sources (factory: manual, auto, archived); omitted = all. */
  sources?: string[];
  /** Skip rows whose stored rate is zero or negative. */
  positiveOnly?: boolean;
  /** An extra predicate over the view's created_at (recorded-through cut-offs). */
  createdAtFilter?: (createdAt: SQL) => SQL;
}

interface QuoteRow extends Record<string, unknown> {
  store: string;
  rate_id: number;
  currency: string;
  quoted_currency: string;
  direction: string;
  stored_rate: string;
  effective_date: string;
  source: string;
  created_at: string | null;
}

function toQuote(row: QuoteRow): FxQuote {
  return {
    store: row.store === "factory" ? "factory" : "company",
    currency: row.currency,
    quotedCurrency: row.quoted_currency,
    direction: row.direction === "USD_PER_UNIT" ? "USD_PER_UNIT" : "UNITS_PER_USD",
    storedRate: String(row.stored_rate),
    effectiveDate: String(row.effective_date),
    source: row.source,
    rateId: Number(row.rate_id),
    createdAt: row.created_at === null ? null : String(row.created_at),
  };
}

function where(query: FxQuoteQuery): SQL {
  const parts: SQL[] = [sql`q.company_id = ${query.companyId}`, sql`q.store = ${query.store}`];
  if (query.currency !== undefined) parts.push(sql`q.currency = ${normalizeFxCurrency(query.currency)}`);
  if (query.quotedCurrency !== undefined)
    parts.push(sql`q.quoted_currency = ${String(query.quotedCurrency).trim().toUpperCase()}`);
  if (query.direction) parts.push(sql`q.direction = ${query.direction}`);
  if (query.onOrBefore) parts.push(sql`q.effective_date <= ${query.onOrBefore}::date`);
  if (query.exactDate) parts.push(sql`q.effective_date = ${query.exactDate}::date`);
  if (query.sources)
    parts.push(
      sql`q.source IN (${sql.join(
        query.sources.map((s) => sql`${s}`),
        sql`, `
      )})`
    );
  if (query.positiveOnly) parts.push(sql`q.stored_rate > 0`);
  if (query.createdAtFilter) parts.push(query.createdAtFilter(sql`q.created_at`));
  return sql.join(parts, sql` AND `);
}

const COLUMNS = sql`q.store, q.rate_id, q.currency, q.quoted_currency, q.direction, q.stored_rate::text AS stored_rate,
  q.effective_date::text AS effective_date, q.source, q.created_at::text AS created_at`;

/** Saved quotes matching the query, latest first (effective date, then the latest saved row). */
export async function listQuotes(executor: DatabaseOrTransaction, query: FxQuoteQuery, limit = 10): Promise<FxQuote[]> {
  const result = await executor.execute(sql`
    SELECT ${COLUMNS} FROM fx_rate_quotes q
    WHERE ${where(query)}
    ORDER BY q.effective_date DESC, q.rate_id DESC
    LIMIT ${limit}
  `);
  return resultRows<QuoteRow>(result).map(toQuote);
}

/** The latest saved quote matching the query, or null. */
export async function latestQuote(executor: DatabaseOrTransaction, query: FxQuoteQuery): Promise<FxQuote | null> {
  return (await listQuotes(executor, query, 1))[0] ?? null;
}

/** The earliest saved quote dated exactly `query.exactDate` (one recorded per date). */
export async function quoteForExactDate(
  executor: DatabaseOrTransaction,
  query: FxQuoteQuery & { exactDate: string }
): Promise<FxQuote | null> {
  const result = await executor.execute(sql`
    SELECT ${COLUMNS} FROM fx_rate_quotes q WHERE ${where(query)} ORDER BY q.rate_id ASC LIMIT 1
  `);
  const [row] = resultRows<QuoteRow>(result);
  return row ? toQuote(row) : null;
}

/**
 * The latest quote per currency (a rate table for a report): the newest
 * effective date, then the latest recorded, then the highest id.
 */
export async function latestQuotePerCurrency(executor: DatabaseOrTransaction, query: FxQuoteQuery): Promise<FxQuote[]> {
  const result = await executor.execute(sql`
    SELECT DISTINCT ON (q.currency) ${COLUMNS} FROM fx_rate_quotes q
    WHERE ${where(query)}
    ORDER BY q.currency, q.effective_date DESC, q.created_at DESC, q.rate_id DESC
  `);
  return resultRows<QuoteRow>(result).map(toQuote);
}

/**
 * The confirmed Factory rate for a currency on a date: the latest manual rate
 * dated on or before it, else the latest recorded (auto) one. USD is 1.
 * Archived rows are never candidates. Null when there is none.
 */
export async function confirmedFactoryQuote(
  executor: DatabaseOrTransaction,
  companyId: number,
  currency: string,
  day: string
): Promise<FxQuote | null> {
  const code = String(currency || "USD")
    .trim()
    .toUpperCase();
  if (code === "USD") return identityQuote(day);
  const base = { companyId, store: "factory" as const, quotedCurrency: code, onOrBefore: day, positiveOnly: true };
  return (
    (await latestQuote(executor, { ...base, sources: ["manual"] })) ??
    (await latestQuote(executor, { ...base, sources: ["auto"] }))
  );
}

/** Lock both underlying rows for the lifetime of an approved purchase. */
export async function lockedPurchaseRate(tx: DatabaseOrTransaction, c: number, date: string, currency: string) {
  const result = await tx.execute<{
    rate: string;
  }>(sql`select r.rate from exchange_rates r join companies c on c.id=r.company_id
 where c.id=${c} and c.active and c.base_currency='USD' and c.display_currency=${currency}
 and r.from_currency='USD' and r.to_currency=${currency} and r.effective_date<=${date}::date
 order by r.effective_date desc limit 1 for share of r,c`);
  return result.rows[0]?.rate ?? null;
}

/** Activity reporting retains the original quote direction, row ID and source timestamp. */
export function loadSettlementRateHistory(
  executor: DatabaseOrTransaction,
  factory: boolean,
  companyId: number,
  from: string | null,
  to: string | null
) {
  return factory
    ? executor.execute(sql`
        SELECT id, effective_date::text AS date, created_at::text AS recorded_at,
          currency_code || ' rate' AS reference,
          'Factory saved FX rate (USD per foreign unit)' AS description,
          UPPER(currency_code) AS currency,
          NULL::text AS native_amount, NULL::text AS usd_amount,
          rate_to_usd::text AS rate, NULL::integer AS voucher_id,
          NULL::text AS source_key
        FROM factory_fx_rates
        WHERE company_id = ${companyId} AND source = 'manual'
        ${from ? sql`AND effective_date >= ${from}::date` : sql``}
        ${to ? sql`AND effective_date <= ${to}::date` : sql``}
        ORDER BY effective_date DESC, created_at DESC, id DESC LIMIT 201
      `)
    : executor.execute(sql`
        SELECT id, effective_date::text AS date, NULL::text AS recorded_at,
          from_currency || ' → ' || to_currency AS reference,
          'Saved accounting FX rate (quoted currency pair)' AS description,
          CASE WHEN UPPER(from_currency) = 'USD'
            THEN CASE WHEN UPPER(to_currency) = 'XOF' THEN 'CFA' ELSE UPPER(to_currency) END
            ELSE CASE WHEN UPPER(from_currency) = 'XOF' THEN 'CFA' ELSE UPPER(from_currency) END
          END AS currency,
          NULL::text AS native_amount, NULL::text AS usd_amount,
          rate::text AS rate, NULL::integer AS voucher_id,
          NULL::text AS source_key
        FROM exchange_rates
        WHERE company_id = ${companyId}
          AND (UPPER(from_currency) = 'USD' OR UPPER(to_currency) = 'USD')
          ${from ? sql`AND effective_date >= ${from}::date` : sql``}
          ${to ? sql`AND effective_date <= ${to}::date` : sql``}
        ORDER BY effective_date DESC, id DESC LIMIT 201
      `);
}

// Cross pairs are outside fx_rate_quotes. Return only the saved direction,
// never a reciprocal or a synthetic quote via a third currency.
export async function recordedCrossPair(
  tx: DatabaseOrTransaction,
  companyId: number,
  { fromCurrency, toCurrency, asOf }: { fromCurrency: string; toCurrency: string; asOf: string }
) {
  if (fromCurrency === toCurrency || [fromCurrency, toCurrency].includes("USD")) return null;
  const [row] = await tx
    .select({ storedRate: exchangeRates.rate, effectiveDate: exchangeRates.effectiveDate })
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.companyId, companyId),
        eq(exchangeRates.fromCurrency, fromCurrency),
        eq(exchangeRates.toCurrency, toCurrency),
        lte(exchangeRates.effectiveDate, asOf)
      )
    )
    .orderBy(desc(exchangeRates.effectiveDate))
    .limit(1);
  return row ?? null;
}
