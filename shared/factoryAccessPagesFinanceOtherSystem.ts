// Extracted from ./factoryAccessPagesFinanceOther.ts to keep that module under the source-size cap.
/** Canonical Factory pages: system and utility screens, appended after the finance and other pages. */
import type { FactoryPageDefinition } from "./factoryAccessRegistry";

export const FACTORY_FINANCE_OTHER_SYSTEM_PAGES: readonly FactoryPageDefinition[] = [
  // System / utility pages
  // Registered separately from Accounts: the Toolbox route is Developer-only
  // and must be classified before the generic Factory route guard runs.
  {
    key: "factory/accounting/toolbox",
    label: "Accounting Toolbox",
    group: "Finance",
    route: "/factory/accounting/toolbox",
    settingsVisible: false,
    accessLevel: "developer",
  },
  // Developer-only canonical destination for the legacy Balance Repair screen.
  // Factory companies redirect unprefixed routes away; use a scoped route here.
  {
    key: "factory/balance-repair",
    label: "Balance Repair",
    group: "Finance",
    route: "/factory/balance-repair",
    settingsVisible: false,
    accessLevel: "developer",
  },
  {
    key: "factory/net-position-details",
    label: "Net Position Details",
    group: "Finance",
    route: "/factory/net-position-details",
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/conflicts",
    label: "Conflicts",
    group: "Other",
    route: "/factory/conflicts",
    landing: true,
  },
  {
    key: "factory/settings",
    label: "Settings",
    group: "Other",
    route: "/factory/settings",
    aliases: ["/factory/users", "/factory/customer-logos", "/factory/label-banners"],
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/spreadsheet",
    label: "Spreadsheet",
    group: "Other",
    route: "/factory/spreadsheet",
    settingsVisible: false,
    accessLevel: "developer",
  },
  {
    key: "factory/chat",
    label: "Chat",
    group: "Other",
    route: "/factory/chat",
    settingsVisible: false,
    accessLevel: "developer",
  },
  // Compatibility-only entry: old developer-only preview bookmarks now render
  // the real Location Inventory page; keep role access unchanged.
  {
    key: "factory/location-inventory-mockup",
    label: "Location Inventory Mockup",
    group: "Other",
    route: "/factory/location-inventory-mockup",
    settingsVisible: false,
    accessLevel: "developer",
  },
  {
    key: "factory/account-groups",
    label: "Account Groups",
    group: "Other",
    route: "/factory/account-groups",
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/deleted-items",
    label: "Deleted Items",
    group: "Other",
    route: "/factory/deleted-items",
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/orphaned-records",
    label: "Orphaned Records",
    group: "Other",
    route: "/factory/orphaned-records",
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/chatbot-settings",
    label: "Chatbot Settings",
    group: "Other",
    route: "/factory/chatbot-settings",
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/import-cycle-diagnostics",
    label: "Import Cycle Diagnostics",
    group: "Other",
    route: "/factory/import-cycle-diagnostics",
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/inventory-repair",
    label: "Inventory Repair",
    group: "Other",
    route: "/factory/inventory-repair",
    settingsVisible: false,
    accessLevel: "admin",
  },
  {
    key: "factory/company-data-reset",
    label: "Company Data Reset",
    group: "Other",
    route: "/factory/company-data-reset",
    settingsVisible: false,
    accessLevel: "admin",
  },
] as const;
