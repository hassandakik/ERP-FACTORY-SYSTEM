// Extracted from ./monetaryFxValuationService.ts
import { type DbTransaction } from "../../../db";
import { datedMonetaryRateTx, MonetaryFxError } from "./monetaryFxRates";
import { type MonetaryFxRate, type MonetaryFxRateMap } from "./monetaryFxValuationCore";

/** The existing audited datedMonetaryRateTx is authoritative for directions/conflicts. */
export async function resolveValuationRates(
  tx: DbTransaction,
  companyId: number,
  day: string,
  currencies: ReadonlySet<string>
): Promise<{ rates: MonetaryFxRateMap; errors: Record<string, string> }> {
  const rates = new Map<string, MonetaryFxRate>();
  const errors: Record<string, string> = {};
  for (const code of [...currencies].sort()) {
    if (code === "USD") continue;
    try {
      const quote = await datedMonetaryRateTx(tx, companyId, code, day);
      if (!quote) {
        errors[code] = "FX_RATE_MISSING";
        continue;
      }
      rates.set(code, {
        currency: code,
        rate: quote.source === "DIRECT_RECORDED" ? quote.rateUnitPerBase : quote.rateBasePerUnit,
        direction: quote.source === "DIRECT_RECORDED" ? "FOREIGN_PER_USD" : "USD_PER_FOREIGN",
        effectiveDate: quote.effectiveDate,
      });
    } catch (error) {
      if (!(error instanceof MonetaryFxError)) throw error;
      // A conflicting stored EUR rate must not prevent a valid CFA account
      // from being valued. It does, however, make all affected EUR rows
      // provisional until an audited rate-history repair is approved.
      errors[code] = error.code;
    }
  }
  return { rates, errors };
}
