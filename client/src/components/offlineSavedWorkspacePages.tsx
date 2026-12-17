import type { ReactNode } from "react";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import { isOfflineContainersRoute } from "@/pages/containers/savedContainers";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";
import { OfflineLocationDirectory } from "@/pages/location-inventory/OfflineLocationDirectory";
import { isOfflineLocationDirectoryRoute } from "@/pages/location-inventory/savedLocationDirectory";
import { OfflineClosingStockDetail, parseOfflineClosingStockDetailRoute } from "@/pages/OfflineClosingStockDetail";
import { OfflineClosingStockSummary } from "@/pages/OfflineClosingStockSummary";
import { OfflineCombinedInventory } from "@/pages/OfflineCombinedInventory";
import { OfflineItemMarketAnalysis } from "@/pages/OfflineItemMarketAnalysis";
import { OfflineLedgerMonthlySummary, parseOfflineLedgerMonthlyRoute } from "@/pages/OfflineLedgerMonthlySummary";
import { OfflineLedgerPeriodSummary, parseOfflineLedgerPeriodRoute } from "@/pages/OfflineLedgerPeriodSummary";
import { OfflineLocationStockSummary } from "@/pages/OfflineLocationStockSummary";
import {
  OfflineLocationStockMovements,
  parseOfflineLocationStockMovementRoute,
} from "@/pages/OfflineLocationStockMovements";
import { OfflineNetPositionSummary } from "@/pages/OfflineNetPositionSummary";
import { OfflineNetProfitStatement } from "@/pages/OfflineNetProfitStatement";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";
import {
  OfflineOpeningStockDetail,
  OfflineOpeningStockSummary,
  parseOfflineOpeningStockDetailRoute,
} from "@/pages/OfflineOpeningStock";
import { OfflinePosPriceList } from "@/pages/OfflinePosPriceList";
import { OfflineSalesComparison } from "@/pages/OfflineSalesComparison";
import { OfflineSalesDetail } from "@/pages/OfflineSalesDetail";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";
import { OfflineStockInSalesSummary } from "@/pages/OfflineStockInSalesSummary";
import { OfflineStockTransferHistory } from "@/pages/OfflineStockTransferHistory";
import { OfflineSupplierProfit } from "@/pages/OfflineSupplierProfit";
import { OfflineVoucherList } from "@/pages/OfflineVoucherList";
import { OfflinePOSCustomers } from "@/pages/pos/OfflinePOSCustomers";
import { OfflinePOSDaybook } from "@/pages/pos/OfflinePOSDaybook";
import { OfflineStockQuery } from "@/pages/stock-query/OfflineStockQuery";
import { isOfflineStockQueryRoute } from "@/pages/stock-query/savedStockQuery";
import { OfflineStockItems } from "@/pages/stockitems/OfflineStockItems";
import { isOfflineStockItemsRoute } from "@/pages/stockitems/savedStockItems";
import type { Workspace } from "./offlineSavedWorkspaceData";

/** What a saved ERP page needs to render inside the offline workspace. */
export interface OfflinePageContext {
  workspace: Workspace;
  now: number;
  queryString: string;
}

type Render = (context: OfflinePageContext) => ReactNode;

export type OfflinePageKind =
  | "stockQuery"
  | "stockItems"
  | "offloadSearch"
  | "daybook"
  | "containers"
  | "locationDirectory"
  | "accounts"
  | "parties"
  | "vouchers"
  | "closingStock"
  | "closingStockDetail"
  | "locationSummary"
  | "combinedInventory"
  | "netPosition"
  | "netProfit"
  | "supplierProfit"
  | "salesComparison"
  | "locationMovements"
  | "ledgerMonthly"
  | "salesSummary"
  | "salesDetail"
  | "ledgerPeriod"
  | "posCustomers"
  | "posDaybook"
  | "posPriceList"
  | "stockInSales"
  | "itemMarket"
  | "transferHistory"
  | "openingStock"
  | "openingStockDetail";

