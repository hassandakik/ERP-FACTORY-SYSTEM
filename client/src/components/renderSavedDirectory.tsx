import { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import { OfflineLocationDirectory } from "@/pages/location-inventory/OfflineLocationDirectory";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import { OfflineVoucherList } from "@/pages/OfflineVoucherList";
import { OfflineStockItems } from "@/pages/stockitems/OfflineStockItems";
import { OfflineStockQuery } from "@/pages/stock-query/OfflineStockQuery";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";
import type { savedRoute } from "./savedWorkspaceRoute";
type Session = ReturnType<typeof useOfflineWorkspaceSession>;
type Page = { route: ReturnType<typeof savedRoute>; workspace: NonNullable<Session["workspace"]>; now: Session["now"] };
export function renderSavedDirectory({ workspace, now, route }: Page) {
  const {
    stockQuery,
    stockItems,
    offloadSearch,
    daybook,
    containers,
    locationDirectory,
    queryString,
  } = route;
  if (stockQuery)
    return (
      <OfflineStockQuery
        key={workspace.ticket.key}
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        query={stockSearch(queryString)}
      />
    );
  if (stockItems)
    return (
      <OfflineStockItems
        key={workspace.ticket.key}
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (offloadSearch)
    return (
      <OfflineOffloadItemSearch
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (daybook)
    return (
      <OfflineDaybook
        key={workspace.ticket.key}
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (containers)
    return (
      <OfflineContainers
        key={workspace.ticket.key}
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (locationDirectory)
    return (
      <OfflineLocationDirectory
        key={workspace.ticket.key}
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
return renderBusinessDirectory(workspace,now,route);
}
function renderBusinessDirectory(workspace:Page["workspace"],now:Page["now"],route:Page["route"]){
const {accountsUnavailable,partiesUnavailable,vouchersUnavailable}=route;
  if (accountsUnavailable)
    return (
      <OfflineAccountsDirectory
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (partiesUnavailable)
    return (
      <OfflinePartiesDirectory
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (vouchersUnavailable) return <OfflineVoucherList reads={workspace.reads} now={Math.max(now, Date.now())} />;
  return null;
}

function stockSearch(query: string) {
  return new URLSearchParams(query).get("q")?.trim() ?? "";
}
