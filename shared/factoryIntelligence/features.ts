/**
 * The ten Factory owner-intelligence features. Each one is read-only analysis
 * with its own switch, page key and API path segment; every switch starts OFF.
 */
export const INTELLIGENCE_API_BASE = "/api/factory/intelligence-suite";
/** The settings page: opens for Admin, Owner and Developer, whatever the switches say. */
export const INTELLIGENCE_SETTINGS_PAGE_KEY = "factory/intelligence-settings";
export const INTELLIGENCE_SETTINGS_ROUTE = "/factory/intelligence-settings";
/** Admins see the owner dashboard only while an owner allows it. */
export const OWNER_DASHBOARD_ADMIN_FLAG = "ownerControlDashboardAdmins";

export const INTELLIGENCE_FEATURE_KEYS = [
  "owner-dashboard",
  "live-profit",
  "break-even",
  "expected-actual",
  "price-simulator",
  "labor-cost",
  "stock-aging",
  "dead-stock",
  "production-planning",
  "balance-control",
] as const;
export type IntelligenceFeatureKey = (typeof INTELLIGENCE_FEATURE_KEYS)[number];

export interface IntelligenceFeature {
  key: IntelligenceFeatureKey;
  label: string;
  description: string;
  /** Top-level flag the Factory settings read exposes to navigation and guards. */
  flag: string;
  pageKey: string;
  route: string;
  /** The feature is about cost or profit itself, so it is refused to a user whose costs are hidden. */
  needsCosts: boolean;
  /** Its figures would reveal selling prices, so it is refused where those are hidden. */
  needsSelling: boolean;
}

function feature(
  key: IntelligenceFeatureKey,
  label: string,
  flag: string,
  needsCosts: boolean,
  description: string,
  route = `/factory/intelligence/${key}`
): IntelligenceFeature {
  return {
    key,
    label,
    description,
    flag,
    route,
    pageKey: route.slice(1),
    needsCosts,
    needsSelling: needsCosts && key !== "labor-cost",
  };
}

export const INTELLIGENCE_FEATURES: readonly IntelligenceFeature[] = [
  feature(
    "owner-dashboard",
    "Owner Control Dashboard",
    "ownerControlDashboardEnabled",
    false,
    "One page for owners: production, stock, attendance, alerts and the KPIs of the other enabled features.",
    "/factory/owner-control-dashboard"
  ),
  feature(
    "live-profit",
    "Live Factory Profit",
    "liveFactoryProfitEnabled",
    true,
    "Estimated operating profit of production after material, labor, energy, packaging and indirect costs."
  ),
  feature(
    "break-even",
    "Break-even Calculator",
    "breakEvenCalculatorEnabled",
    true,
    "The KG and bales needed to cover fixed costs, and when today's production should reach them."
  ),
  feature(
    "expected-actual",
    "Expected vs Actual Production",
    "expectedActualEnabled",
    false,
    "Targets against output by item, category, worker, machine, hour and day, adjusted to the time of day."
  ),
  feature(
    "price-simulator",
    "Price Simulator",
    "priceSimulatorEnabled",
    true,
    "What-if prices, quantities and costs. Results stay in the simulator; actual prices never change."
  ),
  feature(
    "labor-cost",
    "Labor Cost per KG",
    "laborCostPerKgEnabled",
    true,
    "Accrued and payroll labor cost against KG, bales and hours, by employee, department and period."
  ),
  feature(
    "stock-aging",
    "Stock Aging",
    "stockAgingEnabled",
    false,
    "Finished bales by age since their original production date."
  ),
  feature(
    "dead-stock",
    "Dead Stock Detection",
    "deadStockDetectionEnabled",
    false,
    "Items with little or no outside demand, with the reason and a suggested action."
  ),
  feature(
    "production-planning",
    "Smart Production Planning",
    "smartProductionPlanningEnabled",
    false,
    "Suggested production per destination from sales, stock, goods in transit and open requirements."
  ),
  feature(
    "balance-control",
    "Factory Reconciliation Dashboard",
    "factoryReconciliationEnabled",
    false,
    "Raw material, production, bales and valuation checks, showing every difference as it is."
  ),
];

const BY_KEY = new Map(INTELLIGENCE_FEATURES.map((entry) => [entry.key, entry]));
export const INTELLIGENCE_PAGE_KEYS: ReadonlySet<string> = new Set(INTELLIGENCE_FEATURES.map((entry) => entry.pageKey));
/** Flags the generic Factory settings save must never write: only the audited endpoint changes them. */
export const INTELLIGENCE_FLAGS: ReadonlySet<string> = new Set([
  ...INTELLIGENCE_FEATURES.map((entry) => entry.flag),
  OWNER_DASHBOARD_ADMIN_FLAG,
]);

export function isIntelligenceFeatureKey(value: unknown): value is IntelligenceFeatureKey {
  return typeof value === "string" && BY_KEY.has(value as IntelligenceFeatureKey);
}

export function intelligenceFeature(key: IntelligenceFeatureKey): IntelligenceFeature {
  const found = BY_KEY.get(key);
  if (!found) throw new Error(`Unknown Factory intelligence feature ${key}`);
  return found;
}

export type IntelligenceSwitches = Record<IntelligenceFeatureKey, boolean>;

/** Every switch, default OFF; anything stored that is not exactly `true` is OFF. */
export function normalizeSwitches(stored: unknown): IntelligenceSwitches {
  const source = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  return Object.fromEntries(
    INTELLIGENCE_FEATURE_KEYS.map((key) => [key, source[key] === true])
  ) as IntelligenceSwitches;
}

/** The switches as the flags navigation and route guards read. */
export function intelligenceFlags(switches: IntelligenceSwitches, allowAdmins: boolean): Record<string, boolean> {
  return {
    ...Object.fromEntries(INTELLIGENCE_FEATURES.map((entry) => [entry.flag, switches[entry.key]])),
    [OWNER_DASHBOARD_ADMIN_FLAG]: allowAdmins,
  };
}
