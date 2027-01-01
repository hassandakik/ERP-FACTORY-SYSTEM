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
    text: "text-brand-soft-foreground",
    badge: tonePillClass("blue"),
  },
  {
    dot: toneSolidClass("emerald"),
    text: "text-success-soft-foreground",
    badge: tonePillClass("emerald"),
  },
  {
    dot: toneSolidClass("violet"),
    text: "text-brand-soft-foreground",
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
    text: "text-tone-cyan-ink",
    badge: tonePillClass("cyan"),
  },
  {
    dot: toneSolidClass("orange"),
    text: "text-warning-soft-foreground",
    badge: tonePillClass("orange"),
  },
  {
    dot: toneSolidClass("pink"),
    text: "text-tone-pink-ink",
    badge: tonePillClass("pink"),
  },
];
