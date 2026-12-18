import { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineStockTransferHistory } from "@/pages/OfflineStockTransferHistory";
import { OfflinePosPriceList } from "@/pages/OfflinePosPriceList";
import { OfflineStockInSalesSummary } from "@/pages/OfflineStockInSalesSummary";
import { OfflineItemMarketAnalysis } from "@/pages/OfflineItemMarketAnalysis";
import { OfflineOpeningStockDetail, OfflineOpeningStockSummary } from "@/pages/OfflineOpeningStock";
import type { savedRoute } from "./savedWorkspaceRoute";
type Session = ReturnType<typeof useOfflineWorkspaceSession>;
type Page = { route: ReturnType<typeof savedRoute>; workspace: NonNullable<Session["workspace"]>; now: Session["now"] };
export function renderSavedInventory({ workspace, now, route }: Page) {
  const { posPriceList, stockInSales, itemMarket, transferHistory, openingStock, openingStockDetail } = route;
  if (posPriceList)
    return (
      <OfflinePosPriceList
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (stockInSales)
    return (
      <OfflineStockInSalesSummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (itemMarket)
    return (
      <OfflineItemMarketAnalysis
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (transferHistory) return <OfflineStockTransferHistory reads={workspace.reads} now={Math.max(now, Date.now())} />;
  if (openingStock)
    return (
      <OfflineOpeningStockSummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (openingStockDetail)
    return (
      <OfflineOpeningStockDetail
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        route={openingStockDetail}
      />
    );
  return null;
}
