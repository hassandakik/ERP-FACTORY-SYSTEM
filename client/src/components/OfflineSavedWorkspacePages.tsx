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

/** Links between the dedicated saved pages, marking the one that is open. */
export function OfflineSavedPageNav({ route }: { route: OfflineSavedRoute }) {
  return (
    <nav aria-label="Offline ERP pages" className="flex gap-4 text-sm">
      <Link href="/stock?tab=query" aria-current={route.stockQuery ? "page" : undefined}>
        Stock Query
      </Link>
      <Link href="/stock?tab=items" aria-current={route.stockItems ? "page" : undefined}>
        Stock Items
      </Link>
      <Link href="/stock?tab=offload" aria-current={route.offloadSearch ? "page" : undefined}>
        Offload Search
      </Link>
      <Link href="/daybook" aria-current={route.daybook ? "page" : undefined}>
        Daybook
      </Link>
      <Link href="/containers" aria-current={route.containers ? "page" : undefined}>
        Containers
      </Link>
      <Link href="/inventory?tab=by-location" aria-current={route.locationDirectory ? "page" : undefined}>
        Inventory by Location
      </Link>
      <Link href="/inventory?tab=on-the-way&view=combined" aria-current={route.combinedInventory ? "page" : undefined}>
        Combined Inventory
      </Link>
      <Link href="/accounts" aria-current={route.accountsUnavailable ? "page" : undefined}>
        Accounts
      </Link>
      <Link href="/parties" aria-current={route.partiesUnavailable ? "page" : undefined}>
        Parties
      </Link>
      <Link href="/pos-customers" aria-current={route.posCustomers ? "page" : undefined}>
        POS Customers
      </Link>
      <Link href="/pos-daybook" aria-current={route.posDaybook ? "page" : undefined}>
        POS Daybook
      </Link>
      <Link href="/pos-price-list" aria-current={route.posPriceList ? "page" : undefined}>
        Price List
      </Link>
      <Link href="/stock-in-sales-report" aria-current={route.stockInSales ? "page" : undefined}>
        Stock &amp; Sales
      </Link>
      <Link href="/item-market-analysis" aria-current={route.itemMarket ? "page" : undefined}>
        Item Market
      </Link>
      <Link href="/sales-tools?tab=transfers" aria-current={route.transferHistory ? "page" : undefined}>
        Transfer History
      </Link>
      <Link href="/vouchers" aria-current={route.vouchersUnavailable ? "page" : undefined}>
        Vouchers
      </Link>
      <Link href="/analytics" aria-current={route.netProfit ? "page" : undefined}>
        Reports
      </Link>
      <Link href="/closing-stock-summary" aria-current={route.closingStock ? "page" : undefined}>
        Closing Stock
      </Link>
      <Link href="/location-summary" aria-current={route.locationSummary ? "page" : undefined}>
        Location Summary
      </Link>
      <Link href="/net-position-details" aria-current={route.netPosition ? "page" : undefined}>
        Net Position
      </Link>
      <Link href="/opening-stock" aria-current={route.openingStock || !!route.openingStockDetail ? "page" : undefined}>
        Opening Stock
      </Link>
    </nav>
  );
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
  return (
    <>
      {route.stockQuery ? (
        <OfflineStockQuery
          key={workspace.ticket.key}
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          query={new URLSearchParams(queryString).get("q")?.trim() ?? ""}
        />
      ) : route.stockItems ? (
        <OfflineStockItems
          key={workspace.ticket.key}
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
        />
      ) : route.offloadSearch ? (
        <OfflineOffloadItemSearch companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.daybook ? (
        <OfflineDaybook
          key={workspace.ticket.key}
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
        />
      ) : route.containers ? (
        <OfflineContainers
          key={workspace.ticket.key}
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
        />
      ) : route.locationDirectory ? (
        <OfflineLocationDirectory
          key={workspace.ticket.key}
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
        />
      ) : route.accountsUnavailable ? (
        <OfflineAccountsDirectory companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.partiesUnavailable ? (
        <OfflinePartiesDirectory companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.vouchersUnavailable ? (
        <OfflineVoucherList reads={workspace.reads} now={current} />
      ) : route.closingStock ? (
        <OfflineClosingStockSummary companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.closingStockDetail ? (
        <OfflineClosingStockDetail
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          groupId={route.closingStockDetail.groupId}
          requestedName={route.closingStockDetail.requestedName}
        />
      ) : route.locationSummary ? (
        <OfflineLocationStockSummary companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.combinedInventory ? (
        <OfflineCombinedInventory companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.netPosition ? (
        <OfflineNetPositionSummary companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.netProfit ? (
        <OfflineNetProfitStatement companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.supplierProfit ? (
        <OfflineSupplierProfit companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.salesComparison ? (
        <OfflineSalesComparison reads={workspace.reads} now={current} />
      ) : route.locationMovements ? (
        <OfflineLocationStockMovements
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          route={route.locationMovements}
        />
      ) : route.ledgerMonthly ? (
        <OfflineLedgerMonthlySummary
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          accountId={route.ledgerMonthly}
        />
      ) : route.salesSummary ? (
        <OfflineSalesSummary companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.salesDetail ? (
        <OfflineSalesDetail
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          query={queryString}
        />
      ) : route.ledgerPeriod ? (
        <OfflineLedgerPeriodSummary
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          route={route.ledgerPeriod}
        />
      ) : route.posCustomers ? (
        <OfflinePOSCustomers companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.posDaybook ? (
        <OfflinePOSDaybook
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          requestedDate={route.posDaybookDate}
        />
      ) : route.posPriceList ? (
        <OfflinePosPriceList companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.stockInSales ? (
        <OfflineStockInSalesSummary companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.itemMarket ? (
        <OfflineItemMarketAnalysis companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.transferHistory ? (
        <OfflineStockTransferHistory reads={workspace.reads} now={current} />
      ) : route.openingStock ? (
        <OfflineOpeningStockSummary companyId={workspace.ticket.companyId} reads={workspace.reads} now={current} />
      ) : route.openingStockDetail ? (
        <OfflineOpeningStockDetail
          companyId={workspace.ticket.companyId}
          reads={workspace.reads}
          now={current}
          route={route.openingStockDetail}
        />
      ) : (
        fallback
      )}
    </>
  );
}
