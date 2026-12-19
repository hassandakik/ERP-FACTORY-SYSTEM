// Extracted from ./propertiesNavigation.ts
import { INTERCOMPANY_TRADING_EN } from "@/i18n/intercompanyTradingSetupTranslations";

export type PropertiesCapability =
  "workspace" | "admin" | "developer" | "personal" | "inventory" | "trading" | "allDaybook";

export type NavEntry = Readonly<{
  path: string;
  label: string;
  parent: string | null;
  capability: PropertiesCapability;
  navigation?: "pinned" | "tab" | "tool" | "footer" | "hidden";
}>;

/** Canonical Properties routes and tab metadata for sidebar/search/route gates. */
export const PROPERTIES_NAVIGATION: readonly NavEntry[] = [
  { path: "/properties/dashboard", label: "Dashboard", parent: null, capability: "workspace", navigation: "pinned" },
  { path: "/properties/daybook", label: "Daybook", parent: null, capability: "workspace", navigation: "pinned" },
  {
    path: "/properties/transaction-journal",
    label: "All Daybook",
    parent: "/properties/daybook",
    capability: "allDaybook",
    navigation: "pinned",
  },
  { path: "/properties/agents", label: "Agent Ledger", parent: null, capability: "workspace", navigation: "pinned" },
  {
    path: "/properties/global-ledger",
    label: "Global Ledger",
    parent: null,
    capability: "workspace",
    navigation: "pinned",
  },
  { path: "/properties/rentals", label: "Rentals", parent: null, capability: "workspace", navigation: "pinned" },
  { path: "/properties/tracking", label: "Tracking", parent: null, capability: "workspace", navigation: "tool" },
  { path: "/properties/containers", label: "Containers", parent: null, capability: "workspace", navigation: "tool" },
  { path: "/properties/stock", label: "Stock", parent: null, capability: "inventory", navigation: "tool" },
  {
    path: "/properties/stock-query/:id",
    label: "Stock Item Details",
    parent: "/properties/stock?tab=query",
    capability: "inventory",
    navigation: "hidden",
  },
  {
    path: "/properties/import-stock-items",
    label: "Import Stock Items",
    parent: "/properties/stock?tab=items",
    capability: "inventory",
    navigation: "hidden",
  },
  {
    path: "/properties/po-import",
    label: "Import PO",
    parent: "/properties/containers",
    capability: "inventory",
    navigation: "hidden",
  },
  { path: "/properties/suppliers", label: "Suppliers", parent: null, capability: "workspace", navigation: "tool" },
  {
    path: "/properties/supplier-profit-check",
    label: "Profit Check",
    parent: "/properties/suppliers",
    capability: "inventory",
    navigation: "tool",
  },
  {
    path: "/properties/containers/:id",
    label: INTERCOMPANY_TRADING_EN.containerDetails,
    parent: "/properties/containers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/containers/:containerId/verification",
    label: "Container Verification",
    parent: "/properties/containers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/offloads/:id",
    label: INTERCOMPANY_TRADING_EN.offloadDetails,
    parent: "/properties/containers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/suppliers/:id/edit",
    label: "Edit Supplier",
    parent: "/properties/suppliers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/suppliers/:supplierId/proformas",
    label: "Supplier Proformas",
    parent: "/properties/suppliers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/purchase-orders/:id/edit",
    label: "Edit Purchase Order",
    parent: "/properties/containers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/master-data",
    label: "Create Master Data",
    parent: "/properties/suppliers",
    capability: "workspace",
    navigation: "hidden",
  },

  {
    path: "/properties/rentals?tab=shops",
    label: "Shops",
    parent: "/properties/rentals",
    capability: "workspace",
    navigation: "tab",
  },
  {
    path: "/properties/rentals?tab=payments",
    label: "Payments",
    parent: "/properties/rentals",
    capability: "workspace",
    navigation: "tab",
  },
  {
    path: "/properties/container-trading",
    label: "Container Trading",
    parent: "/properties/po-import",
    capability: "trading",
    navigation: "hidden",
  },
  // Retired standalone pages are hidden but remain permission-scoped deep
  // links. The route layer redirects them to the canonical container/voucher.
  {
    path: "/properties/linked-trades",
    label: "Linked POs & Freight",
    parent: "/properties/containers",
    capability: "trading",
    navigation: "hidden",
  },
  {
    path: "/properties/intercompany-payments",
    label: "Intercompany Payments & Credits",
    parent: "/properties/vouchers?tab=payment",
    capability: "trading",
    navigation: "hidden",
  },
  {
    path: "/properties/intercompany-lifecycle",
    label: "Receiving & Cancellation",
    parent: "/properties/containers",
    capability: "trading",
    navigation: "hidden",
  },
  { path: "/properties/accounts", label: "Accounts", parent: null, capability: "workspace", navigation: "pinned" },
  { path: "/properties/vouchers", label: "Vouchers", parent: null, capability: "workspace", navigation: "pinned" },
  { path: "/properties/analytics", label: "Analytics", parent: null, capability: "workspace", navigation: "pinned" },
  {
    path: "/properties/help-training",
    label: "Help & Training",
    parent: null,
    capability: "workspace",
    navigation: "footer",
  },
  { path: "/properties/my-settings", label: "My Settings", parent: null, capability: "personal", navigation: "footer" },
  { path: "/properties/settings", label: "Settings", parent: null, capability: "admin", navigation: "footer" },
  {
    path: "/properties/transfer",
    label: "Cash Transfer",
    parent: "/properties/rentals",
    capability: "developer",
    navigation: "tool",
  },
  ...[
    "toolbox",
    "open-items",
    "cash-bank",
    "monetary-fx",
    "rentals",
    "consolidation",
    "history",
    "statements",
    "fiscal-review",
    "dashboard",
    "rollout",
  ].map((name) => ({
    path: `/properties/accounting/${name}`,
    label: name,
    parent: "/properties/accounts",
    capability: "developer" as const,
    navigation: "tool" as const,
  })),
  ...[
    "net-position-details",
    "deleted-items",
    "orphaned-records",
    "chatbot-settings",
    "import-cycle-diagnostics",
    "inventory-repair",
    "company-data-reset",
    "balance-repair",
  ].map((name) => ({
    path: `/properties/${name}`,
    label: name,
    parent: "/properties/settings",
    capability: "admin" as const,
    navigation: "hidden" as const,
  })),
  {
    path: "/properties/account-groups",
    label: "Account Groups",
    parent: "/properties/accounts",
    capability: "admin",
    navigation: "hidden",
  },
  {
    path: "/properties/create",
    label: "Create Property",
    parent: "/properties/rentals?tab=warehouses",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/vouchers/:id/edit",
    label: "Edit Voucher",
    parent: "/properties/vouchers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/voucher-detail/:voucherId",
    label: "Voucher Detail",
    parent: "/properties/vouchers",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/ledger-monthly/:accountId",
    label: "Account Ledger",
    parent: "/properties/accounts",
    capability: "workspace",
    navigation: "hidden",
  },
  {
    path: "/properties/ledger-vouchers/:accountId/:year/:month",
    label: "Ledger Vouchers",
    parent: "/properties/ledger-monthly/:accountId",
    capability: "workspace",
    navigation: "hidden",
  },
];
