import { useCallback } from "react";
import { useUsdReportProjection } from "./use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";

/** Read-only USD-denominated measures, not native cash or posting inputs. */
export function useDisplayUsdFormatter() {
  const projection = useUsdReportProjection();
  return useCallback(
    (
      amount: number | string | null | undefined,
      minimumFractionDigits = 2,
      maximumFractionDigits = minimumFractionDigits
    ) => formatProjectedUsd(projection, amount, minimumFractionDigits, maximumFractionDigits),
    [projection]
  );
}
