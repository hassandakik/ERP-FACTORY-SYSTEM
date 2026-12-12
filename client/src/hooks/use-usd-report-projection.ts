import { useMemo } from "react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { createUsdReportProjection } from "@/lib/usdReportProjection";

export function useUsdReportProjection() {
  const { selectedCurrency, baseCurrency, displayCurrency, exchangeRate } = useCurrencyContext();
  return useMemo(
    () => createUsdReportProjection({ selectedCurrency, baseCurrency, displayCurrency, exchangeRate }),
    [selectedCurrency, baseCurrency, displayCurrency, exchangeRate]
  );
}
