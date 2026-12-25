import { Link } from "wouter";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import { isOfflineContainersRoute } from "@/pages/containers/savedContainers";
import { OfflineLocationDirectory } from "@/pages/location-inventory/OfflineLocationDirectory";
import { isOfflineLocationDirectoryRoute } from "@/pages/location-inventory/savedLocationDirectory";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import { OfflineStockTransferHistory } from "@/pages/OfflineStockTransferHistory";
import { OfflineVoucherList } from "@/pages/OfflineVoucherList";
import { OfflineStockItems } from "@/pages/stockitems/OfflineStockItems";
import { isOfflineStockItemsRoute } from "@/pages/stockitems/savedStockItems";
import { OfflineStockQuery } from "@/pages/stock-query/OfflineStockQuery";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";
import { OfflinePOSCustomers } from "@/pages/pos/OfflinePOSCustomers";
import { OfflinePOSDaybook } from "@/pages/pos/OfflinePOSDaybook";
import { OfflinePosPriceList } from "@/pages/OfflinePosPriceList";
import { OfflineStockInSalesSummary } from "@/pages/OfflineStockInSalesSummary";
import { OfflineItemMarketAnalysis } from "@/pages/OfflineItemMarketAnalysis";
import {
  OfflineOpeningStockDetail,
  OfflineOpeningStockSummary,
  parseOfflineOpeningStockDetailRoute,
} from "@/pages/OfflineOpeningStock";
import { isOfflineStockQueryRoute } from "@/pages/stock-query/savedStockQuery";
import {
  type RouteMatch,
  type RouteContext,
  stockAndFinancialRoutes,
  ledgerAndSalesRoutes,
  workspaceReadProps,
} from "./savedWorkspaceReports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

