import { BarChart3 } from "lucide-react";
import type { NavItem } from "@/components/sidebar/sidebarPrimitives";
import { panelsText } from "@/i18n/catalog/panels";

/** The stock and sales reports the search finds in an ERP company. */
export const ERP_STOCK_REPORT_ITEMS: NavItem[] = [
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
