// Extracted from ./netPositionLedgerBalances.ts
import { netPositionRecordedThrough } from "../../../services/factory/netPositionAsOf";
import { db } from "../../../db";
import { latestQuotePerCurrency } from "../../../services/fx/exchangeRateService";
import { toMoney } from "../../../lib/money";
import type { FactoryNetPositionAsOf } from "@shared/factoryNetPositionAsOf";
import type { loadFactoryNetPositionEmployees } from "../../../services/factory/netPositionEmployees";
import type { loadFactoryHistoricalCoverage } from "../../../services/factory/netPositionHistoryCoverage";

export type LoadFactoryHistoricalCoverageResult = Awaited<ReturnType<typeof loadFactoryHistoricalCoverage>>;

export type LoadFactoryNetPositionEmployeesResult = Awaited<ReturnType<typeof loadFactoryNetPositionEmployees>>;

export type LoadNetPositionConfigFxResult = Awaited<ReturnType<typeof loadNetPositionConfigFx>>;

export async function loadNetPositionConfigFx({
  companyId,
  asOf,
  asOfContext,
}: {
  companyId: number;
  asOf: string;
  asOfContext: FactoryNetPositionAsOf;
}) {
  // Load user-configured display FX rates (set in Settings → FX Rates)
  // (USD per unit), the latest manual rate per currency from the one rate store (audit 4.5).
  const fxQuotes = await latestQuotePerCurrency(db, {
    companyId,
    store: "factory",
    sources: ["manual"],
    onOrBefore: asOf,
    createdAtFilter: asOfContext.isHistorical
      ? (createdAt) => netPositionRecordedThrough(createdAt, asOfContext, "utc-naive-timestamp")
      : undefined,
  });
  const configFxRates: Record<string, number> = {};
  for (const quote of fxQuotes) {
    const currency = quote.quotedCurrency.trim();
    if (currency) configFxRates[currency] = toMoney(quote.storedRate).toNumber();
  }
  // Only use manually configured rates — no hardcoded fallbacks
  const getConfigFx = (cc: string): number => {
    const currency = cc.trim().toUpperCase();
    if (currency === "USD") return 1;
    const rate = configFxRates[currency];
    if (!rate || !Number.isFinite(rate) || rate <= 0) throw new Error(`Missing confirmed USD exchange rate for ${cc}`);
    return rate;
  };

  return { configFxRates, getConfigFx };
}
