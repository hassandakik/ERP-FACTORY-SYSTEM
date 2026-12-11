import { useCallback } from "react";
import { useUsdReportProjection } from "./use-usd-report-projection";
import {
  formatCompactProjectedUsd,
  formatProjectedUsd,
  formatProjectedUsdNumber,
  formatSignedProjectedUsd,
} from "@/lib/usdReportProjection";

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

/** For legacy compact totals, including production value and cost. */
export function useCompactDisplayUsdFormatter() {
  const projection = useUsdReportProjection();
  return useCallback(
    (
      amount: number | string | null | undefined,
      minimumFractionDigits?: number,
      maximumFractionDigits = minimumFractionDigits
    ) => formatCompactProjectedUsd(projection, amount, minimumFractionDigits, maximumFractionDigits),
    [projection]
  );
}

/** For legacy numeric columns whose USD unit is already evident from the report. */
export function useDisplayUsdNumberFormatter(useGrouping = true) {
  const projection = useUsdReportProjection();
  return useCallback(
    (
      amount: number | string | null | undefined,
      minimumFractionDigits = 2,
      maximumFractionDigits = minimumFractionDigits
    ) => formatProjectedUsdNumber(projection, amount, minimumFractionDigits, maximumFractionDigits, useGrouping),
    [projection, useGrouping]
  );
}

export function useSignedDisplayUsdFormatter() {
  const projection = useUsdReportProjection();
  return useCallback((amount: number) => formatSignedProjectedUsd(projection, amount), [projection]);
}
