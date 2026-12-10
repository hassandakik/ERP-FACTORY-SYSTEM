/**
 * Pure helpers and lookup tables for the SalesReportDetail page.
 *
 * Extracted from SalesReportDetail.tsx during the Phase 4 god-file split.
 */
import { formatNumber } from "@/lib/formatNumber";

export const formatNumericValue = (value: string | number): string => {
  const num = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(num)) return "0";
  return formatNumber(num);
};

export const profitColor = (v: number) =>
  v > 0 ? "text-success-soft-foreground" : v < 0 ? "text-destructive-soft-foreground" : "";

export const LOCATION_PALETTE = [
  {
    dot: "bg-blue-500",
    text: "text-blue-700 dark:text-blue-300",
    badge:
      "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700",
  },
  {
    dot: "bg-emerald-500",
    text: "text-success-soft-foreground",
    badge:
      "bg-success-soft text-success-soft-foreground border border-success-soft-border",
  },
  {
    dot: "bg-violet-500",
    text: "text-violet-700 dark:text-violet-300",
    badge:
      "bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-700",
  },
  {
    dot: "bg-amber-500",
    text: "text-warning-soft-foreground",
    badge:
      "bg-warning-soft text-warning-soft-foreground border border-warning-soft-border",
  },
  {
    dot: "bg-destructive",
    text: "text-destructive-soft-foreground",
    badge:
      "bg-destructive-soft text-destructive-soft-foreground border border-destructive-soft-border",
  },
  {
    dot: "bg-cyan-500",
    text: "text-cyan-700 dark:text-cyan-300",
    badge:
      "bg-cyan-100 dark:bg-cyan-900/40 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-700",
  },
  {
    dot: "bg-orange-500",
    text: "text-warning-soft-foreground",
    badge:
      "bg-warning-soft text-warning-soft-foreground border border-warning-soft-border",
  },
  {
    dot: "bg-pink-500",
    text: "text-pink-700 dark:text-pink-300",
    badge:
      "bg-pink-100 dark:bg-pink-900/40 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-700",
  },
];
