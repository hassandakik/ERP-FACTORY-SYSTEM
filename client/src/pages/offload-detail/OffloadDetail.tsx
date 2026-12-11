import { ClosedOffloadCostCorrection } from "./ClosedOffloadCostCorrection";
import { LinkedReceiptCorrectionControls } from "../LinkedReceiptCorrectionControls";
import { offloadItemDisplayName } from "@shared/offloadItemSort";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { OffloadDetailStatusBadges } from "./OffloadDetailStatusBadges";
import { OffloadDetailSuspendToggle } from "./OffloadDetailSuspendToggle";
import { useOffloadDetailData } from "./useOffloadDetailData";
import { useOffloadDetailTotals } from "./useOffloadDetailTotals";
import { OffloadDetailItemsAndCharges } from "./OffloadDetailItemsAndCharges";

export default function OffloadDetail() {
  const offloadDetailData = useOffloadDetailData();
  const { copy, navigate, handleBack, id, recordChanges, offload, isLoading, isError, error, toggleOptionalMutation } =
    offloadDetailData;

  const offloadDetailTotals = useOffloadDetailTotals({ offload });
  const {
    sortedItems,
    itemsTotal,
    hasSupplierReturns,
    live,
    displayDuties,
    displayOfficeCharges,
    displayTransportFees,
    displayTransferCharges,
    displayAddlCharges,
    displayOffloadTotal,
  } = offloadDetailTotals;

  // Stored original values for comparison badges
  const storedDuties = Number(offload?.duties || 0);
  const storedOfficeCharges = Number(offload?.officeCharges || 0);
  const storedTransportFees = Number(offload?.transportFees || 0);
  const storedTransferCharges = Number(offload?.transferCharges || 0);

  const anyVoucherUpdated =
    live?.hasVouchers &&
    (Math.abs(live.duties - storedDuties) >= 0.01 ||
      Math.abs(live.officeCharges - storedOfficeCharges) >= 0.01 ||
      Math.abs(live.transportFees - storedTransportFees) >= 0.01 ||
      Math.abs(live.transferCharges - storedTransferCharges) >= 0.01);

  return (
    <div className="w-full space-y-6 sm:p-8">
      <PageHeader
        title={isLoading ? <Skeleton className="h-7 w-40" /> : offload?.containerNumber}
        onBack={handleBack}
        backButtonTestId="button-back-offload"
        meta={<OffloadDetailStatusBadges offload={offload} anyVoucherUpdated={anyVoucherUpdated} />}
      >
        {offload && recordChanges.allowed && <ClosedOffloadCostCorrection offload={offload} />}
        {offload && !offload.linkedReceipt && !offload.managementCostCorrection && recordChanges.allowed && (
          <OffloadDetailSuspendToggle offload={offload} toggleOptionalMutation={toggleOptionalMutation} />
        )}
        {offload?.linkedReceipt && recordChanges.allowed && <LinkedReceiptCorrectionControls offload={offload} />}
        <RowsExportMenu
          title={`Offload ${offload?.containerNumber ?? ""} Stock Items`}
          sheetName="Stock Items"
          rows={sortedItems}
          columns={[
            { header: "Item", value: (item) => offloadItemDisplayName(item) },
            { header: copy.offloaded, value: (item) => item.quantity, type: "number" },
            {
              header: copy.returned,
              value: (item) => (Number(item.returnedQty || 0) ? -Number(item.returnedQty) : null),
              type: "number",
            },
            { header: copy.netQty, value: (item) => item.netQty ?? item.quantity, type: "number" },
            { header: "Rate", value: (item) => item.rate, type: "number" },
            { header: copy.originalLanded, value: (item) => item.totalValue, type: "number" },
          ]}
          footer={
            offload
              ? [
                  "Total",
                  offload.items.reduce((sum, item) => sum + Number(item.quantity), 0),
                  offload.items.reduce((sum, item) => sum + Number(item.returnedQty || 0), 0),
                  Number(offload.netTotalBales ?? offload.totalBales),
                  null,
                  itemsTotal,
                ]
              : undefined
          }
          resource="erp.containers"
        />
      </PageHeader>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : offload ? (
        <>
          {offload.linkedReceipt && (
            <p className="text-sm text-muted-foreground">
              {offload.optional
                ? offload.linkedReceiptHold
                  ? "This linked receipt is suspended (on hold). Its container is back in Tracking and its local charges are optional; stock is unchanged."
                  : "This linked receipt is suspended. Its container is back in Tracking."
                : offload.linkedReceiptCorrectionAvailable || offload.linkedReceiptHoldAvailable
                  ? "Linked goods receipt. Corrections keep the original posting in its audit history."
                  : "Linked goods receipt. Suspend and date correction are not active yet."}
            </p>
          )}
          {Number(offload.managementCostDelta ?? 0) !== 0 && (
            <p className="text-sm">
              Current landed-cost adjustment: USD {offload.managementCostDelta}. Original receipt lines below remain
              unchanged.
            </p>
          )}
          <OffloadDetailItemsAndCharges
            offload={offload}
            copy={copy}
            sortedItems={sortedItems}
            itemsTotal={itemsTotal}
            hasSupplierReturns={hasSupplierReturns}
            live={live}
            displayDuties={displayDuties}
            storedDuties={storedDuties}
            displayOfficeCharges={displayOfficeCharges}
            storedOfficeCharges={storedOfficeCharges}
            displayTransferCharges={displayTransferCharges}
            storedTransferCharges={storedTransferCharges}
            displayTransportFees={displayTransportFees}
            storedTransportFees={storedTransportFees}
            displayAddlCharges={displayAddlCharges}
            displayOffloadTotal={displayOffloadTotal}
            navigate={navigate}
          />
        </>
      ) : isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : isError ? (
        <div className="text-center py-12 space-y-2">
          <p className="text-muted-foreground font-medium">Could not load offload #{id}</p>
          <p className="text-sm text-muted-foreground">{error?.message || "Unknown error"}</p>
          <Button variant="outline" className="mt-4" onClick={handleBack}>
            <ArrowLeft className="w-4 h-4 me-2 rtl:-scale-x-100" />
            Go Back
          </Button>
        </div>
      ) : (
        <div className="text-center py-12 space-y-2">
          <p className="text-muted-foreground font-medium">Offload #{id} not found.</p>
          <Button variant="outline" className="mt-4" onClick={handleBack}>
            <ArrowLeft className="w-4 h-4 me-2 rtl:-scale-x-100" />
            Go Back
          </Button>
        </div>
      )}
    </div>
  );
}
