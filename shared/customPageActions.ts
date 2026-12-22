import { VERIFIED_CUSTOM_ACTIONS, type CustomBusinessGrant } from "./customBusinessActions";
import type { CustomUserType } from "./customUserTypes";

export const PAGE_ACTION_COLUMNS = ["create", "edit", "delete", "approve", "reverse", "export", "print"] as const;
export type PageAction = (typeof PAGE_ACTION_COLUMNS)[number];

/** The API is authoritative, not the browser's current URL. Where an endpoint
 * is shared between screens, one selection controls that shared operation.
 * Never infer permission from a Referer, frontend route or caller-supplied page. */
const pageForResource: Partial<Record<CustomBusinessGrant["resource"], string>> = {
  "erp.suppliers": "/parties?tab=suppliers",
  "erp.customers": "/parties?tab=customers",
  "erp.stock_items": "/stock?tab=items",
  "factory.bales": "/factory/stock-entry",
  "factory.customer_orders": "/factory/sales/new",
  "factory.mix_batches": "/factory/intelligence/mix-optimizer",
  "retail.stock_items": "/retail/inventory",
  "erp.sales": "/sp",
};

function mutationPage(rule: (typeof VERIFIED_CUSTOM_ACTIONS)[number]) {
  if (rule.signature.includes("/rental/")) {
    if (rule.signature.includes("/properties/")) return "/properties/rentals";
    if (rule.signature.includes("/factory/")) return "/factory/rental/warehouses";
    return "/erp/rental/warehouses";
  }
  if (rule.signature.includes("/loading-note")) return "/factory/sales/loading/pending";
  return pageForResource[rule.resource] ?? "";
}

export const STOCK_TEMPLATE_EXPORT = "GET /api/stock-items/export-grade-category-template";

const mutableActions = VERIFIED_CUSTOM_ACTIONS.map((rule) => ({
  ...rule,
  page: mutationPage(rule),
  label: rule.resource.split(".").at(-1)?.replaceAll("_", " ") + " · " + rule.action,
}));

export const reviewedPageActions: readonly {
  signature: string;
  page: string;
  action: PageAction;
  label: string;
  resource?: CustomBusinessGrant["resource"];
}[] = [
  ...mutableActions,
  {
    signature: STOCK_TEMPLATE_EXPORT,
    page: "/stock?tab=items",
    action: "export",
    label: "Grade/category Excel template",
  },
];
const reviewedKeys = new Set(reviewedPageActions.map((entry) => entry.signature));

export function validPageActionSignatures(keys: readonly string[]): boolean {
  return keys.length === new Set(keys).size && keys.every((key) => reviewedKeys.has(key));
}

export function pageActionGrantError(
  entry: Pick<CustomUserType, "businessActions" | "pageActionSignatures">
): string | null {
  const keys = entry.pageActionSignatures;
  if (keys === undefined) return null;
  return entry.businessActions !== undefined && validPageActionSignatures(keys)
    ? null
    : "Enable business action restrictions and choose reviewed page actions.";
}

function signatureOf(ruleId: string): string {
  return ruleId.replace(/#\d+$/, "");
}

/** Only called in addition to the existing verified business-action gate. */
export function selectedMutationRulesAllowed(
  keys: readonly string[] | undefined,
  ruleIds: readonly string[],
  methodFallback: boolean
): boolean {
  if (keys === undefined) return true;
  return !methodFallback && ruleIds.length > 0 && ruleIds.every((id) => keys.includes(signatureOf(id)));
}

/** Every current verified delete resource has exactly one concrete signature.
 * Recheck that selection after locking the record, not only at request entry. */
export function selectedDeleteActionAllowed(
  keys: readonly string[] | undefined,
  resource: CustomBusinessGrant["resource"]
): boolean {
  if (keys === undefined) return true;
  const signatures = mutableActions.filter((rule) => rule.resource === resource && rule.action === "delete");
  return signatures.length === 1 && keys.includes(signatures[0].signature);
}

export const STOCK_TEMPLATE_EXPORT_GRANTS = [
  "mod_inventory",
  "page_stock_items",
  "fld_sell_price",
  "exp_stock_report",
  "exp_excel",
] as const;

/** A narrow document rule. Legacy types do not acquire this new grant or denial.
 * Return null for unrelated reads; the existing read policy handles them. */
export function pageDocumentReadDecision(
  entry: Pick<CustomUserType, "pageActionSignatures" | "grants" | "customRoutePaths" | "maskFinancialFields">,
  ruleIds: readonly string[],
  methodFallback: boolean
): boolean | null {
  const selected = entry.pageActionSignatures;
  if (selected === undefined || !ruleIds.some((id) => signatureOf(id) === STOCK_TEMPLATE_EXPORT)) return null;
  return (
    !methodFallback &&
    ruleIds.every((id) => signatureOf(id) === STOCK_TEMPLATE_EXPORT) &&
    selected.includes(STOCK_TEMPLATE_EXPORT) &&
    STOCK_TEMPLATE_EXPORT_GRANTS.every(
      (grant) => (grant === "fld_sell_price" && entry.maskFinancialFields) || entry.grants.includes(grant)
    ) &&
    stockTemplatePageAllowed(entry.customRoutePaths)
  );
}

function stockTemplatePageAllowed(paths: readonly string[] | undefined) {
  return paths === undefined || (paths.includes("/stock") && paths.includes("/stock?tab=items"));
}
