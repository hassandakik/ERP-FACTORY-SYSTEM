/**
 * ERP page-feature keys, labels and routes. Dependency-free on purpose: the
 * client sidebar and route guards import these, and importing them through
 * `shared/schema` would ship the whole Drizzle schema to the browser.
 * `shared/schema/common.ts` re-exports everything here.
 */
export const FEATURE_KEYS = [
  "dashboard",
  "pos",
  "pos_daybook",
  "stock_items",
  "location_inventory",
  "containers",
  "stock_otw",
  "factory_production",
  "analytics",
  "accounts",
  "suppliers",
  "customers",
  "vouchers",
  "daybook",
  "payroll",
  "create",
  "stock_query",
  "location_summary",
  "sales_report",
  "settings",
  "optional_vouchers",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const FEATURE_PAGE_INFO: Record<FeatureKey, { label: string; group: string }> = {
  dashboard: { label: "Tracking / Overview", group: "Overview" },
  factory_production: { label: "Factory Production", group: "Overview" },
  pos: { label: "Point of Sale", group: "Sales & POS" },
  pos_daybook: { label: "POS Daybook", group: "Sales & POS" },
  location_inventory: { label: "Location Inventory", group: "Inventory" },
  stock_otw: { label: "Stock OTW", group: "Inventory" },
  containers: { label: "Containers", group: "Inventory" },
  stock_items: { label: "Stock Items", group: "Inventory" },
  stock_query: { label: "Stock Query", group: "Inventory" },
  location_summary: { label: "Location Summary", group: "Inventory" },
  optional_vouchers: { label: "Optional Vouchers", group: "Inventory" },
  accounts: { label: "Accounts", group: "Accounting" },
  suppliers: { label: "Suppliers", group: "Accounting" },
  customers: { label: "Customers", group: "Accounting" },
  payroll: { label: "Payroll", group: "Accounting" },
  daybook: { label: "Daybook", group: "Accounting" },
  vouchers: { label: "Vouchers", group: "Vouchers" },
  create: { label: "Create Voucher", group: "Vouchers" },
  sales_report: { label: "Sales Report", group: "Analytics" },
  analytics: { label: "Analytics", group: "Analytics" },
  settings: { label: "Settings", group: "System" },
};

export const FEATURE_ROUTES: Record<FeatureKey, string> = {
  dashboard: "/",
  pos: "/pos",
  pos_daybook: "/pos-daybook",
  stock_items: "/stock-items",
  location_inventory: "/location-inventory",
  containers: "/containers",
  stock_otw: "/stock-otw",
  factory_production: "/factory-production",
  analytics: "/analytics",
  accounts: "/accounts",
  suppliers: "/suppliers",
  customers: "/customers",
  vouchers: "/vouchers",
  daybook: "/daybook",
  payroll: "/payroll",
  create: "/create",
  stock_query: "/stock-query",
  location_summary: "/location-summary",
  sales_report: "/sales-report",
  settings: "/settings",
  optional_vouchers: "/optional-vouchers",
};

export const ROUTE_TO_FEATURE: Record<string, FeatureKey> = Object.fromEntries(
  Object.entries(FEATURE_ROUTES).map(([key, route]) => [route, key as FeatureKey])
) as Record<string, FeatureKey>;
