import { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineClosingStockSummary } from "@/pages/OfflineClosingStockSummary";
import { OfflineClosingStockDetail } from "@/pages/OfflineClosingStockDetail";
import { OfflineLocationStockSummary } from "@/pages/OfflineLocationStockSummary";
import { OfflineNetPositionSummary } from "@/pages/OfflineNetPositionSummary";
import { OfflineNetProfitStatement } from "@/pages/OfflineNetProfitStatement";
import { OfflineSupplierProfit } from "@/pages/OfflineSupplierProfit";
import { OfflineSalesComparison } from "@/pages/OfflineSalesComparison";
import { OfflineCombinedInventory } from "@/pages/OfflineCombinedInventory";
import type { savedRoute } from "./savedWorkspaceRoute";
type Session = ReturnType<typeof useOfflineWorkspaceSession>;
type Page = { route: ReturnType<typeof savedRoute>; workspace: NonNullable<Session["workspace"]>; now: Session["now"] };
export function renderSavedFinancial({ workspace, now, route }: Page) {
  const {
    closingStock,
    closingStockDetail,
    locationSummary,
    combinedInventory,
    netPosition,
    netProfit,
    supplierProfit,
    salesComparison,
  } = route;
  if (closingStock)
    return (
      <OfflineClosingStockSummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (closingStockDetail)
    return (
      <OfflineClosingStockDetail
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        groupId={closingStockDetail.groupId}
        requestedName={closingStockDetail.requestedName}
      />
    );
  if (locationSummary)
    return (
      <OfflineLocationStockSummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (combinedInventory)
    return (
      <OfflineCombinedInventory
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (netPosition)
    return (
      <OfflineNetPositionSummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (netProfit)
    return (
      <OfflineNetProfitStatement
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (supplierProfit)
    return (
      <OfflineSupplierProfit
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (salesComparison) return <OfflineSalesComparison reads={workspace.reads} now={Math.max(now, Date.now())} />;
  return null;
}
