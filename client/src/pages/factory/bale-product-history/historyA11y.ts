import { labelled } from "../shared/factoryA11yProps";

/** Accessible names for the bale product history controls (icon-only back, status filters). */
export const BACK_BUTTON = labelled("Back", "button-back");
export const MONTH_STATUS_FILTER = { className: "w-[160px]", ...labelled("Status", "select-status-filter") };
export const ALL_STATUS_FILTER = { className: "w-[150px]", ...labelled("Status", "select-status-filter-all") };
