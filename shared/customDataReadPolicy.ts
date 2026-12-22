import { projectedMasterPage } from "./customFinancialFields";
import { pageDocumentReadDecision } from "./customPageActions";
import { customMasterRouteAllowed } from "./customRoutePages";
import type { CustomUserType } from "./customUserTypes";

/**
 * Only exact company-bound reads whose handlers or response contracts have
 * been reviewed. This is a deny-only pilot: every other company-bound read
 * is refused. A page grant never automatically grants a financial report.
 */
const shellReads = [
  "GET /api/bootstrap",
  "GET /api/my-erp-pages",
  "GET /api/my-permissions",
  "GET /api/factory/my-access",
  "GET /api/companies/:id",
  "GET /api/company-settings",
  "GET /api/user-preferences",
  "GET /api/language-preference",
  "GET /api/seasonal/christmas-mode",
] as const;

const supplierFinancial = ["page_suppliers", "fld_supplier_balance"] as const;
const customerFinancial = ["page_customers", "fld_customer_balance"] as const;
const stockFinancial = ["page_stock_items", "fld_cost_price", "fld_total_value", "fld_sell_price"] as const;

const rules = [
  ...shellReads.map((signature) => ({ signature, grants: [] as readonly string[] })),
  ...[
    "/api/suppliers",
    "/api/suppliers/stats",
    "/api/suppliers/:id",
    "/api/suppliers/:id/balance",
    "/api/suppliers/:supplierId/unified-ledger",
  ].map((path) => ({ signature: "GET " + path, grants: supplierFinancial })),
  ...[
    "/api/customers",
    "/api/customers/stats",
    "/api/customers/:id",
    "/api/customers/:id/balance",
    "/api/customers/:id/transactions",
    "/api/customers/:id/statement",
  ].map((path) => ({ signature: "GET " + path, grants: customerFinancial })),
  { signature: "GET /api/stock-query/directory", grants: ["page_stock_query"] as const },
  ...["/api/stock-items", "/api/stock-items/:id"].map((path) => ({
    signature: "GET " + path,
    grants: stockFinancial,
  })),
  ...[
    "/api/stock-items/light",
    "/api/stock-items/:id/code-aliases",
    "/api/stock-groups",
    "/api/stock-grades",
    "/api/stock-categories",
  ].map((path) => ({
    signature: "GET " + path,
    grants: ["page_stock_items"] as const,
  })),
] as const;

export const verifiedCustomReadRules: readonly { signature: string; grants: readonly string[] }[] = rules;
const bySignature = new Map(verifiedCustomReadRules.map((rule) => [rule.signature, rule.grants]));

/** Multiple matching declarations must all be satisfied; no fallback or unknown signature is trusted. */
export function customDataReadAllowed(
  entry: Pick<
    CustomUserType,
    "strictDataReads" | "grants" | "customRoutePaths" | "pageActionSignatures" | "maskFinancialFields"
  >,
  ruleIds: readonly string[],
  methodFallback: boolean
): boolean {
  const documentDecision = pageDocumentReadDecision(entry, ruleIds, methodFallback);
  if (documentDecision !== null) return documentDecision;
  if (!entry.strictDataReads) return true;
  if (methodFallback || !ruleIds.length) return false;
  return ruleIds.every((id) => {
    const signature = id.replace(/#\d+$/, "");
    const page = entry.maskFinancialFields ? projectedMasterPage(signature) : undefined;
    if (page) return entry.grants.includes(page) && customMasterRouteAllowed(entry.customRoutePaths, page);
    const grants = bySignature.get(signature);
    return (
      grants !== undefined &&
      grants.every((grant) => entry.grants.includes(grant)) &&
      (!grants.length || customMasterRouteAllowed(entry.customRoutePaths, grants[0]))
    );
  });
}

/** Verified writes may return raw financial columns. Refuse them under the pilot
 * until the response contract is verified for the caller's selected fields. */
export function customDataWriteAllowed(entry: CustomUserType, resource: string, action?: string): boolean {
  if (!entry.strictDataReads) return true;
  // The reviewed single-item delete returns only an acknowledgement, and the
  // locked transaction refuses inventory, movements and opening balances.
  // It does not require disclosure of price or value to the caller.
  if (entry.maskFinancialFields && resource === "erp.stock_items" && action === "delete") {
    return (
      entry.grants.includes("page_stock_items") && customMasterRouteAllowed(entry.customRoutePaths, "page_stock_items")
    );
  }
  const grants =
    resource === "erp.suppliers"
      ? supplierFinancial
      : resource === "erp.customers"
        ? customerFinancial
        : resource === "erp.stock_items"
          ? stockFinancial
          : null;
  return (
    grants !== null &&
    grants.every((grant) => entry.grants.includes(grant)) &&
    customMasterRouteAllowed(entry.customRoutePaths, grants[0])
  );
}
