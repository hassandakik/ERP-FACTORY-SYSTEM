import { factoryProductionText } from "@/i18n/catalog/factory-production";

/** Accessible names for the bale product history controls (icon-only back, status filters). */
export const BACK_BUTTON = {
  get "aria-label"() {
    return factoryProductionText("factory-production.back");
  },
  "data-testid": "button-back",
};
export const MONTH_STATUS_FILTER = {
  className: "w-[160px]",
  get "aria-label"() {
    return factoryProductionText("factory-production.status");
  },
  "data-testid": "select-status-filter",
};
export const ALL_STATUS_FILTER = {
  className: "w-[150px]",
  get "aria-label"() {
    return factoryProductionText("factory-production.status");
  },
  "data-testid": "select-status-filter-all",
};
