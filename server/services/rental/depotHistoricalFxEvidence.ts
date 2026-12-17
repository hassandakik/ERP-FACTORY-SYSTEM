import { and, eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { exchangeRates } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

/** A nearby rate or a contract schedule is never evidence of a settlement.
 * This narrow workflow requires the recorded rent narration and a same-day
 * Mali ERP rate. Attaching new January evidence needs its own review.
 */
export async function verifyDepotHistoricalFx(
  tx: DbTransaction,
  input: {
    companyId: number;
    voucherDate: string;
    voucherNumber: string;
    entryNarration: string | null;
    voucherDescription: string | null;
    settlementCfa: string;
    historicalCfaPerUsd: string;
  }
) {
  const { companyId, voucherDate, voucherNumber } = input;
  const evidence = [input.entryNarration, input.voucherDescription]
    .filter((text): text is string => !!text)
    .flatMap((text) =>
      Array.from(text.matchAll(/\bloyer\s+depot[^\r\n]*?([\d, .]+)\s+CFA\b/gi), (m) => ({
        text: m[0],
        amount: m[1].trim().replace(/[, .]/g, ""),
      }))
    );
  if (!evidence.length || evidence.some((hit) => !new Decimal(hit.amount).eq(input.settlementCfa))) {
    return refuse(`HISTORICAL_CFA_NARRATION_UNVERIFIED: ${voucherNumber} (${voucherDate})`);
  }
  const [quote] = await tx
    .select()
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.companyId, companyId),
        eq(exchangeRates.effectiveDate, voucherDate),
        eq(exchangeRates.fromCurrency, "USD"),
        eq(exchangeRates.toCurrency, "CFA")
      )
    )
    .for("share");
  if (!quote || !new Decimal(quote.rate).eq(input.historicalCfaPerUsd)) {
    return refuse(`HISTORICAL_CFA_SAME_DAY_RATE_UNVERIFIED: ${voucherNumber} (${voucherDate})`);
  }
  return {
    narration: evidence[0].text,
    rateId: quote.id,
    recordedRate: quote.rate,
    effectiveDate: quote.effectiveDate,
  };
}
