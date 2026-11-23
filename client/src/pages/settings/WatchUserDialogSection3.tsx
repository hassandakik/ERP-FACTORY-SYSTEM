// Extracted from ./WatchUserDialog.tsx
import { History } from "lucide-react";
import type { useWatchUserDialogModel } from "./WatchUserDialogModel";

export function getPageLabel(route: string): string {
  if (!route || route === "/") return "Dashboard";
  const routeLabels: Record<string, string> = {
    "/": "Dashboard",
    "/dashboard": "Dashboard",
    "/locations": "Locations",
    "/locations/inventory": "Location Inventory",
    "/stock-items": "Stock Items",
    "/stock-groups": "Stock Groups",
    "/ledger-accounts": "Ledger Accounts",
    "/vouchers": "Vouchers",
    "/vouchers/payment": "Payment Vouchers",
    "/vouchers/receipt": "Receipt Vouchers",
    "/vouchers/journal": "Journal Vouchers",
    "/vouchers/sales": "Sales Vouchers",
    "/purchase-orders": "Purchase Orders",
    "/containers": "Containers",
    "/containers/otw": "Containers OTW",
    "/employees": "Employees",
    "/customers": "Customers",
    "/suppliers": "Suppliers",
    "/bank-accounts": "Bank Accounts",
    "/reports": "Reports",
    "/reports/profit-loss": "Profit & Loss",
    "/reports/balance-sheet": "Balance Sheet",
    "/settings": "Settings",
    "/pos": "Point of Sale",
    "/pos/sales": "POS Sales",
    "/pos-transfer-orders": "POS Transfer Orders",
    "/chatbot": "AI Chatbot",
    "/deleted-items": "Deleted Items",
  };
  if (routeLabels[route]) return routeLabels[route];
  return route
    .replace(/^\//, "")
    .replace(/-/g, " ")
    .replace(/\//g, " > ")
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function WatchUserDialogSection3({ m }: { m: ReturnType<typeof useWatchUserDialogModel> }) {
  return (
    <div className="w-72 shrink-0 border-l flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b shrink-0">
        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide flex items-center gap-1">
          <History className="h-3.5 w-3.5" /> Page history
        </p>
      </div>
      {m.isOnline && m.presence?.currentRoute && (
        <div className="px-3 py-2 border-b shrink-0 bg-muted/40">
          <p className="text-xs text-muted-foreground mb-0.5">Currently on</p>
          <p className="text-sm font-semibold truncate">{getPageLabel(m.presence.currentRoute)}</p>
          <p className="text-xs text-muted-foreground font-mono truncate">{m.presence.currentRoute}</p>
        </div>
      )}
      <div className="flex-1 overflow-y-auto divide-y text-sm min-h-0">
        {m.groupedActivity.length === 0 ? (
          <p className="text-xs text-muted-foreground px-3 py-3">
            No history yet — pages appear here as the user navigates.
          </p>
        ) : (
          m.groupedActivity.map((event) => (
            <div key={`${event.id}-${event.route}`} className="px-3 py-2 space-y-0.5">
              <div className="flex items-center gap-2">
                <p className="font-medium leading-tight truncate">{getPageLabel(event.route)}</p>
                {event.count > 1 && (
                  <span className="text-[11px] rounded-full bg-muted px-1.5 py-0.5 shrink-0">×{event.count}</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground font-mono truncate">{event.route}</p>
                <p className="text-xs text-muted-foreground shrink-0">{m.fmtTime(event.occurredAt)}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
