import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { resolveUsdDisplayAmount } from "@/contexts/currencyDisplayFormatting";

/** Numeric display equivalents for reports of USD-denominated accounting measures.
 * Original transaction amounts, contract values, counts and percentages are excluded. */
export function useUsdReportProjection() {
  const state = useCurrencyContext();
  const currencyCode = resolveUsdDisplayAmount(state, 0).currency;
  const amount = (value: number | string | null | undefined): number | null => {
    if (value == null || value === "") return null;
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    return resolveUsdDisplayAmount(state, number).amount;
  };
  return { amount, currencyCode };
}
