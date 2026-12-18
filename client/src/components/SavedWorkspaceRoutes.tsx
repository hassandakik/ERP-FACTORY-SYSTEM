import type { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { Link } from "wouter";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import { isOfflineContainersRoute } from "@/pages/containers/savedContainers";
import { OfflineLocationDirectory } from "@/pages/location-inventory/OfflineLocationDirectory";
import { isOfflineLocationDirectoryRoute } from "@/pages/location-inventory/savedLocationDirectory";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import { OfflineClosingStockSummary } from "@/pages/OfflineClosingStockSummary";
import { OfflineClosingStockDetail, parseOfflineClosingStockDetailRoute } from "@/pages/OfflineClosingStockDetail";
import { OfflineLocationStockSummary } from "@/pages/OfflineLocationStockSummary";
import { OfflineNetPositionSummary } from "@/pages/OfflineNetPositionSummary";
import { OfflineNetProfitStatement } from "@/pages/OfflineNetProfitStatement";
import { OfflineSupplierProfit } from "@/pages/OfflineSupplierProfit";
import { OfflineSalesComparison } from "@/pages/OfflineSalesComparison";
import { OfflineStockTransferHistory } from "@/pages/OfflineStockTransferHistory";
import { OfflineVoucherList } from "@/pages/OfflineVoucherList";
import { OfflineLedgerMonthlySummary, parseOfflineLedgerMonthlyRoute } from "@/pages/OfflineLedgerMonthlySummary";
import {
  OfflineLocationStockMovements,
  parseOfflineLocationStockMovementRoute,
} from "@/pages/OfflineLocationStockMovements";
import { OfflineStockItems } from "@/pages/stockitems/OfflineStockItems";
import { isOfflineStockItemsRoute } from "@/pages/stockitems/savedStockItems";
import { OfflineStockQuery } from "@/pages/stock-query/OfflineStockQuery";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";
import { OfflineLedgerPeriodSummary, parseOfflineLedgerPeriodRoute } from "@/pages/OfflineLedgerPeriodSummary";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";
import { OfflinePOSCustomers } from "@/pages/pos/OfflinePOSCustomers";
import { OfflinePOSDaybook } from "@/pages/pos/OfflinePOSDaybook";
import { OfflinePosPriceList } from "@/pages/OfflinePosPriceList";
import { OfflineStockInSalesSummary } from "@/pages/OfflineStockInSalesSummary";
import { OfflineSalesDetail } from "@/pages/OfflineSalesDetail";
import { OfflineCombinedInventory } from "@/pages/OfflineCombinedInventory";
import { OfflineItemMarketAnalysis } from "@/pages/OfflineItemMarketAnalysis";
import {
  OfflineOpeningStockDetail,
  OfflineOpeningStockSummary,
  parseOfflineOpeningStockDetailRoute,
} from "@/pages/OfflineOpeningStock";
import { isOfflineStockQueryRoute } from "@/pages/stock-query/savedStockQuery";

type Workspace = NonNullable<ReturnType<typeof useOfflineWorkspaceSession>["workspace"]>;
type RouteMatch = { name: string; active: boolean; showNavigation: boolean; render: () => React.ReactNode };
type RouteContext = { path: string; queryString: string; workspace: Workspace; now: number };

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

function stockAndFinancialRoutes({ path, queryString, workspace, now }: RouteContext): RouteMatch[] {
  const closingStock = path === "/closing-stock-summary";
  const closingStockDetail = parseOfflineClosingStockDetailRoute(path, queryString);
  const locationSummary = path === "/location-summary";
  const combinedInventory =
    path === "/inventory" &&
    new URLSearchParams(queryString).get("tab") === "on-the-way" &&
    new URLSearchParams(queryString).get("view") === "combined";
  const netPosition = path === "/net-position-details";
  const netProfit = path === "/net-profit-report" || path === "/analytics";
  const supplierProfit = path === "/supplier-profit-reconciliation";
  return [
    {
      name: "closingStock",
      active: Boolean(closingStock),
      showNavigation: true,
      render: () => (closingStock ? <OfflineClosingStockSummary {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "closingStockDetail",
      active: Boolean(closingStockDetail),
      showNavigation: true,
      render: () =>
        closingStockDetail ? (
          <OfflineClosingStockDetail
            {...workspaceReadProps(workspace, now)}
            groupId={closingStockDetail.groupId}
            requestedName={closingStockDetail.requestedName}
          />
        ) : null,
    },
    {
      name: "locationSummary",
      active: Boolean(locationSummary),
      showNavigation: true,
      render: () => (locationSummary ? <OfflineLocationStockSummary {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "combinedInventory",
      active: Boolean(combinedInventory),
      showNavigation: true,
      render: () => (combinedInventory ? <OfflineCombinedInventory {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "netPosition",
      active: Boolean(netPosition),
      showNavigation: true,
      render: () => (netPosition ? <OfflineNetPositionSummary {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "netProfit",
      active: Boolean(netProfit),
      showNavigation: false,
      render: () => (netProfit ? <OfflineNetProfitStatement {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "supplierProfit",
      active: Boolean(supplierProfit),
      showNavigation: false,
      render: () => (supplierProfit ? <OfflineSupplierProfit {...workspaceReadProps(workspace, now)} /> : null),
    },
  ];
}

function ledgerAndSalesRoutes({ path, queryString, workspace, now }: RouteContext): RouteMatch[] {
  const salesComparison = path === "/sales-report/comparison";
  const locationMovements = parseOfflineLocationStockMovementRoute(path, queryString);
  const ledgerMonthly = parseOfflineLedgerMonthlyRoute(path, queryString);
  const salesSummary = path === "/sales-report" && !queryString;
  const salesDetail = path === "/sales-report/detail";
  const ledgerPeriod = parseOfflineLedgerPeriodRoute(path, queryString);
  return [
    {
      name: "salesComparison",
      active: Boolean(salesComparison),
      showNavigation: true,
      render: () =>
        salesComparison ? <OfflineSalesComparison reads={workspace.reads} now={Math.max(now, Date.now())} /> : null,
    },
    {
      name: "locationMovements",
      active: Boolean(locationMovements),
      showNavigation: true,
      render: () =>
        locationMovements ? (
          <OfflineLocationStockMovements {...workspaceReadProps(workspace, now)} route={locationMovements} />
        ) : null,
    },
    {
      name: "ledgerMonthly",
      active: Boolean(ledgerMonthly),
      showNavigation: true,
      render: () =>
        ledgerMonthly ? (
          <OfflineLedgerMonthlySummary {...workspaceReadProps(workspace, now)} accountId={ledgerMonthly} />
        ) : null,
    },
    {
      name: "salesSummary",
      active: Boolean(salesSummary),
      showNavigation: true,
      render: () => (salesSummary ? <OfflineSalesSummary {...workspaceReadProps(workspace, now)} /> : null),
    },
    {
      name: "salesDetail",
      active: Boolean(salesDetail),
      showNavigation: false,
      render: () =>
        salesDetail ? <OfflineSalesDetail {...workspaceReadProps(workspace, now)} query={queryString} /> : null,
    },
    {
      name: "ledgerPeriod",
      active: Boolean(ledgerPeriod),
      showNavigation: true,
      render: () =>
        ledgerPeriod ? (
          <OfflineLedgerPeriodSummary {...workspaceReadProps(workspace, now)} route={ledgerPeriod} />
        ) : null,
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
  return (
    <nav aria-label="Offline ERP pages" className="flex gap-4 text-sm">
      {navigationLinks.map(({ href, label, routes }) => (
        <Link key={href} href={href} aria-current={routes.some((route) => active.has(route)) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function workspaceReadProps(workspace: Workspace, now: number) {
  return { companyId: workspace.ticket.companyId, reads: workspace.reads, now: Math.max(now, Date.now()) };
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
