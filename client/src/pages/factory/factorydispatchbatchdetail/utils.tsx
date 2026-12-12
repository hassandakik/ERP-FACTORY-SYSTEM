import { formatNumber } from "@/lib/format/numbers";
/**
 * Pure helpers and lookup tables for the FactoryDispatchBatchDetail page.
 *
 * Extracted from FactoryDispatchBatchDetail.tsx during the Phase 4 god-file split.
 */

export const RIDE_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  DRAFT: { label: "Draft", className: "bg-muted text-muted-foreground" },
  LOADING: { label: "Loading", className: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200" },
  DISPATCHED: { label: "Dispatched", className: "bg-warning-soft text-warning-soft-foreground" },
  COMPLETED: { label: "Completed", className: "bg-success-soft text-success-soft-foreground" },
  CANCELLED: { label: "Cancelled", className: "bg-destructive-soft text-destructive-soft-foreground" },
};

export const BATCH_STATUS_CONFIG = {
  DRAFT: { label: "Draft", className: "bg-muted text-muted-foreground" },
  LOADING: { label: "Loading", className: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200" },
  DISPATCHED: { label: "Dispatched", className: "bg-warning-soft text-warning-soft-foreground" },
  INVOICED: { label: "Invoiced", className: "bg-success-soft text-success-soft-foreground" },
  CANCELLED: { label: "Cancelled", className: "bg-destructive-soft text-destructive-soft-foreground" },
} as Record<string, { label: string; className: string }>;

export function fmt(n: number | string, decimals = 2) {
  const v = typeof n === "string" ? parseFloat(n) : n;
  if (isNaN(v)) return "0";
  return formatNumber(v, { maximumFractionDigits: decimals });
}
