import type Decimal from "decimal.js";

import { db } from "../../../db";
import { toMoney } from "../../../lib/money";
import { latestQuote } from "../../fx/exchangeRateService";
import { companyBusinessDate } from "../companyBusinessDate";

/**
 * The company's latest USD→CFA rate (CFA per USD) dated on or before `asOf`
 * (default: the company's business date), or null when there is none or it is
 * not positive. Shared by the cash/bank revaluation and the cash account
 * summary; a rate dated after the as-of date is never used (wave 17 C, owner
 * decision 3). Read from the one rate store (audit 4.5): a USD→CFA or USD→XOF
 * quote, never the inverse pair.
 */
export async function getLatestCfaPerUsd(companyId: number, asOf?: string): Promise<Decimal | null> {
  const cutoff = asOf ?? (await companyBusinessDate(companyId));
  const quote = await latestQuote(db, {
    companyId,
    store: "company",
    currency: "CFA",
    direction: "UNITS_PER_USD",
    onOrBefore: cutoff,
  });
  if (!quote?.storedRate) return null;
  const rate = toMoney(quote.storedRate);
  return rate.gt(0) ? rate : null;
}