function directoryRoutes({ path, queryString, workspace, now }: RouteContext): RouteMatch[] {
  const daybook = path === "/daybook" && !queryString;
  const containers = isOfflineContainersRoute(path, queryString);
  const locationDirectory = isOfflineLocationDirectoryRoute(path, queryString);
  const accountsUnavailable = path === "/accounts";
  const partiesUnavailable = path === "/parties";
  const vouchersUnavailable = path === "/vouchers";
  return [
    {
      name: "daybook",
      active: Boolean(daybook),
      showNavigation: true,
      render: () =>
        daybook ? <OfflineDaybook key={workspace.ticket.key} {...workspaceReadProps(workspace, now)} /> : null,
    },
    {
      name: "containers",
      active: Boolean(containers),
      showNavigation: true,
      render: () =>
        containers ? <OfflineContainers key={workspace.ticket.key} {...workspaceReadProps(workspace, now)} /> : null,
    },
    {
      name: "locationDirectory",
      active: Boolean(locationDirectory),
      showNavigation: true,
      render: () =>
        locationDirectory ? (
          <OfflineLocationDirectory key={workspace.ticket.key} {...workspaceReadProps(workspace, now)} />
        ) : null,
    },
    {
      name: "accountsUnavailable",
      active: Boolean(accountsUnavailable),
      showNavigation: true,
      render: () => (accountsUnavailable ? <OfflineAccountsDirectory {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "partiesUnavailable",
      active: Boolean(partiesUnavailable),
      showNavigation: true,
      render: () => (partiesUnavailable ? <OfflinePartiesDirectory {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "vouchersUnavailable",
      active: Boolean(vouchersUnavailable),
      showNavigation: true,
      render: () =>
        vouchersUnavailable ? <OfflineVoucherList reads={workspace.reads} now={Math.max(now, Date.now())} /> : null,
    },
  ];
}

function pointOfSaleAndInventoryRoutes({ path, queryString, workspace, now }: RouteContext): RouteMatch[] {
  const posCustomers = path === "/pos-customers" && !queryString;
  const posDaybook = path === "/pos-daybook";
  const posDaybookDate = posDaybook ? new URLSearchParams(queryString).get("date") : null;
  const posPriceList = (path === "/pos-price-list" || path === "/price-list") && !queryString;
  const stockInSalesParams = new URLSearchParams(queryString);
  const stockInSales =
    path === "/stock-in-sales-report" &&
    [...stockInSalesParams.keys()].every((key) =>
      ["startDate", "endDate", "grouping", "locationIds", "stockGroupIds", "search"].includes(key)
    );
  const itemMarket = path === "/item-market-analysis";
  const transferHistory = path === "/sales-tools" && new URLSearchParams(queryString).get("tab") === "transfers";
  const openingStock = path === "/opening-stock" && !queryString;
  const openingStockDetail = parseOfflineOpeningStockDetailRoute(path, queryString);
  return [
    {
      name: "posCustomers",
      active: Boolean(posCustomers),
      showNavigation: true,
      render: () => (posCustomers ? <OfflinePOSCustomers {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "posDaybook",
      active: Boolean(posDaybook),
      showNavigation: true,
      render: () =>
        posDaybook ? (
          <OfflinePOSDaybook {...workspaceReadProps(workspace, now)} requestedDate={posDaybookDate} />
        ) : null,
    },
    {
      name: "posPriceList",
      active: Boolean(posPriceList),
      showNavigation: true,
      render: () => (posPriceList ? <OfflinePosPriceList {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "stockInSales",
      active: Boolean(stockInSales),
      showNavigation: true,
      render: () => (stockInSales ? <OfflineStockInSalesSummary {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "itemMarket",
      active: Boolean(itemMarket),
      showNavigation: true,
      render: () => (itemMarket ? <OfflineItemMarketAnalysis {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "transferHistory",
      active: Boolean(transferHistory),
      showNavigation: true,
      render: () =>
        transferHistory ? (
          <OfflineStockTransferHistory reads={workspace.reads} now={Math.max(now, Date.now())} />
        ) : null,
    },
    {
      name: "openingStock",
      active: Boolean(openingStock),
      showNavigation: true,
      render: () => (openingStock ? <OfflineOpeningStockSummary {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "openingStockDetail",
      active: Boolean(openingStockDetail),
      showNavigation: true,
      render: () =>
        openingStockDetail ? (
          <OfflineOpeningStockDetail {...workspaceReadProps(workspace, now)} route={openingStockDetail} />
        ) : null,
    },
  ];
}

export function SavedWorkspaceRoutes({ context, fallback }: { context: RouteContext; fallback: React.ReactNode }) {
  const routes = [
    ...stockWorkspaceRoutes(context),
    ...directoryRoutes(context),
    ...stockAndFinancialRoutes(context),
    ...ledgerAndSalesRoutes(context),
    ...pointOfSaleAndInventoryRoutes(context),
  ];
  const active = new Set(routes.filter((route) => route.active).map((route) => route.name));
  const nav = routes.some((route) => route.active && route.showNavigation);
  return (
    <>
      {nav && <SavedWorkspaceNavigation active={active} />}
      {routes.find((route) => route.active)?.render() ?? fallback}
    </>
  );
}

const navigationLinks = [
  { href: "/stock?tab=query", label: "Stock Query", routes: ["stockQuery"] },
  { href: "/stock?tab=items", label: "Stock Items", routes: ["stockItems"] },
  { href: "/stock?tab=offload", label: "Offload Search", routes: ["offloadSearch"] },
  { href: "/daybook", label: "Daybook", routes: ["daybook"] },
  { href: "/containers", label: "Containers", routes: ["containers"] },
  { href: "/inventory?tab=by-location", label: "Inventory by Location", routes: ["locationDirectory"] },
  { href: "/inventory?tab=on-the-way&view=combined", label: "Combined Inventory", routes: ["combinedInventory"] },
  { href: "/accounts", label: "Accounts", routes: ["accountsUnavailable"] },
  { href: "/parties", label: "Parties", routes: ["partiesUnavailable"] },
  { href: "/pos-customers", label: "POS Customers", routes: ["posCustomers"] },
  { href: "/pos-daybook", label: "POS Daybook", routes: ["posDaybook"] },
  { href: "/pos-price-list", label: "Price List", routes: ["posPriceList"] },
  { href: "/stock-in-sales-report", label: "Stock & Sales", routes: ["stockInSales"] },
  { href: "/item-market-analysis", label: "Item Market", routes: ["itemMarket"] },
  { href: "/sales-tools?tab=transfers", label: "Transfer History", routes: ["transferHistory"] },
  { href: "/vouchers", label: "Vouchers", routes: ["vouchersUnavailable"] },
  { href: "/analytics", label: "Reports", routes: ["netProfit"] },
  { href: "/closing-stock-summary", label: "Closing Stock", routes: ["closingStock"] },
  { href: "/location-summary", label: "Location Summary", routes: ["locationSummary"] },
  { href: "/net-position-details", label: "Net Position", routes: ["netPosition"] },
  { href: "/opening-stock", label: "Opening Stock", routes: ["openingStock", "openingStockDetail"] },
];

function SavedWorkspaceNavigation({ active }: { active: ReadonlySet<string> }) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <nav aria-label={t("panels.offlineErpPages")} className="flex gap-4 text-sm">
      {navigationLinks.map(({ href, label, routes }) => (
        <Link key={href} href={href} aria-current={routes.some((route) => active.has(route)) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function stockWorkspaceRoutes({ path, queryString, workspace, now }: RouteContext): RouteMatch[] {
  const stockQuery = isOfflineStockQueryRoute(path, queryString);
  const stockItems = isOfflineStockItemsRoute(path, queryString);
  const offloadSearch =
    path === "/offload-item-search" || (path === "/stock" && new URLSearchParams(queryString).get("tab") === "offload");
  return [
    {
      name: "stockQuery",
      active: Boolean(stockQuery),
      showNavigation: true,
      render: () =>
        stockQuery ? (
          <OfflineStockQuery
            key={workspace.ticket.key}
            {...workspaceReadProps(workspace, now)}
            query={new URLSearchParams(queryString).get("q")?.trim() ?? ""}
          />
        ) : null,
    },
    {
      name: "stockItems",
      active: Boolean(stockItems),
      showNavigation: true,
      render: () =>
        stockItems ? <OfflineStockItems key={workspace.ticket.key} {...workspaceReadProps(workspace, now)} /> : null,
    },
    {
      name: "offloadSearch",
      active: Boolean(offloadSearch),
      showNavigation: true,
      render: () => (offloadSearch ? <OfflineOffloadItemSearch {...workspaceReadProps(workspace, now)} /> : null),
    },
  ];
}
