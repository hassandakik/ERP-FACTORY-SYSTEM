import { isHiddenPage } from "@shared/hiddenPages";
import type { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineClosingStockSummary } from "@/pages/OfflineClosingStockSummary";
import { OfflineClosingStockDetail, parseOfflineClosingStockDetailRoute } from "@/pages/OfflineClosingStockDetail";
import { OfflineLocationStockSummary } from "@/pages/OfflineLocationStockSummary";
import { OfflineNetPositionSummary } from "@/pages/OfflineNetPositionSummary";
import { OfflineNetProfitStatement } from "@/pages/OfflineNetProfitStatement";
import { OfflineSupplierProfit } from "@/pages/OfflineSupplierProfit";
import { OfflineSalesComparison } from "@/pages/OfflineSalesComparison";
import { OfflineLedgerMonthlySummary, parseOfflineLedgerMonthlyRoute } from "@/pages/OfflineLedgerMonthlySummary";
import {
  OfflineLocationStockMovements,
  parseOfflineLocationStockMovementRoute,
} from "@/pages/OfflineLocationStockMovements";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";
import { OfflineLedgerPeriodSummary, parseOfflineLedgerPeriodRoute } from "@/pages/OfflineLedgerPeriodSummary";
import { OfflineSalesDetail } from "@/pages/OfflineSalesDetail";
import { OfflineCombinedInventory } from "@/pages/OfflineCombinedInventory";

type Workspace = NonNullable<ReturnType<typeof useOfflineWorkspaceSession>["workspace"]>;
export type RouteMatch = { name: string; active: boolean; showNavigation: boolean; render: () => React.ReactNode };
export type RouteContext = { path: string; queryString: string; workspace: Workspace; now: number };

export function stockAndFinancialRoutes({ path, queryString, workspace, now }: RouteContext): RouteMatch[] {
  const closingStock = path === "/closing-stock-summary";
  const closingStockDetail = parseOfflineClosingStockDetailRoute(path, queryString);
  const locationSummary = path === "/location-summary";
  const combinedInventory =
    path === "/inventory" &&
    new URLSearchParams(queryString).get("tab") === "on-the-way" &&
    new URLSearchParams(queryString).get("view") === "combined";
  const netPosition = path === "/net-position-details";
  const netProfit = path === "/net-profit-report" || path === "/analytics";
  const supplierProfit = path === "/supplier-profit-reconciliation" && !isHiddenPage(path);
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

export function ledgerAndSalesRoutes({ path, queryString, workspace, now }: RouteContext): RouteMatch[] {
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

export function workspaceReadProps(workspace: Workspace, now: number) {
  return { companyId: workspace.ticket.companyId, reads: workspace.reads, now: Math.max(now, Date.now()) };
}
