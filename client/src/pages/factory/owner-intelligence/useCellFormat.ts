import { useMemo } from "react";
import type { ReportCell, ValueKind } from "@shared/factoryIntelligence/report";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { useFormatters } from "@/lib/format";
import { formatProjectedUsd } from "@/lib/usdReportProjection";

export const MISSING = "—";
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Report cells in the reader's language, date format and display currency. A missing value is never shown as zero. */
export function useCellFormat() {
  const formatters = useFormatters();
  const projection = useUsdReportProjection();
  return useMemo(() => {
    const { formatNumber, formatCount, formatPercent, formatDate } = formatters;
    const fixed = (value: number, places: number) =>
      formatNumber(value, { minimumFractionDigits: places, maximumFractionDigits: places });
    // The sign goes before the currency: -$5.00, not $-5.00.
    const usd = (value: number, places: number) =>
      (value < 0 ? "-" : "") + formatProjectedUsd(projection, Math.abs(value), places);
    const byKind: Partial<Record<ValueKind, (value: number) => string>> = {
      money: (value) => usd(value, 2),
      rate: (value) => usd(value, 4),
      kg: (value) => fixed(value, 2),
      bales: formatCount,
      count: formatCount,
      percent: (value) => formatPercent(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      hours: (value) => fixed(value, 2),
      days: (value) => formatNumber(value, { maximumFractionDigits: 1 }),
    };
    const cell = (value: ReportCell | undefined, kind: ValueKind): string => {
      if (value === null || value === undefined || value === "") return MISSING;
      if (typeof value === "boolean") return value ? "✓" : MISSING;
      if (typeof value === "number") return byKind[kind]?.(value) ?? String(value);
      return ISO_DAY.test(value) ? formatDate(value) : value;
    };
    return { cell, currencyCode: projection.currencyCode, projection };
  }, [formatters, projection]);
}
export type CellFormat = ReturnType<typeof useCellFormat>;

export const isNumericKind = (kind: ValueKind) => kind !== "text" && kind !== "date";
