// Extracted from ./CommandPalette.tsx to keep that module under the source-size cap.
import {
  Archive,
  ArrowLeftRight,
  BarChart3,
  Box,
  Calendar,
  FileText,
  LayoutDashboard,
  MessageSquare,
  PieChart,
  ShieldCheck,
  Tag,
  Truck,
  Users,
} from "lucide-react";
import { getAccountingToolLinks, getDeveloperMaintenanceLinks } from "@/lib/accountingToolboxNavigation";
import type { NavItem } from "@/components/sidebar/sidebarPrimitives";
import { panelsText, type PanelsMessageKey } from "@/i18n/catalog/panels";

interface CommandPaletteUser {
  username?: string | null;
  currentRole?: string | null;
  role?: string | null;
}

export interface CommandPaletteProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  isPOS?: boolean;
  hasErpAccess?: boolean;
  hasFactoryAccess?: boolean;
  hasPropertiesAccess?: boolean;
  isAdminOwner?: boolean;
  /** Disable the built-in shortcut when a shell owns first-open lazy loading. */
  hotkeyEnabled?: boolean;
  user?: CommandPaletteUser;
}

export interface PageEntry {
  label: string;
  description?: string;
  path: string;
  icon: React.ElementType;
  /**
   * The page is registered only in ErpRoutes, so under a factory-type company
   * the route guard redirects this unprefixed path to the factory default
   * before it can render — selecting it would silently navigate somewhere else.
   *
   * Several older admin entries share that condition and are not marked, which
   * is a pre-existing gap rather than a decision; marking is done as entries
   * are verified, so an unmarked entry means "not yet checked", never "checked
   * and fine".
   */
  erpShellOnly?: boolean;
}

/** Optional descriptions overlaid onto items derived from sidebar nav. */
const DESCRIPTION_KEYS: Record<string, PanelsMessageKey> = {
  "/": "panels.trackContainersAndShipments",
  "/financial-overview": "panels.dashboardWithKeyFinancialMetrics",
  "/containers": "panels.manageAllContainers",
  "/location-inventory": "panels.stockLevelsByLocation",
  "/stock-otw": "panels.onTheWayStockTracking",
  "/stock-items": "panels.manageAllStockItems",
  "/stock-query": "panels.searchAndQueryStock",
  "/accounts": "panels.chartOfAccountsAndLedgers",
  "/suppliers": "panels.supplierManagement",
  "/customers": "panels.customerAccounts",
  "/vouchers": "panels.paymentReceiptAndJournalVouchers",
  "/daybook": "panels.dailyTransactionLog",
  "/payroll": "panels.employeePayrollManagement",
  "/pos": "panels.pointOfSalePage",
  "/pos-daybook": "panels.pointOfSaleDailyLog",
  "/sales-report": "panels.salesAnalyticsAndReports",
  "/analytics": "panels.businessAnalytics",
  "/chat": "panels.internalMessaging",
  "/factory/dashboard": "panels.intelligenceOverview",
  "/factory/stock-entry": "panels.enterBaleStock",
  "/factory/bales-hub": "panels.manageAllBales",
  "/factory/raw-materials": "panels.rawMaterialInventory",
  "/factory/parties": "panels.factoryCustomersAndSuppliers",
  "/factory/sales/loadings": "panels.containerLoadingManagement",
  "/factory/invoicing": "panels.proformasPendingAndFinalizedInvoices",
  "/factory/payroll-hub": "panels.workersAndEmployeesPayroll",
  "/factory/vouchers": "panels.accountingVouchers",
  "/factory/accounts": "panels.chartOfAccounts",
  "/factory/daybook": "panels.dailyTransactionLog",
  "/factory/location-inventory": "panels.stockLevelsByLocation",
  "/factory/containers-hub": "panels.factoryContainersAndStockOn",
  "/factory/intelligence/dashboard": "panels.kpisAndInsights",
  "/factory/intelligence/kpis": "panels.keyPerformanceIndicators",
  "/factory/intelligence/supplier-hub": "panels.supplierReportsStatementsAndScores",
  "/factory/intelligence/financial-hub": "panels.netProfitNetPositionCash",
  "/factory/intelligence/production-hub": "panels.productionSummaryWasteTrackingAnd",
  "/factory/bale-products": "panels.finishedBaleProducts",
  "/factory/bale-relabeling": "panels.relabelAndReassignBales",
  "/properties/rentals": "panels.propertiesWarehousesRentedOut",
  "/properties/rentals?tab=shops": "panels.shopsRentedOut",
  "/properties/rentals?tab=payments": "panels.rentalPaymentsLog",
  "/properties/transfer": "panels.cashTransferBetweenProperties",
  "/properties/accounts": "panels.chartOfAccounts",
  "/properties/vouchers": "panels.accountingVouchers",
};

export function pageDescription(path: string): string | undefined {
  const key = DESCRIPTION_KEYS[path];
  return key && panelsText(key);
}

/** Extra entries that aren't part of any nav section but should appear in the palette. */
export const ERP_EXTRAS: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.containerDashboard");
    },
    get description() {
      return pageDescription("/");
    },
    path: "/",
    icon: LayoutDashboard,
  },
  {
    get label() {
      return panelsText("panels.financialOverview");
    },
    get description() {
      return pageDescription("/financial-overview");
    },
    path: "/financial-overview",
    icon: LayoutDashboard,
  },
  {
    get label() {
      return panelsText("panels.chat");
    },
    get description() {
      return panelsText("panels.internalMessaging");
    },
    path: "/chat",
    icon: MessageSquare,
  },
];

