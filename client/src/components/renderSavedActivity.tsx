import { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineLedgerMonthlySummary } from "@/pages/OfflineLedgerMonthlySummary";
import { OfflineLocationStockMovements } from "@/pages/OfflineLocationStockMovements";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";
import { OfflineLedgerPeriodSummary } from "@/pages/OfflineLedgerPeriodSummary";
import { OfflinePOSCustomers } from "@/pages/pos/OfflinePOSCustomers";
import { OfflinePOSDaybook } from "@/pages/pos/OfflinePOSDaybook";
import { OfflineSalesDetail } from "@/pages/OfflineSalesDetail";
import type { savedRoute } from "./savedWorkspaceRoute";
type Session = ReturnType<typeof useOfflineWorkspaceSession>;
type Page = { route: ReturnType<typeof savedRoute>; workspace: NonNullable<Session["workspace"]>; now: Session["now"] };
export function renderSavedActivity({ workspace, now, route }: Page) {
  const {
    locationMovements,
    ledgerMonthly,
    salesSummary,
    salesDetail,
    ledgerPeriod,
    posCustomers,
    posDaybook,
    posDaybookDate,
    queryString,
  } = route;
  if (locationMovements)
    return (
      <OfflineLocationStockMovements
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        route={locationMovements}
      />
    );
  if (ledgerMonthly)
    return (
      <OfflineLedgerMonthlySummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        accountId={ledgerMonthly}
      />
    );
  if (salesSummary)
    return (
      <OfflineSalesSummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (salesDetail)
    return (
      <OfflineSalesDetail
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        query={queryString}
      />
    );
  if (ledgerPeriod)
    return (
      <OfflineLedgerPeriodSummary
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        route={ledgerPeriod}
      />
    );
  if (posCustomers)
    return (
      <OfflinePOSCustomers
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
      />
    );
  if (posDaybook)
    return (
      <OfflinePOSDaybook
        companyId={workspace.ticket.companyId}
        reads={workspace.reads}
        now={Math.max(now, Date.now())}
        requestedDate={posDaybookDate}
      />
    );
  return null;
}
