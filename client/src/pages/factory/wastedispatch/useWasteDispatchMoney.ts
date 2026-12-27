import { formatUsdTrimmed } from "@/lib/moneyDisplay";
import { useCallback } from "react";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";

/** Preserve the existing compact USD format, including two digits for fractional dollars. */
export function formatWasteDispatchViewingAmount(projection: UsdReportProjection, amount: number): string {
  if (!Number.isFinite(amount)) return "—";
  return projection.currencyCode === "USD" ? formatUsdTrimmed(amount) : formatProjectedUsd(projection, amount);
}

export function useWasteDispatchMoney() {
  const projection = useUsdReportProjection();
  return useCallback((amount: number) => formatWasteDispatchViewingAmount(projection, amount), [projection]);
}
