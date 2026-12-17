// Extracted from ./OfflineSavedWorkspace.tsx
import type { ReactNode } from "react";
import { Link } from "wouter";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import { OfflineLocationDirectory } from "@/pages/location-inventory/OfflineLocationDirectory";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import { OfflineClosingStockSummary } from "@/pages/OfflineClosingStockSummary";
import { OfflineClosingStockDetail } from "@/pages/OfflineClosingStockDetail";
import { OfflineLocationStockSummary } from "@/pages/OfflineLocationStockSummary";
import { OfflineNetPositionSummary } from "@/pages/OfflineNetPositionSummary";
import { OfflineNetProfitStatement } from "@/pages/OfflineNetProfitStatement";
import { OfflineSupplierProfit } from "@/pages/OfflineSupplierProfit";
import { OfflineSalesComparison } from "@/pages/OfflineSalesComparison";
import { OfflineStockTransferHistory } from "@/pages/OfflineStockTransferHistory";
import { OfflineVoucherList } from "@/pages/OfflineVoucherList";
import { OfflineLedgerMonthlySummary } from "@/pages/OfflineLedgerMonthlySummary";
import { OfflineLocationStockMovements } from "@/pages/OfflineLocationStockMovements";
import { OfflineStockItems } from "@/pages/stockitems/OfflineStockItems";
import { OfflineStockQuery } from "@/pages/stock-query/OfflineStockQuery";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";
import { OfflineLedgerPeriodSummary } from "@/pages/OfflineLedgerPeriodSummary";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";
import { OfflinePOSCustomers } from "@/pages/pos/OfflinePOSCustomers";
import { OfflinePOSDaybook } from "@/pages/pos/OfflinePOSDaybook";
import { OfflinePosPriceList } from "@/pages/OfflinePosPriceList";
import { OfflineStockInSalesSummary } from "@/pages/OfflineStockInSalesSummary";
import { OfflineSalesDetail } from "@/pages/OfflineSalesDetail";
import { OfflineCombinedInventory } from "@/pages/OfflineCombinedInventory";
import { OfflineItemMarketAnalysis } from "@/pages/OfflineItemMarketAnalysis";
import { OfflineOpeningStockDetail, OfflineOpeningStockSummary } from "@/pages/OfflineOpeningStock";
import type { OfflineWorkspace } from "./offlineSavedWorkspaceData";
import type { OfflineSavedRoute } from "./offlineSavedWorkspaceRoutes";

type SavedPageLink = { href: string; label: ReactNode; current: (route: OfflineSavedRoute) => boolean };

/** The dedicated saved pages in navigation order, with the route test that marks each as open. */
const SAVED_PAGE_LINKS: readonly SavedPageLink[] = [
  { href: "/stock?tab=query", label: "Stock Query", current: (route) => route.stockQuery },
  { href: "/stock?tab=items", label: "Stock Items", current: (route) => route.stockItems },
  { href: "/stock?tab=offload", label: "Offload Search", current: (route) => route.offloadSearch },
  { href: "/daybook", label: "Daybook", current: (route) => route.daybook },
  { href: "/containers", label: "Containers", current: (route) => route.containers },
  { href: "/inventory?tab=by-location", label: "Inventory by Location", current: (route) => route.locationDirectory },
  {
    href: "/inventory?tab=on-the-way&view=combined",
    label: "Combined Inventory",
    current: (route) => route.combinedInventory,
  },
  { href: "/accounts", label: "Accounts", current: (route) => route.accountsUnavailable },
  { href: "/parties", label: "Parties", current: (route) => route.partiesUnavailable },
  { href: "/pos-customers", label: "POS Customers", current: (route) => route.posCustomers },
  { href: "/pos-daybook", label: "POS Daybook", current: (route) => route.posDaybook },
  { href: "/pos-price-list", label: "Price List", current: (route) => route.posPriceList },
  { href: "/stock-in-sales-report", label: <>Stock &amp; Sales</>, current: (route) => route.stockInSales },
  { href: "/item-market-analysis", label: "Item Market", current: (route) => route.itemMarket },
  { href: "/sales-tools?tab=transfers", label: "Transfer History", current: (route) => route.transferHistory },
  { href: "/vouchers", label: "Vouchers", current: (route) => route.vouchersUnavailable },
  { href: "/analytics", label: "Reports", current: (route) => route.netProfit },
  { href: "/closing-stock-summary", label: "Closing Stock", current: (route) => route.closingStock },
  { href: "/location-summary", label: "Location Summary", current: (route) => route.locationSummary },
  { href: "/net-position-details", label: "Net Position", current: (route) => route.netPosition },
  {
    href: "/opening-stock",
    label: "Opening Stock",
    current: (route) => route.openingStock || !!route.openingStockDetail,
  },
];

