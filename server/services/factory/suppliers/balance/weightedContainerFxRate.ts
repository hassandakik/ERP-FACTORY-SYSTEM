import { resolveStoredFxRate } from "../../currencyConversion";
import { sumMoney, toMoney } from "../../../../lib/money";
import { loadSuppliersWithBalancesData } from "../../../../routes/factory/suppliers/balance/loadSuppliersWithBalancesData";
import { ZERO, addTo, receivedValue, type MoneyBucket } from "./loadSuppliersWithBalancesData";
import { computeSupplierContainerTotals } from "../../../../routes/factory/suppliers/balance/computeSupplierContainerTotals";

type SupplierTransferRow = Extract<
  Awaited<ReturnType<typeof loadSuppliersWithBalancesData>>,
  { done: false }
>["allFxTransfers"][number];

/** A self-transfer contributes both legs to the same supplier; never deduplicate directions. */
export function addSupplierFxTransfers(
  transfers: readonly SupplierTransferRow[],
  supplierId: number,
  native: MoneyBucket,
  usd: MoneyBucket
) {
  for (const t of transfers) {
    if (t.fromSupplierId === supplierId) {
      const cc = t.fromCurrencyCode || "USD";
      addTo(native, cc, toMoney(t.fromAmount).negated());
      addTo(usd, cc, toMoney(t.toAmountUsd).negated());
    }
    if (t.toSupplierId === supplierId) {
      addTo(native, "USD", toMoney(t.toAmountUsd));
      addTo(usd, "USD", toMoney(t.toAmountUsd));
    }
  }
}

export function weightedContainerFxRate(
  payableContainers: ReturnType<typeof computeSupplierContainerTotals>["payableContainers"]
) {
  // Approx FX rate: weighted average rate across non-USD containers (for UI display).
  // Only include containers whose rate is actually confirmed/resolved — a numeric
  // fxRateToUsd of exactly 1 that isn't confirmed is not a "looks set" rate.
  const fxContainers = payableContainers.filter((c) => {
    if ((c.currencyCode || "USD") === "USD") return false;
    const { looksSet } = resolveStoredFxRate(c.currencyCode, c.fxRateToUsd, c.fxRateConfirmed);
    return looksSet;
  });
  // fxContainers was already filtered to looksSet===true rows above, so each rate
  // is guaranteed resolved — resolve it through the same helper rather than a bare
  // "|| 1" fallback (which would silently mask a bug if that filter is ever loosened).
  const fxWeightedSum = fxContainers.reduce(
    (sum, c) =>
      sum.plus(receivedValue(c).times(resolveStoredFxRate(c.currencyCode, c.fxRateToUsd, c.fxRateConfirmed).fxRate)),
    ZERO
  );
  const fxWeightBase = sumMoney(fxContainers.map(receivedValue));
  return fxWeightBase.gt(0) ? fxWeightedSum.dividedBy(fxWeightBase) : ZERO;
}
