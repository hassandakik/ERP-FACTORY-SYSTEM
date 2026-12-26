import { formatNumber } from "@/lib/format/numbers";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";
/**
 * Pure helpers and lookup tables for the FactoryDispatchBatchDetail page.
 *
 * Extracted from FactoryDispatchBatchDetail.tsx during the Phase 4 god-file split.
 */

export const RIDE_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  DRAFT: {
    get label() {
      return factoryLoadingText("factory-loading.draft");
    },
    className: "bg-muted text-muted-foreground",
  },
  LOADING: {
    get label() {
      return factoryLoadingText("factory-loading.loading2");
    },
    className: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  },
  DISPATCHED: {
    get label() {
      return factoryLoadingText("factory-loading.dispatched2");
    },
    className: "bg-warning-soft text-warning-soft-foreground",
  },
  COMPLETED: {
    get label() {
      return factoryLoadingText("factory-loading.completed");
    },
    className: "bg-success-soft text-success-soft-foreground",
  },
  CANCELLED: {
    get label() {
      return factoryLoadingText("factory-loading.cancelled");
    },
    className: "bg-destructive-soft text-destructive-soft-foreground",
  },
};

export const BATCH_STATUS_CONFIG = {
  DRAFT: {
    get label() {
      return factoryLoadingText("factory-loading.draft");
    },
    className: "bg-muted text-muted-foreground",
  },
  LOADING: {
    get label() {
      return factoryLoadingText("factory-loading.loading2");
    },
    className: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  },
  DISPATCHED: {
    get label() {
      return factoryLoadingText("factory-loading.dispatched2");
    },
    className: "bg-warning-soft text-warning-soft-foreground",
  },
  INVOICED: {
    get label() {
      return factoryLoadingText("factory-loading.invoiced");
    },
    className: "bg-success-soft text-success-soft-foreground",
  },
  CANCELLED: {
    get label() {
      return factoryLoadingText("factory-loading.cancelled");
    },
    className: "bg-destructive-soft text-destructive-soft-foreground",
  },
} as Record<string, { label: string; className: string }>;

export function fmt(n: number | string, decimals = 2) {
  const v = typeof n === "string" ? parseFloat(n) : n;
  if (isNaN(v)) return "0";
  return formatNumber(v, { maximumFractionDigits: decimals });
}
