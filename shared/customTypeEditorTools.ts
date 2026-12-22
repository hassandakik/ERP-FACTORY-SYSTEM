import { customPermissions, type CustomUserType } from "./customUserTypes";
import { customFactoryPages } from "./customFactoryPages";
import { customBusinessCapabilities, type CustomBusinessGrant } from "./customBusinessActions";

export const CUSTOM_TYPE_PRESETS = ["accountant", "warehouse", "sales", "production", "viewOnly"] as const;
export type CustomTypePreset = (typeof CUSTOM_TYPE_PRESETS)[number];

const presetPages: Record<CustomTypePreset, readonly string[]> = {
  accountant: [
    "mod_erp",
    "mod_accounting",
    "page_accounts",
    "page_vouchers",
    "page_daybook",
    "page_suppliers",
    "page_customers",
  ],
  warehouse: [
    "mod_erp",
    "mod_inventory",
    "mod_factory",
    "page_stock_items",
    "page_stock_query",
    "page_location_inventory",
    "page_containers",
    "page_stock_otw",
  ],
  sales: ["mod_erp", "mod_pos", "page_pos", "page_customers", "page_sales_report"],
  production: ["mod_factory", "page_factory_production"],
  viewOnly: ["mod_erp", "page_dashboard"],
};

const presetFactoryPages: Record<CustomTypePreset, readonly string[]> = {
  accountant: [],
  warehouse: [
    "factory/stock-entry",
    "factory/raw-materials",
    "factory/location-inventory",
    "factory/stock-query",
    "factory/stock-bale-list",
  ],
  sales: [],
  production: [
    "factory/production-report",
    "factory/raw-materials",
    "factory/bales-hub",
    "factory/production-comparison",
  ],
  viewOnly: [],
};

/** Presets start with no mutation or sensitive grants. Review before assignment. */
export function newCustomType(id: string, name = "", preset?: CustomTypePreset): CustomUserType {
  return {
    id,
    name,
    members: [],
    grants: preset
      ? customPermissions.filter((item) => presetPages[preset].includes(item.key)).map((item) => item.key)
      : [],
    factoryPages: preset
      ? customFactoryPages.filter((page) => presetFactoryPages[preset].includes(page.key)).map((page) => page.key)
      : [],
    businessActions: [],
  };
}

export function duplicateCustomType(source: CustomUserType, id: string, name: string): CustomUserType {
  return {
    ...source,
    id,
    name,
    members: [],
    grants: [...source.grants],
    factoryPages: source.factoryPages?.slice(),
    customRoutePaths: source.customRoutePaths?.slice(),
    pageActionSignatures: source.pageActionSignatures?.slice(),
    businessActions: source.businessActions?.map((grant) => ({ ...grant })),
  };
}

/** Bulk selection affects only the displayed, explicitly supported keys. */
export function setSelectedKeys(current: readonly string[], keys: readonly string[], enabled: boolean): string[] {
  const selected = new Set(current);
  for (const key of keys) {
    if (enabled) selected.add(key);
    else selected.delete(key);
  }
  return [...selected];
}

export function setBusinessGrants(
  current: readonly CustomBusinessGrant[],
  actions: readonly Pick<CustomBusinessGrant, "resource" | "action">[],
  enabled: boolean
): CustomBusinessGrant[] {
  const supported = new Set(customBusinessCapabilities.map((entry) => entry.resource + ":" + entry.action));
  const selected = new Map(current.map((entry) => [entry.resource + ":" + entry.action, entry]));
  for (const action of actions) {
    const key = action.resource + ":" + action.action;
    if (!supported.has(key)) continue;
    if (!enabled) selected.delete(key);
    else if (!selected.has(key))
      selected.set(key, {
        resource: action.resource,
        action: action.action,
        ...(action.action === "delete" ? { days: 1 } : {}),
      });
  }
  return [...selected.values()];
}

export function setCustomActionRestrictions(entry: CustomUserType, enabled: boolean): CustomUserType {
  return {
    ...entry,
    businessActions: enabled ? [] : undefined,
    strictDataReads: enabled ? entry.strictDataReads : undefined,
    maskFinancialFields: enabled ? entry.maskFinancialFields : undefined,
    customRoutePaths: enabled ? entry.customRoutePaths : undefined,
    pageActionSignatures: enabled ? entry.pageActionSignatures : undefined,
  };
}
