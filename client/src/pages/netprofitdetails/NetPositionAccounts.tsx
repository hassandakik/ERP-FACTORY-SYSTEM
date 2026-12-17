import { useReportControlLabels } from "@/i18n/reportControlLabels";
import type { ReactNode } from "react";
import { ErpInventoryReconciliation } from "./ErpInventoryReconciliation";
import { Button } from "@/components/ui/button";
import { SidePanel } from "./NetPositionSidePanel";
import type { useNetProfitDetailsState } from "./useNetProfitDetailsState";
import type { useNetProfitReportAccess } from "./useNetProfitReportAccess";
import type { NetProfitData } from "./NetProfitDetailsTypes";

type ReportState = ReturnType<typeof useNetProfitDetailsState>;
type Access = ReturnType<typeof useNetProfitReportAccess>;

type GroupExpansion = { companyId: number | undefined; open: boolean };
function GroupControls({
  accountOrder,
  companyId,
  setBulkGroups,
}: {
  accountOrder: ReportState["accountOrder"];
  companyId?: number;
  setBulkGroups: (value: GroupExpansion) => void;
}) {
  const labels = useReportControlLabels();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
      <div role="group" aria-label={labels.group} className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setBulkGroups({ companyId, open: true })}>
          {labels.show}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setBulkGroups({ companyId, open: false })}>
          {labels.hide}
        </Button>
      </div>
      {accountOrder.canArrange && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {accountOrder.arranging ? "Drag grouped accounts or use the arrows. Saved for all users." : ""}
          </span>
          <Button
            size="sm"
            variant={accountOrder.arranging ? "default" : "outline"}
            onClick={() => accountOrder.setArranging(!accountOrder.arranging)}
            disabled={accountOrder.isSaving}
            data-testid="button-arrange-net-position"
          >
            {accountOrder.arranging ? "Finish arranging" : "Arrange groups & accounts"}
          </Button>
        </div>
      )}
    </div>
  );
}

export function NetPositionAccounts({
  state,
  access,
  data,
  expansion,
  setBulkGroups,
}: {
  state: ReportState;
  access: Access;
  data: NetProfitData;
  expansion?: GroupExpansion;
  setBulkGroups: (value: GroupExpansion) => void;
}) {
  const { selectedCompany, roleReady } = access;
  const { accountOrder, displayLayout, formatAmount, orderActions, setFxHistorySide, toDate } = state;
  const { forUsTotal, onUsTotal } = data;
  const assetsPanel = (informationalGroup?: ReactNode) => (
    <SidePanel
      id="assets"
      onFxClick={setFxHistorySide}
      title="What We Have"
      subtitle={`${data?.forUs.accounts?.length || 0} asset accounts`}
      side="asset"
      total={forUsTotal}
      accounts={data?.forUs.accounts || []}
      formatAmount={formatAmount}
      displayLayout={displayLayout}
      orderActions={orderActions}
      groupExpansion={expansion}
      informationalGroup={informationalGroup}
    />
  );
  const liabilitiesPanel = (informationalGroup?: ReactNode) => (
    <SidePanel
      id="liabilities"
      onFxClick={setFxHistorySide}
      title="What We Owe"
      subtitle={`${data?.onUs.accounts?.length || 0} liability accounts`}
      side="liability"
      total={onUsTotal}
      accounts={data?.onUs.accounts || []}
      formatAmount={formatAmount}
      displayLayout={displayLayout}
      orderActions={orderActions}
      groupExpansion={expansion}
      informationalGroup={informationalGroup}
    />
  );

  return (
    <>
      <GroupControls accountOrder={accountOrder} companyId={selectedCompany?.id} setBulkGroups={setBulkGroups} />
      {selectedCompany?.companyType === "erp" && roleReady ? (
        <ErpInventoryReconciliation
          key={`inventory-reconciliation-${selectedCompany.id}`}
          companyId={selectedCompany.id}
          day={toDate}
          assets={assetsPanel}
          liabilities={liabilitiesPanel}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {assetsPanel()}
          {liabilitiesPanel()}
        </div>
      )}
    </>
  );
}
