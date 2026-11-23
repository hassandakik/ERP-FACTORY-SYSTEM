// Extracted from ./useProductComparisonChartsState.tsx
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ReportData } from "@/pages/factory/productioncomparison/types";
import { buildAutomaticComparisonRanges, isValidComparisonRange } from "./utils";
import type { useProductComparisonChartsStatePart1 } from "./useProductComparisonChartsStatePart1";

export function useProductComparisonChartsStatePart2({
  period,
  customA,
  customB,
  direction,
  day,
  month,
  year,
  selectedProducts,
  copy,
}: Pick<
  ReturnType<typeof useProductComparisonChartsStatePart1>,
  "period" | "customA" | "customB" | "direction" | "day" | "month" | "year" | "selectedProducts" | "copy"
>) {
  const ranges = useMemo(() => {
    if (period === "custom") {
      return {
        selected: { from: customA[0], to: customA[1] },
        comparison: { from: customB[0], to: customB[1] },
      };
    }
    return buildAutomaticComparisonRanges(period, direction, { day, month, year });
  }, [period, direction, day, month, year, customA, customB]);

  const selectedRangeValid = isValidComparisonRange(ranges.selected);
  const comparisonRangeValid = isValidComparisonRange(ranges.comparison);
  const queriesEnabled = selectedProducts.length > 0 && selectedRangeValid && comparisonRangeValid;

  const selectedReport = useQuery<ReportData>({
    queryKey: ["/api/factory/production-value-report", ranges.selected.from, ranges.selected.to, "product-comparison"],
    enabled: queriesEnabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams({ from: ranges.selected.from, to: ranges.selected.to });
      const response = await fetch(`/api/factory/production-value-report?${params}`, { credentials: "include" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message ?? copy.requestFailed);
      return response.json();
    },
  });

  const comparisonReport = useQuery<ReportData>({
    queryKey: [
      "/api/factory/production-value-report",
      ranges.comparison.from,
      ranges.comparison.to,
      "product-comparison",
    ],
    enabled: queriesEnabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams({ from: ranges.comparison.from, to: ranges.comparison.to });
      const response = await fetch(`/api/factory/production-value-report?${params}`, { credentials: "include" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message ?? copy.requestFailed);
      return response.json();
    },
  });
  return { ranges, selectedRangeValid, comparisonRangeValid, queriesEnabled, selectedReport, comparisonReport };
}