/** Links between the dedicated saved pages, marking the one that is open. */
export function OfflineSavedPageNav({ route }: { route: OfflineSavedRoute }) {
  return (
    <nav aria-label="Offline ERP pages" className="flex gap-4 text-sm">
      {SAVED_PAGE_LINKS.map((link) => (
        <Link key={link.href} href={link.href} aria-current={link.current(route) ? "page" : undefined}>
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

type SavedPageContext = { route: OfflineSavedRoute; workspace: OfflineWorkspace; now: number; queryString: string };
type SavedPageRender = (page: SavedPageContext) => ReactNode;

/** Props every dedicated saved page reads: the company, its decrypted reads and the clock. */
const saved = ({ workspace, now }: SavedPageContext) => ({
  companyId: workspace.ticket.companyId,
  reads: workspace.reads,
  now,
});

/** Dedicated pages in match order; each renders when its route matches and returns null otherwise. */
const SAVED_PAGES: readonly SavedPageRender[] = [
  (p) => {
    if (!p.route.stockQuery) return null;
    return (
      <OfflineStockQuery
        key={p.workspace.ticket.key}
        {...saved(p)}
        query={new URLSearchParams(p.queryString).get("q")?.trim() ?? ""}
      />
    );
  },
  (p) => (p.route.stockItems ? <OfflineStockItems key={p.workspace.ticket.key} {...saved(p)} /> : null),
  (p) => (p.route.offloadSearch ? <OfflineOffloadItemSearch {...saved(p)} /> : null),
  (p) => (p.route.daybook ? <OfflineDaybook key={p.workspace.ticket.key} {...saved(p)} /> : null),
  (p) => (p.route.containers ? <OfflineContainers key={p.workspace.ticket.key} {...saved(p)} /> : null),
  (p) => (p.route.locationDirectory ? <OfflineLocationDirectory key={p.workspace.ticket.key} {...saved(p)} /> : null),
  (p) => (p.route.accountsUnavailable ? <OfflineAccountsDirectory {...saved(p)} /> : null),
  (p) => (p.route.partiesUnavailable ? <OfflinePartiesDirectory {...saved(p)} /> : null),
  (p) => (p.route.vouchersUnavailable ? <OfflineVoucherList reads={p.workspace.reads} now={p.now} /> : null),
  (p) => (p.route.closingStock ? <OfflineClosingStockSummary {...saved(p)} /> : null),
  (p) => {
    if (!p.route.closingStockDetail) return null;
    return (
      <OfflineClosingStockDetail
        {...saved(p)}
        groupId={p.route.closingStockDetail.groupId}
        requestedName={p.route.closingStockDetail.requestedName}
      />
    );
  },
  (p) => (p.route.locationSummary ? <OfflineLocationStockSummary {...saved(p)} /> : null),
  (p) => (p.route.combinedInventory ? <OfflineCombinedInventory {...saved(p)} /> : null),
  (p) => (p.route.netPosition ? <OfflineNetPositionSummary {...saved(p)} /> : null),
  (p) => (p.route.netProfit ? <OfflineNetProfitStatement {...saved(p)} /> : null),
  (p) => (p.route.supplierProfit ? <OfflineSupplierProfit {...saved(p)} /> : null),
  (p) => (p.route.salesComparison ? <OfflineSalesComparison reads={p.workspace.reads} now={p.now} /> : null),
  (p) => {
    if (!p.route.locationMovements) return null;
    return <OfflineLocationStockMovements {...saved(p)} route={p.route.locationMovements} />;
  },
  (p) =>
    p.route.ledgerMonthly ? <OfflineLedgerMonthlySummary {...saved(p)} accountId={p.route.ledgerMonthly} /> : null,
  (p) => (p.route.salesSummary ? <OfflineSalesSummary {...saved(p)} /> : null),
  (p) => (p.route.salesDetail ? <OfflineSalesDetail {...saved(p)} query={p.queryString} /> : null),
  (p) => (p.route.ledgerPeriod ? <OfflineLedgerPeriodSummary {...saved(p)} route={p.route.ledgerPeriod} /> : null),
  (p) => (p.route.posCustomers ? <OfflinePOSCustomers {...saved(p)} /> : null),
  (p) => (p.route.posDaybook ? <OfflinePOSDaybook {...saved(p)} requestedDate={p.route.posDaybookDate} /> : null),
  (p) => (p.route.posPriceList ? <OfflinePosPriceList {...saved(p)} /> : null),
  (p) => (p.route.stockInSales ? <OfflineStockInSalesSummary {...saved(p)} /> : null),
  (p) => (p.route.itemMarket ? <OfflineItemMarketAnalysis {...saved(p)} /> : null),
  (p) => (p.route.transferHistory ? <OfflineStockTransferHistory reads={p.workspace.reads} now={p.now} /> : null),
  (p) => (p.route.openingStock ? <OfflineOpeningStockSummary {...saved(p)} /> : null),
  (p) =>
    p.route.openingStockDetail ? <OfflineOpeningStockDetail {...saved(p)} route={p.route.openingStockDetail} /> : null,
];

/** The first dedicated page whose route matches, or null when the route has none. */
function matchingSavedPage(page: SavedPageContext): ReactNode {
  for (const render of SAVED_PAGES) {
    const node = render(page);
    if (node) return node;
  }
  return null;
}

/** The dedicated read-only page for the current route, or `fallback` when the route has none. */
export function OfflineSavedPage({
  route,
  workspace,
  now,
  queryString,
  fallback,
}: {
  route: OfflineSavedRoute;
  workspace: OfflineWorkspace;
  now: number;
  queryString: string;
  fallback: ReactNode;
}) {
  const current = Math.max(now, Date.now());
  return <>{matchingSavedPage({ route, workspace, now: current, queryString }) ?? fallback}</>;
}
