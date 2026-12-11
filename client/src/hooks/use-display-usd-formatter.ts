import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatUsd } from "@/lib/moneyDisplay";

/** For read-only USD-denominated measures. Never use this for posting inputs,
 * contractual amounts, original receipts or amounts with unknown currency. */
export function useDisplayUsdFormatter() {
  const { selectedCurrency, formatAmount } = useCurrencyContext();
  return (
    amount: number | string | null | undefined,
    minimumFractionDigits = 2,
    maximumFractionDigits = minimumFractionDigits
  ) => {
    if (selectedCurrency === "USD" || !selectedCurrency)
      return formatUsd(amount, minimumFractionDigits, maximumFractionDigits);
    return formatAmount(amount);
  };
}
