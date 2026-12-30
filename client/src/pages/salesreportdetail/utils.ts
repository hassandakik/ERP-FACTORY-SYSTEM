/**
 * Pure helpers and lookup tables for the SalesReportDetail page.
 *
 * Extracted from SalesReportDetail.tsx during the Phase 4 god-file split.
 */
import { tonePillClass, toneSolidClass } from "@/lib/statusColors";
import { formatNumber } from "@/lib/format";

export const formatNumericValue = (value: string | number): string => {
  const num = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(num)) return "0";
  return formatNumber(num);
};

export const profitColor = (v: number) =>
  v > 0 ? "text-success-soft-foreground" : v < 0 ? "text-destructive-soft-foreground" : "";

export const LOCATION_PALETTE = [
  {
    dot: toneSolidClass("blue"),
    text: "text-blue-700 dark:text-blue-300",
    badge: tonePillClass("blue"),
  },
  {
    dot: toneSolidClass("emerald"),
    text: "text-success-soft-foreground",
    badge: tonePillClass("emerald"),
  },
  {
    dot: toneSolidClass("violet"),
    text: "text-violet-700 dark:text-violet-300",
    badge: tonePillClass("violet"),
  },
  {
    dot: toneSolidClass("amber"),
    text: "text-warning-soft-foreground",
    badge: tonePillClass("amber"),
  },
  {
    dot: toneSolidClass("red"),
    text: "text-destructive-soft-foreground",
    badge: tonePillClass("red"),
  },
  {
    dot: toneSolidClass("cyan"),
    text: "text-cyan-700 dark:text-cyan-300",
    badge: tonePillClass("cyan"),
  },
  {
    dot: toneSolidClass("orange"),
    text: "text-warning-soft-foreground",
    badge: tonePillClass("orange"),
  },
  {
    dot: toneSolidClass("pink"),
    text: "text-pink-700 dark:text-pink-300",
    badge: tonePillClass("pink"),
  },
];