/** ERP hub tab entries — each tab inside a hub page gets its own searchable entry. */
export const ERP_HUB_TABS: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.stockTransfers");
    },
    get description() {
      return panelsText("panels.transferStockBetweenLocations");
    },
    path: "/sales-tools?tab=transfers",
    icon: ArrowLeftRight,
  },
  {
    get label() {
      return panelsText("panels.priceList");
    },
    get description() {
      return panelsText("panels.productPriceList");
    },
    path: "/sales-tools?tab=pricelist",
    icon: Tag,
  },
  {
    get label() {
      return panelsText("panels.suppliers");
    },
    get description() {
      return panelsText("panels.supplierManagement");
    },
    path: "/parties?tab=suppliers",
    icon: Truck,
  },
  {
    get label() {
      return panelsText("panels.customers");
    },
    get description() {
      return panelsText("panels.customerAccounts");
    },
    path: "/parties?tab=customers",
    icon: Users,
  },
];

/** Keep relocated tools directly searchable even when their sidebar shortcuts collapse into parent hubs. */
export const ERP_CONTEXT_ITEMS: NavItem[] = [
  {
    get title() {
      return panelsText("panels.stock");
    },
    url: "/stock",
    icon: Box,
  },
  {
    get title() {
      return panelsText("panels.optionalVouchers");
    },
    url: "/optional-vouchers",
    icon: FileText,
  },
  {
    get title() {
      return panelsText("panels.supplierProfitCheck");
    },
    url: "/supplier-profit-check",
    icon: PieChart,
  },
  {
    get title() {
      return panelsText("panels.posItemReplacement");
    },
    url: "/pos-item-replacement",
    icon: Archive,
  },
  {
    get title() {
      return panelsText("panels.stockSalesReport");
    },
    url: "/stock-in-sales-report",
    icon: BarChart3,
  },
  {
    get title() {
      return panelsText("panels.stockSummaryProfitability");
    },
    url: "/stock-summary-profitability",
    icon: BarChart3,
  },
  {
    get title() {
      return panelsText("panels.marketPriceAnalysis");
    },
    url: "/item-market-analysis",
    icon: BarChart3,
  },
];

// Keep every original developer accounting destination searchable after collapsing the sidebar.
export const ERP_ACCOUNTING_CONTEXT_ITEMS: NavItem[] = getAccountingToolLinks("erp").map((item) => ({
  title: item.label,
  url: item.path,
  icon: ShieldCheck,
}));

export const FACTORY_ACCOUNTING_CONTEXT: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.factoryAccountingToolbox");
    },
    get description() {
      return panelsText("panels.accountingAuditAndMaintenance");
    },
    path: "/factory/accounting/toolbox",
    icon: ShieldCheck,
  },
  ...getAccountingToolLinks("factory").map((item) => ({
    label: item.label,
    description: item.description,
    path: item.path,
    icon: ShieldCheck,
  })),
];

export const PROPERTIES_ACCOUNTING_CONTEXT: PageEntry[] = getAccountingToolLinks("properties").map((item) => ({
  label: item.label,
  description: item.description,
  path: item.path,
  icon: ShieldCheck,
}));

export const FACTORY_MAINTENANCE_CONTEXT: PageEntry[] = getDeveloperMaintenanceLinks("factory").map((item) => ({
  label: item.label,
  description: item.description,
  path: item.path,
  icon: ShieldCheck,
}));

export const PROPERTIES_MAINTENANCE_CONTEXT: PageEntry[] = getDeveloperMaintenanceLinks("properties").map((item) => ({
  label: item.label,
  description: item.description,
  path: item.path,
  icon: ShieldCheck,
}));

/** Factory routes that aren't in FACTORY_NAV_SECTIONS but were historically in the palette. */
export const FACTORY_EXTRAS_ALWAYS: PageEntry[] = [
  // Daybook is pinned, so it is excluded from FACTORY_NAV_SECTIONS; retain search access.
  {
    get label() {
      return panelsText("panels.factoryDaybook");
    },
    get description() {
      return pageDescription("/factory/daybook");
    },
    path: "/factory/daybook",
    icon: Calendar,
  },
  {
    get label() {
      return panelsText("panels.factoryChat");
    },
    get description() {
      return panelsText("panels.internalMessaging");
    },
    path: "/factory/chat",
    icon: MessageSquare,
  },
  {
    get label() {
      return panelsText("panels.baleRelabeling");
    },
    get description() {
      return pageDescription("/factory/bale-relabeling");
    },
    path: "/factory/bale-relabeling",
    icon: Archive,
  },
];

/** Factory destinations whose standalone sidebar links are now contextual or pinned. */
export const FACTORY_CONTEXT_SEARCH: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.factoryOverview");
    },
    path: "/factory/production-report",
    icon: BarChart3,
  },
  {
    get label() {
      return panelsText("panels.factoryAgentLedger");
    },
    path: "/factory/agents",
    icon: Users,
  },
  {
    get label() {
      return panelsText("panels.factoryAccounts");
    },
    path: "/factory/accounts",
    icon: PieChart,
  },
  {
    get label() {
      return panelsText("panels.factoryVouchers");
    },
    path: "/factory/vouchers",
    icon: FileText,
  },
  {
    get label() {
      return panelsText("panels.factoryContacts");
    },
    path: "/factory/contacts",
    icon: Users,
  },
  {
    get label() {
      return panelsText("panels.factoryStockAllocation");
    },
    path: "/factory/stock-allocation-v5",
    icon: Box,
  },
  {
    get label() {
      return panelsText("panels.factorySheetsSacks");
    },
    path: "/factory/sheets-sacks",
    icon: Box,
  },
  {
    get label() {
      return panelsText("panels.factoryCostCenters");
    },
    path: "/factory/cost-centers",
    icon: PieChart,
  },
];