/** A saved ERP page opened at its ordinary URL. */
export interface OfflinePageRoute {
  kind: OfflinePageKind;
  /** Whether the offline page links are shown above it. */
  nav: boolean;
  render: Render;
}

interface PageEntry {
  kind: OfflinePageKind;
  nav: boolean;
  /** The page's renderer when the URL opens it, otherwise null. */
  resolve: (path: string, queryString: string) => Render | null;
}

/** A page opened by a URL test that yields route details (a truthy value) the renderer uses. */
function routed<T>(
  kind: OfflinePageKind,
  parse: (path: string, queryString: string) => T | null | false,
  render: (context: OfflinePageContext, route: T) => ReactNode,
  nav = true
): PageEntry {
  return {
    kind,
    nav,
    resolve: (path, queryString) => {
      const route = parse(path, queryString);
      return route ? (context) => render(context, route) : null;
    },
  };
}

/** A page opened by a plain URL test. */
const page = (
  kind: OfflinePageKind,
  matches: (path: string, queryString: string) => boolean,
  render: Render,
  nav = true
) => routed(kind, matches, (context) => render(context), nav);

const tab = (queryString: string) => new URLSearchParams(queryString).get("tab");

/** The common props of a saved page: its company, the saved reads and the viewer clock. */
const saved = ({ workspace, now }: OfflinePageContext) => ({
  companyId: workspace.ticket.companyId,
  reads: workspace.reads,
  now: Math.max(now, Date.now()),
});

/** Saved reads and the viewer clock, for pages that are not scoped by company id. */
const savedReads = ({ workspace, now }: OfflinePageContext) => ({
  reads: workspace.reads,
  now: Math.max(now, Date.now()),
});

const STOCK_IN_SALES_PARAMS = ["startDate", "endDate", "grouping", "locationIds", "stockGroupIds", "search"];

const isCombinedInventory = (path: string, queryString: string) =>
  path === "/inventory" &&
  new URLSearchParams(queryString).get("tab") === "on-the-way" &&
  new URLSearchParams(queryString).get("view") === "combined";

const isStockInSales = (path: string, queryString: string) =>
  path === "/stock-in-sales-report" &&
  [...new URLSearchParams(queryString).keys()].every((key) => STOCK_IN_SALES_PARAMS.includes(key));

