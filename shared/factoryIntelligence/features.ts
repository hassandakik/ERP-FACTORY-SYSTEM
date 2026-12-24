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
  parts: Pick<IntelligenceFeature, "label" | "flag" | "needsCosts" | "description"> & { route?: string }
): IntelligenceFeature {
  const { route = `/factory/intelligence/${key}`, ...rest } = parts;
  return { key, ...rest, route, pageKey: route.slice(1), needsSelling: parts.needsCosts && key !== "labor-cost" };
}

const FEATURE_BY_KEY: Record<IntelligenceFeatureKey, IntelligenceFeature> = {
  "owner-dashboard": feature("owner-dashboard", {
    label: "Owner Control Dashboard",
    flag: "ownerControlDashboardEnabled",
    needsCosts: false,
    description:
      "One page for owners: production, stock, attendance, alerts and the KPIs of the other enabled features.",
    route: "/factory/owner-control-dashboard",
  }),
  "live-profit": feature("live-profit", {
    label: "Live Factory Profit",
    flag: "liveFactoryProfitEnabled",
    needsCosts: true,
    description:
      "Estimated operating profit of production after material, labor, energy, packaging and indirect costs.",
  }),
  "break-even": feature("break-even", {
    label: "Break-even Calculator",
    flag: "breakEvenCalculatorEnabled",
    needsCosts: true,
    description: "The KG and bales needed to cover fixed costs, and when today's production should reach them.",
  }),
  "expected-actual": feature("expected-actual", {
    label: "Expected vs Actual Production",
    flag: "expectedActualEnabled",
    needsCosts: false,
    description:
      "Compare production with targets by item, review categories and bale counts by worker, and track daily trends.",
  }),
  "price-simulator": feature("price-simulator", {
    label: "Price Simulator",
    flag: "priceSimulatorEnabled",
    needsCosts: true,
    description: "What-if prices, quantities and costs. Results stay in the simulator; actual prices never change.",
  }),
  "labor-cost": feature("labor-cost", {
    label: "Labor Cost per KG",
    flag: "laborCostPerKgEnabled",
    needsCosts: true,
    description: "Accrued and payroll labor cost against KG, bales and hours, by employee, department and period.",
  }),
  "stock-aging": feature("stock-aging", {
    label: "Stock Aging",
    flag: "stockAgingEnabled",
    needsCosts: false,
    description: "Finished bales by age since their original production date.",
  }),
  "dead-stock": feature("dead-stock", {
    label: "Dead Stock Detection",
    flag: "deadStockDetectionEnabled",
    needsCosts: false,
    description: "Items with little or no outside demand, with the reason and a suggested action.",
  }),
  "production-planning": feature("production-planning", {
    label: "Smart Production Planning",
    flag: "smartProductionPlanningEnabled",
    needsCosts: false,
    description: "Suggested production per destination from sales, stock, goods in transit and open requirements.",
  }),
  "balance-control": feature("balance-control", {
    label: "Factory Reconciliation Dashboard",
    flag: "factoryReconciliationEnabled",
    needsCosts: false,
    description: "Raw material, production, bales and valuation checks, showing every difference as it is.",
  }),
};

export const INTELLIGENCE_FEATURES: readonly IntelligenceFeature[] = INTELLIGENCE_FEATURE_KEYS.map(
  (key) => FEATURE_BY_KEY[key]
);

export const INTELLIGENCE_PAGE_KEYS: ReadonlySet<string> = new Set(INTELLIGENCE_FEATURES.map((entry) => entry.pageKey));
/** Flags the generic Factory settings save must never write: only the audited endpoint changes them. */
export const INTELLIGENCE_FLAGS: ReadonlySet<string> = new Set([
  ...INTELLIGENCE_FEATURES.map((entry) => entry.flag),
  OWNER_DASHBOARD_ADMIN_FLAG,
]);

export function isIntelligenceFeatureKey(value: unknown): value is IntelligenceFeatureKey {
  return typeof value === "string" && Object.hasOwn(FEATURE_BY_KEY, value);
}

export function intelligenceFeature(key: IntelligenceFeatureKey): IntelligenceFeature {
  return FEATURE_BY_KEY[key];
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
