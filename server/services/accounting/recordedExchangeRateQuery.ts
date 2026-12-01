import { and, eq, sql } from "drizzle-orm";
import { exchangeRates } from "@shared/schema";

export interface RecordedRateQuery {
  companyId: number;
  fromCurrency: string;
  toCurrency: string;
  asOf: string;
}

/** Exact stored pair; do not substitute a future rate, market rate, or inverse pair here. */
export function recordedExchangeRateFilter(query: RecordedRateQuery) {
  return and(
    eq(exchangeRates.companyId, query.companyId),
    eq(exchangeRates.fromCurrency, query.fromCurrency),
    eq(exchangeRates.toCurrency, query.toCurrency),
    sql`${exchangeRates.effectiveDate} <= ${query.asOf}`
  );
}

/** Retain the existing exact-pair date ordering; callers own rate-selection policy. */
export function recordedExchangeRateOrder() {
  return sql`${exchangeRates.effectiveDate} DESC`;
}
