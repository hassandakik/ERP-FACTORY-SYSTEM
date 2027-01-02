import { isHiddenPage } from "@shared/hiddenPages";
import { FACTORY_SETTINGS_PAGES } from "@/app/factoryAccessRegistry";
import { FACTORY_TAB_REGISTRY } from "@shared/factoryPermissionCatalog";
import { FEATURE_KEYS, FEATURE_PAGE_INFO } from "@shared/schema";
import { settingsUsersText } from "@/i18n/catalog/settings-users";

export const ALL_FACTORY_PAGES = FACTORY_SETTINGS_PAGES.filter((page) => !isHiddenPage(page.route));
export const FACTORY_PAGE_GROUPS = Array.from(new Set(ALL_FACTORY_PAGES.map((p) => p.group)));
export const ALL_ERP_PAGES: { key: string; label: string; group: string }[] = FEATURE_KEYS.map((key) => ({
  key,
  label: FEATURE_PAGE_INFO[key].label,
  group: FEATURE_PAGE_INFO[key].group,
}));
export const ERP_PAGE_GROUPS = Array.from(new Set(ALL_ERP_PAGES.map((p) => p.group)));
export const ERP_COST_FIELDS = [
  {
    key: "sales_profit_cost",
    get label() {
      return settingsUsersText("settings-users.salesCostProfitColumns");
    },
  },
  {
    key: "hide_export_selling_price",
    get label() {
      return settingsUsersText("settings-users.hideSellingPricesIn");
    },
  },
  {
    key: "hide_export_cost_price",
    get label() {
      return settingsUsersText("settings-users.hideCostProductionPrices");
    },
  },
];

export const FACTORY_COST_FIELDS = [
  {
    key: "inventory_avg_rate",
    get label() {
      return settingsUsersText("settings-users.avgRateColumn");
    },
  },
  {
    key: "inventory_total_value",
    get label() {
      return settingsUsersText("settings-users.totalValueColumn");
    },
  },
  {
    key: "inventory_sell_price",
    get label() {
      return settingsUsersText("settings-users.sellPriceColumn");
    },
  },
  {
    key: "inventory_sell_value",
    get label() {
      return settingsUsersText("settings-users.sellValueColumn");
    },
  },
  {
    key: "bale_history_cost_per_kg",
    get label() {
      return settingsUsersText("settings-users.costKgColumn");
    },
  },
  {
    key: "bale_history_total_cost",
    get label() {
      return settingsUsersText("settings-users.totalCostColumn");
    },
  },
  {
    key: "bales_list_cost_per_kg",
    get label() {
      return settingsUsersText("settings-users.costKgColumn2");
    },
  },
  {
    key: "hide_proforma_price",
    get label() {
      return settingsUsersText("settings-users.priceBaleColumnProformas");
    },
  },
  {
    key: "hide_invoicing_proforma_col",
    get label() {
      return settingsUsersText("settings-users.proformaColumnInvoices");
    },
  },
  {
    key: "hide_invoicing_totals_usd",
    get label() {
      return settingsUsersText("settings-users.totalAmountsUsd");
    },
  },
  {
    key: "production_comparison_costing",
    get label() {
      return settingsUsersText("settings-users.productionComparisonCostingPro");
    },
  },
  {
    key: "production_report_costing",
    get label() {
      return settingsUsersText("settings-users.productionReportCostingProfit");
    },
  },
];

export const FACTORY_TABS = FACTORY_TAB_REGISTRY;
export const FACTORY_TAB_GROUPS = Array.from(new Set(FACTORY_TABS.map((t) => t.group)));
