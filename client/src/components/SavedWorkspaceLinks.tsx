import { Link } from "wouter";
import type { savedRoute } from "./savedWorkspaceRoute";
export function SavedWorkspaceLinks({ route }: { route: ReturnType<typeof savedRoute> }) {
  if(!hasWorkspaceNavigation(route)) return null;
  const {
    stockQuery,
    stockItems,
    offloadSearch,
    daybook,
    containers,
    locationDirectory,
    accountsUnavailable,
    partiesUnavailable,
    vouchersUnavailable,
    closingStock,
    locationSummary,
    combinedInventory,
    netPosition,
    netProfit,
    posCustomers,
    posDaybook,
    posPriceList,
    stockInSales,
    itemMarket,
    transferHistory,
    openingStock,
    openingStockDetail,
  } = route;
  const links = [
    ["/stock?tab=query", "Stock Query", stockQuery],
    ["/stock?tab=items", "Stock Items", stockItems],
    ["/stock?tab=offload", "Offload Search", offloadSearch],
    ["/daybook", "Daybook", daybook],
    ["/containers", "Containers", containers],
    ["/inventory?tab=by-location", "Inventory by Location", locationDirectory],
    ["/inventory?tab=on-the-way&view=combined", "Combined Inventory", combinedInventory],
    ["/accounts", "Accounts", accountsUnavailable],
    ["/parties", "Parties", partiesUnavailable],
    ["/pos-customers", "POS Customers", posCustomers],
    ["/pos-daybook", "POS Daybook", posDaybook],
    ["/pos-price-list", "Price List", posPriceList],
    ["/stock-in-sales-report", "Stock & Sales", stockInSales],
    ["/item-market-analysis", "Item Market", itemMarket],
    ["/sales-tools?tab=transfers", "Transfer History", transferHistory],
    ["/vouchers", "Vouchers", vouchersUnavailable],
    ["/analytics", "Reports", netProfit],
    ["/closing-stock-summary", "Closing Stock", closingStock],
    ["/location-summary", "Location Summary", locationSummary],
    ["/net-position-details", "Net Position", netPosition],
    ["/opening-stock", "Opening Stock", openingStock || !!openingStockDetail],
  ] as const;
  return (
    <nav aria-label="Offline ERP pages" className="flex gap-4 text-sm">
      {links.map(([href, label, active]) => (
        <Link key={href} href={href} aria-current={active ? "page" : undefined}>
          {label}
        </Link>
      ))}{" "}
    </nav>
  );
}

function hasWorkspaceNavigation(route:ReturnType<typeof savedRoute>){
  return [
      route.stockQuery,
      route.stockItems,
      route.offloadSearch,
      route.daybook,
      route.containers,
      route.locationDirectory,
      route.accountsUnavailable,
      route.partiesUnavailable,
      route.vouchersUnavailable,
      route.closingStock,
      route.closingStockDetail,
      route.locationSummary,
      route.combinedInventory,
      route.netPosition,
      route.locationMovements,
      route.ledgerMonthly,
      route.salesSummary,
      route.ledgerPeriod,
      route.posCustomers,
      route.posDaybook,
      route.posPriceList,
      route.stockInSales,
      route.itemMarket,
      route.transferHistory,
      route.openingStock,
      route.openingStockDetail,
      route.salesComparison,
    ].some(Boolean);
}
