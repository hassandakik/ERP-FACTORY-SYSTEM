import { statusPillClass } from "@/lib/statusColors";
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
    className: statusPillClass("neutral"),
  },
  LOADING: {
    get label() {
      return factoryLoadingText("factory-loading.loading2");
    },
    className: statusPillClass("info"),
  },
  DISPATCHED: {
    get label() {
      return factoryLoadingText("factory-loading.dispatched2");
    },
    className: statusPillClass("warning"),
  },
  COMPLETED: {
    get label() {
      return factoryLoadingText("factory-loading.completed");
    },
    className: statusPillClass("success"),
  },
  CANCELLED: {
    get label() {
      return factoryLoadingText("factory-loading.cancelled");
    },
    className: statusPillClass("danger"),
  },
};

export const BATCH_STATUS_CONFIG = {
  DRAFT: {
    get label() {
      return factoryLoadingText("factory-loading.draft");
    },
    className: statusPillClass("neutral"),
  },
  LOADING: {
    get label() {
      return factoryLoadingText("factory-loading.loading2");
    },
    className: statusPillClass("info"),
  },
  DISPATCHED: {
    get label() {
      return factoryLoadingText("factory-loading.dispatched2");
    },
    className: statusPillClass("warning"),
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
    className: statusPillClass("danger"),
  },
} as Record<string, { label: string; className: string }>;
