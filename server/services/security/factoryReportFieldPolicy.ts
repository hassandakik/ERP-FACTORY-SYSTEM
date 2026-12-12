/** Pure, fail-closed read policy for the audited Factory financial surfaces. */
const COST_HIDDEN = ["hide_all_costs", "hide_export_cost_price", "inventory_avg_rate",
  "inventory_total_value", "bale_history_cost_per_kg", "bale_history_total_cost",
  "bales_list_cost_per_kg", "production_comparison_costing", "production_report_costing"];
const SELL_HIDDEN = ["hide_all_costs", "hide_export_selling_price", "inventory_sell_price", "inventory_sell_value"];
const DOC_HIDDEN = [...SELL_HIDDEN, "hide_proforma_price"];
export type FactoryReportVisibility = { costs: boolean; selling: boolean; documents: boolean; totals: boolean };
export function factoryReportVisibility(input: {
  hidden: readonly string[]; hideAllCosts: boolean; hideAvgCost: boolean;
  hideSellingPrice: boolean; posViewOnly: boolean; costGrant: boolean;
  sellGrant: boolean; documentGrant: boolean;
}): FactoryReportVisibility {
  const available = !input.hideAllCosts && !input.posViewOnly;
  const permitted = (keys: readonly string[]) => !keys.some(key => input.hidden.includes(key));
  const costs = available && input.costGrant && !input.hideAvgCost && permitted(COST_HIDDEN);
  const selling = available && input.sellGrant && !input.hideSellingPrice && permitted(SELL_HIDDEN);
  const documents = selling && input.documentGrant && permitted(DOC_HIDDEN);
  return { costs, selling, documents, totals: documents && permitted(["hide_invoicing_totals_usd"]) };
}
export function canReadPriceComparison(input: {
  fullAccess: boolean; wholeCompany: boolean; visibility: FactoryReportVisibility;
  hidden: readonly string[]; kind: unknown;
}): boolean {
  if (input.kind !== "proforma" && input.kind !== "invoice") return false;
  const tab = input.kind === "proforma" ? "hide_invoicing_proformas_tab" : "hide_invoicing_invoices_tab";
  return input.fullAccess && input.wholeCompany && input.visibility.documents && input.visibility.totals && !input.hidden.includes(tab);
}
/** Do not substitute zero for a value the caller is not entitled to know. */
export function maskReportFields<T extends object>(row: T, visible: boolean, keys: readonly string[]) {
  if (visible) return row;
  const result = { ...row } as Record<string, unknown>;
  for (const key of keys) if (Object.prototype.hasOwnProperty.call(result, key)) result[key] = null;
  return result;
}
export function maskMixCosts<T extends object>(row: T, visible: boolean) {
  return visible ? row : {
    ...maskReportFields(row, false, ["costPerKg", "totalCost", "displayCostPerKg", "displayTotalCost", "recordedUnvalued"]),
    costVisible: false,
  };
}
export function maskCatalogPrices<T extends object>(row: T, visibility: FactoryReportVisibility) {
  return maskReportFields(maskReportFields(row, visibility.costs, ["productionPrice", "costPerKg", "totalCost"]),
    visibility.selling, ["sellingPrice"]);
}