/** Saved pages in the order the workspace checks them; the first page the URL opens is shown. */
const PAGES: readonly PageEntry[] = [
  page("stockQuery", isOfflineStockQueryRoute, (context) => (
    <OfflineStockQuery
      key={context.workspace.ticket.key}
      {...saved(context)}
      query={new URLSearchParams(context.queryString).get("q")?.trim() ?? ""}
    />
  )),
  page("stockItems", isOfflineStockItemsRoute, (context) => (
    <OfflineStockItems key={context.workspace.ticket.key} {...saved(context)} />
  )),
  page(
    "offloadSearch",
    (path, queryString) => path === "/offload-item-search" || (path === "/stock" && tab(queryString) === "offload"),
    (context) => <OfflineOffloadItemSearch {...saved(context)} />
  ),
  page(
    "daybook",
    (path, queryString) => path === "/daybook" && !queryString,
    (context) => <OfflineDaybook key={context.workspace.ticket.key} {...saved(context)} />
  ),
  page("containers", isOfflineContainersRoute, (context) => (
    <OfflineContainers key={context.workspace.ticket.key} {...saved(context)} />
  )),
  page("locationDirectory", isOfflineLocationDirectoryRoute, (context) => (
    <OfflineLocationDirectory key={context.workspace.ticket.key} {...saved(context)} />
  )),
  page(
    "accounts",
    (path) => path === "/accounts",
    (context) => <OfflineAccountsDirectory {...saved(context)} />
  ),
  page(
    "parties",
    (path) => path === "/parties",
    (context) => <OfflinePartiesDirectory {...saved(context)} />
  ),
  page(
    "vouchers",
    (path) => path === "/vouchers",
    (context) => <OfflineVoucherList {...savedReads(context)} />
  ),
  page(
    "closingStock",
    (path) => path === "/closing-stock-summary",
    (context) => <OfflineClosingStockSummary {...saved(context)} />
  ),
  routed("closingStockDetail", parseOfflineClosingStockDetailRoute, (context, route) => (
    <OfflineClosingStockDetail {...saved(context)} groupId={route.groupId} requestedName={route.requestedName} />
  )),
  page(
    "locationSummary",
    (path) => path === "/location-summary",
    (context) => <OfflineLocationStockSummary {...saved(context)} />
  ),
  page("combinedInventory", isCombinedInventory, (context) => <OfflineCombinedInventory {...saved(context)} />),
  page(
    "netPosition",
    (path) => path === "/net-position-details",
    (context) => <OfflineNetPositionSummary {...saved(context)} />
  ),
  page(
    "netProfit",
    (path) => path === "/net-profit-report" || path === "/analytics",
    (context) => <OfflineNetProfitStatement {...saved(context)} />,
    false
  ),
  page(
    "supplierProfit",
    (path) => path === "/supplier-profit-reconciliation",
    (context) => <OfflineSupplierProfit {...saved(context)} />,
    false
  ),
  page(
    "salesComparison",
    (path) => path === "/sales-report/comparison",
    (context) => <OfflineSalesComparison {...savedReads(context)} />
  ),
  routed("locationMovements", parseOfflineLocationStockMovementRoute, (context, route) => (
    <OfflineLocationStockMovements {...saved(context)} route={route} />
  )),
  routed("ledgerMonthly", parseOfflineLedgerMonthlyRoute, (context, accountId) => (
    <OfflineLedgerMonthlySummary {...saved(context)} accountId={accountId} />
  )),
  page(
    "salesSummary",
    (path, queryString) => path === "/sales-report" && !queryString,
    (context) => <OfflineSalesSummary {...saved(context)} />
  ),
  page(
    "salesDetail",
    (path) => path === "/sales-report/detail",
    (context) => <OfflineSalesDetail {...saved(context)} query={context.queryString} />,
    false
  ),
  routed("ledgerPeriod", parseOfflineLedgerPeriodRoute, (context, route) => (
    <OfflineLedgerPeriodSummary {...saved(context)} route={route} />
  )),
  page(
    "posCustomers",
    (path, queryString) => path === "/pos-customers" && !queryString,
    (context) => <OfflinePOSCustomers {...saved(context)} />
  ),
  page(
    "posDaybook",
    (path) => path === "/pos-daybook",
    (context) => (
      <OfflinePOSDaybook {...saved(context)} requestedDate={new URLSearchParams(context.queryString).get("date")} />
    )
  ),
  page(
    "posPriceList",
    (path, queryString) => (path === "/pos-price-list" || path === "/price-list") && !queryString,
    (context) => <OfflinePosPriceList {...saved(context)} />
  ),
  page("stockInSales", isStockInSales, (context) => <OfflineStockInSalesSummary {...saved(context)} />),
  page(
    "itemMarket",
    (path) => path === "/item-market-analysis",
    (context) => <OfflineItemMarketAnalysis {...saved(context)} />
  ),
  page(
    "transferHistory",
    (path, queryString) => path === "/sales-tools" && tab(queryString) === "transfers",
    (context) => <OfflineStockTransferHistory {...savedReads(context)} />
  ),
  page(
    "openingStock",
    (path, queryString) => path === "/opening-stock" && !queryString,
    (context) => <OfflineOpeningStockSummary {...saved(context)} />
  ),
  routed("openingStockDetail", parseOfflineOpeningStockDetailRoute, (context, route) => (
    <OfflineOpeningStockDetail {...saved(context)} route={route} />
  )),
];

/** The saved ERP page the URL opens, or null for the plain saved-records viewer. */
export function resolveOfflinePage(path: string, queryString: string): OfflinePageRoute | null {
  for (const entry of PAGES) {
    const render = entry.resolve(path, queryString);
    if (render) return { kind: entry.kind, nav: entry.nav, render };
  }
  return null;
}
