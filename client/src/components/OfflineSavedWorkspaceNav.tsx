import { Link } from "wouter";
import type { OfflinePageKind } from "./offlineSavedWorkspacePages";

/** The offline page links, each marked current while the workspace shows one of its pages. */
const LINKS: ReadonlyArray<{ href: string; label: string; current: readonly OfflinePageKind[] }> = [
  { href: "/stock?tab=query", label: "Stock Query", current: ["stockQuery"] },
  { href: "/stock?tab=items", label: "Stock Items", current: ["stockItems"] },
  { href: "/stock?tab=offload", label: "Offload Search", current: ["offloadSearch"] },
  { href: "/daybook", label: "Daybook", current: ["daybook"] },
  { href: "/containers", label: "Containers", current: ["containers"] },
  { href: "/inventory?tab=by-location", label: "Inventory by Location", current: ["locationDirectory"] },
  { href: "/inventory?tab=on-the-way&view=combined", label: "Combined Inventory", current: ["combinedInventory"] },
  { href: "/accounts", label: "Accounts", current: ["accounts"] },
  { href: "/parties", label: "Parties", current: ["parties"] },
  { href: "/pos-customers", label: "POS Customers", current: ["posCustomers"] },
  { href: "/pos-daybook", label: "POS Daybook", current: ["posDaybook"] },
  { href: "/pos-price-list", label: "Price List", current: ["posPriceList"] },
  { href: "/stock-in-sales-report", label: "Stock & Sales", current: ["stockInSales"] },
  { href: "/item-market-analysis", label: "Item Market", current: ["itemMarket"] },
  { href: "/sales-tools?tab=transfers", label: "Transfer History", current: ["transferHistory"] },
  { href: "/vouchers", label: "Vouchers", current: ["vouchers"] },
  { href: "/analytics", label: "Reports", current: ["netProfit"] },
  { href: "/closing-stock-summary", label: "Closing Stock", current: ["closingStock"] },
  { href: "/location-summary", label: "Location Summary", current: ["locationSummary"] },
  { href: "/net-position-details", label: "Net Position", current: ["netPosition"] },
  { href: "/opening-stock", label: "Opening Stock", current: ["openingStock", "openingStockDetail"] },
];

export function OfflineSavedWorkspaceNav({ kind }: { kind: OfflinePageKind }) {
  return (
    <nav aria-label="Offline ERP pages" className="flex gap-4 text-sm">
      {LINKS.map((link) => (
        <Link key={link.href} href={link.href} aria-current={link.current.includes(kind) ? "page" : undefined}>
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
