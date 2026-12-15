import { useCallback } from "react";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { fmtAmt } from "../factoryotwtrackingtab/utils";

/** Native foreign costs remain native; USD equivalents use the active quote.
 * Keep the original compact USD table convention when the view is USD. */
export function formatOtwViewingAmount(
  projection: UsdReportProjection,
  currency: string | null | undefined,
  symbol: string,
  amount: number
): string {
  if (!Number.isFinite(amount) || amount === 0) return "—";
  const code = normalizeAccountingCurrencyAlias(currency || "USD");
  if (code === "USD") {
    return projection.currencyCode === "USD" ? fmtAmt(symbol, amount) : formatProjectedUsd(projection, amount);
  }
  if (code === "ZMW" || code === "CFA") return formatMoneyDisplay(amount, { currency: code });
  return fmtAmt(symbol, amount);
}

export function useOtwViewingAmount() {
  const projection = useUsdReportProjection();
  return useCallback(
    (currency: string | null | undefined, symbol: string, amount: number) =>
      formatOtwViewingAmount(projection, currency, symbol, amount),
    [projection]
  );
}
