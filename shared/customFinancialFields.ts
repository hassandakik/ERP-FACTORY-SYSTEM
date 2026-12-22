import { pageActionGrantError } from "./customPageActions";
import { customRouteGrantError } from "./customRoutePages";
import type { CustomUserType } from "./customUserTypes";

export const customFinancialFieldKeys = [
  "fld_cost_price",
  "fld_total_value",
  "fld_profit_margin",
  "fld_sell_price",
  "fld_bank_balance",
  "fld_account_balances",
  "fld_supplier_balance",
  "fld_customer_balance",
  "fld_bale_cost_kg",
  "fld_bale_total_cost",
  "fld_proforma_price",
] as const;

export type CustomFinancialField = (typeof customFinancialFieldKeys)[number];

/** Undefined is legacy, never the same as explicitly denying all fields. */
export function customFinancialFields(entry: Pick<CustomUserType, "maskFinancialFields" | "grants">) {
  return entry.maskFinancialFields ? customFinancialFieldKeys.filter((key) => entry.grants.includes(key)) : undefined;
}

/** Opening cost × quantity = opening value. Do not expose either monetary
 * operand when the other is forbidden, as quantity is operational metadata. */
export function canSeeStockCost(fields: readonly string[]) {
  return fields.includes("fld_cost_price") && fields.includes("fld_total_value");
}

const projectedPages = new Map([
  ["GET /api/stock-items", "page_stock_items"],
  ["GET /api/stock-items/:id", "page_stock_items"],
  ["GET /api/suppliers", "page_suppliers"],
  ["GET /api/suppliers/:id", "page_suppliers"],
  ["GET /api/customers", "page_customers"],
  ["GET /api/customers/:id", "page_customers"],
]);

export function projectedMasterPage(signature: string) {
  return projectedPages.get(signature);
}

export function customAdvancedGrantError(entry: CustomUserType): string | null {
  if (entry.maskFinancialFields && !entry.strictDataReads)
    return "Enable verified data read restrictions before masking financial fields.";
  if (entry.strictDataReads && entry.businessActions === undefined)
    return "Enable verified business action restrictions first.";
  return customRouteGrantError(entry) ?? pageActionGrantError(entry);
}
