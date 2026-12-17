/**
 * The one exchange-rate read service (audit item 4.5,
 * docs/engineering/exchange-rate-store.md).
 *
 * Ordinary lookups read from the fx_rate_quotes view (migration 0070), which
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
import { and, eq, type SQL, sql } from "drizzle-orm";
import { exchangeRates } from "@shared/schema/common";

import type { DatabaseOrTransaction, DbTransaction } from "../../db";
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

/**
 * Lock an exact company rate as historical evidence until transaction end.
 * The normalized UNION view cannot lock its underlying row. Inspect the
 * authoritative row here without normalization, inversion or date fallback.
 */
export async function lockExactCompanyRate(
  tx: DbTransaction,
  key: { companyId: number; effectiveDate: string; fromCurrency: string; toCurrency: string }
) {
  const [quote] = await tx
    .select({
      rateId: exchangeRates.id,
      recordedRate: exchangeRates.rate,
      effectiveDate: exchangeRates.effectiveDate,
    })
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.companyId, key.companyId),
        eq(exchangeRates.effectiveDate, key.effectiveDate),
        eq(exchangeRates.fromCurrency, key.fromCurrency),
        eq(exchangeRates.toCurrency, key.toCurrency)
      )
    )
    .for("share");
  return quote ?? null;
}
