import { Link } from "wouter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog, panelsText } from "@/i18n/catalog/panels";
import { isHiddenPage } from "@shared/hiddenPages";

const navigationLinks = [
  {
    href: "/stock?tab=query",
    get label() {
      return panelsText("panels.stockQuery");
    },
    routes: ["stockQuery"],
  },
  {
    href: "/stock?tab=items",
    get label() {
      return panelsText("panels.stockItems");
    },
    routes: ["stockItems"],
  },
  {
    href: "/stock?tab=offload",
    get label() {
      return panelsText("panels.offloadSearch");
    },
    routes: ["offloadSearch"],
  },
  {
    href: "/daybook",
    get label() {
      return panelsText("panels.daybook");
    },
    routes: ["daybook"],
  },
  {
    href: "/containers",
    get label() {
      return panelsText("panels.containers");
    },
    routes: ["containers"],
  },
  {
    href: "/inventory?tab=by-location",
    get label() {
      return panelsText("panels.inventoryByLocation");
    },
    routes: ["locationDirectory"],
  },
  {
    href: "/inventory?tab=on-the-way&view=combined",
    get label() {
      return panelsText("panels.combinedInventory");
    },
    routes: ["combinedInventory"],
  },
  {
    href: "/accounts",
    get label() {
      return panelsText("panels.accounts");
    },
    routes: ["accountsUnavailable"],
  },
  {
    href: "/parties",
    get label() {
      return panelsText("panels.parties");
    },
    routes: ["partiesUnavailable"],
  },
  {
    href: "/pos-customers",
    get label() {
      return panelsText("panels.posCustomers");
    },
    routes: ["posCustomers"],
  },
  {
    href: "/pos-daybook",
    get label() {
      return panelsText("panels.posDaybook");
    },
    routes: ["posDaybook"],
  },
  {
    href: "/pos-price-list",
    get label() {
      return panelsText("panels.priceList");
    },
    routes: ["posPriceList"],
  },
  {
    href: "/stock-in-sales-report",
    get label() {
      return panelsText("panels.stockSales");
    },
    routes: ["stockInSales"],
  },
  {
    href: "/item-market-analysis",
    get label() {
      return panelsText("panels.itemMarket");
    },
    routes: ["itemMarket"],
  },
  {
    href: "/sales-tools?tab=transfers",
    get label() {
      return panelsText("panels.transferHistory");
    },
    routes: ["transferHistory"],
  },
  {
    href: "/vouchers",
    get label() {
      return panelsText("panels.vouchers");
    },
    routes: ["vouchersUnavailable"],
  },
  {
    href: "/analytics",
    get label() {
      return panelsText("panels.reports");
    },
    routes: ["netProfit"],
  },
  {
    href: "/closing-stock-summary",
    get label() {
      return panelsText("panels.closingStock");
    },
    routes: ["closingStock"],
  },
  {
    href: "/location-summary",
    get label() {
      return panelsText("panels.locationSummary");
    },
    routes: ["locationSummary"],
  },
  {
    href: "/net-position-details",
    get label() {
      return panelsText("panels.netPosition");
    },
    routes: ["netPosition"],
  },
  {
    href: "/opening-stock",
    get label() {
      return panelsText("panels.openingStock");
    },
    routes: ["openingStock", "openingStockDetail"],
  },
];

/** Links between the pages saved for offline reading. */
export function SavedWorkspaceNavigation({ active }: { active: ReadonlySet<string> }) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <nav aria-label={t("panels.offlineErpPages")} className="flex gap-4 text-sm">
      {navigationLinks
        .filter(({ href }) => !isHiddenPage(href))
        .map(({ href, label, routes }) => (
          <Link key={href} href={href} aria-current={routes.some((route) => active.has(route)) ? "page" : undefined}>
            {label}
          </Link>
        ))}
    </nav>
  );
}
