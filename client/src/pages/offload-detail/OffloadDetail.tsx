import { LinkedReceiptPartialReturn, PartialReturnSummary } from "./LinkedReceiptPartialReturn";
import { GoldenCoastReverseOffload } from "./GoldenCoastReverseOffload";
import { ClosedOffloadCostCorrection } from "./ClosedOffloadCostCorrection";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { LinkedHistoricalReceiptAmendment } from "./LinkedHistoricalReceiptAmendment";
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
import { OffloadReceiptJournal } from "./OffloadReceiptJournal";
import { OffloadDetailReceiptNotes } from "./OffloadDetailReceiptNotes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog, OffloadDetailMessage } from "@/i18n/catalog/offload-detail";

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
  const summarizeVoucherCharges = () => {
    const storedTransferCharges = Number(offload?.transferCharges || 0);

    const anyVoucherUpdated =
      live?.hasVouchers &&
      (Math.abs(live.duties - storedDuties) >= 0.01 ||
        Math.abs(live.officeCharges - storedOfficeCharges) >= 0.01 ||
        Math.abs(live.transportFees - storedTransportFees) >= 0.01 ||
        Math.abs(live.transferCharges - storedTransferCharges) >= 0.01);
    return { anyVoucherUpdated, storedTransferCharges };
  };
  const { anyVoucherUpdated, storedTransferCharges } = summarizeVoucherCharges();
  const renderLinkedReceiptCorrectionControls = () => (
    <PageHeader
      title={isLoading ? <Skeleton className="h-7 w-40" /> : offload?.containerNumber}
      onBack={handleBack}
      backButtonTestId="button-back-offload"
      meta={<OffloadDetailStatusBadges offload={offload} anyVoucherUpdated={anyVoucherUpdated} />}
    >
      <ReceiptActions {...{ offload, recordChanges, toggleOptionalMutation }} />
      <OffloadStockExport {...{ offload, sortedItems, itemsTotal, copy }} />
    </PageHeader>
  );
  return (
    <div className="w-full space-y-6 sm:p-8">
      {renderLinkedReceiptCorrectionControls()}

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : offload ? (
        <>
          <OffloadDetailReceiptNotes offload={offload} />
          <PartialReturnSummary offload={offload} />
          {(offload.linkedReceipt || offload.goldenCoastOffload) && offload.receiptJournalId != null && (
            <OffloadReceiptJournal
              key={offload.receiptJournalId}
              journalId={offload.receiptJournalId}
              companyId={offload.companyId}
            />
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
      ) : (
        renderLoading(isLoading, isError, id, error, handleBack)
      )}
    </div>
  );
}

function OffloadStockExport({
  offload,
  sortedItems,
  itemsTotal,
  copy,
}: Pick<ReturnType<typeof useOffloadDetailData>, "offload" | "copy"> &
  Pick<ReturnType<typeof useOffloadDetailTotals>, "sortedItems" | "itemsTotal">) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  const projection = useUsdReportProjection();
  return (
    <RowsExportMenu
      title={t("offload-detail.offloadStockItems", { containerNumber: offload?.containerNumber })}
      sheetName={t("offload-detail.stockItems")}
      rows={sortedItems}
      columns={[
        { header: t("offload-detail.item"), value: (item) => offloadItemDisplayName(item) },
        { header: copy.offloaded, value: (item) => item.quantity, type: "number" },
        {
          header: copy.returned,
          value: (item) => (Number(item.returnedQty || 0) ? -Number(item.returnedQty) : null),
          type: "number",
        },
        { header: copy.netQty, value: (item) => item.netQty ?? item.quantity, type: "number" },
        { header: t("offload-detail.rate"), value: (item) => projection.amount(item.rate), type: "unit-price" },
        { header: copy.originalLanded, value: (item) => projection.amount(item.totalValue), type: "money" },
      ]}
      footer={
        offload
          ? [
              "Total",
              offload.items.reduce((sum, item) => sum + Number(item.quantity), 0),
              offload.items.reduce((sum, item) => sum + Number(item.returnedQty || 0), 0),
              Number(offload.netTotalBales ?? offload.totalBales),
              null,
              projection.amount(itemsTotal),
            ]
          : undefined
      }
      currencyCode={projection.currencyCode}
      resource="erp.containers"
    />
  );
}

function renderLoading(isLoading: boolean, isError: boolean, id: string, error: Error | null, handleBack: () => void) {
  return isLoading ? (
    <div className="space-y-4">
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  ) : isError ? (
    <div className="text-center py-12 space-y-2">
      <p className="text-muted-foreground font-medium">
        <OffloadDetailMessage k="offload-detail.couldNotLoadOffload" params={{ id }} />
      </p>
      <p className="text-sm text-muted-foreground">
        {error?.message || <OffloadDetailMessage k="offload-detail.unknownError" />}
      </p>
      <Button variant="outline" className="mt-4" onClick={handleBack}>
        <ArrowLeft className="w-4 h-4 me-2 rtl:-scale-x-100" />
        <OffloadDetailMessage k="offload-detail.goBack" />
      </Button>
    </div>
  ) : (
    <div className="text-center py-12 space-y-2">
      <p className="text-muted-foreground font-medium">
        <OffloadDetailMessage k="offload-detail.offloadNotFound" params={{ id }} />
      </p>
      <Button variant="outline" className="mt-4" onClick={handleBack}>
        <ArrowLeft className="w-4 h-4 me-2 rtl:-scale-x-100" />
        <OffloadDetailMessage k="offload-detail.goBack" />
      </Button>
    </div>
  );
}

function ReceiptActions({
  offload,
  recordChanges,
  toggleOptionalMutation,
}: Pick<ReturnType<typeof useOffloadDetailData>, "offload" | "recordChanges" | "toggleOptionalMutation">) {
  if (!offload || !recordChanges.allowed) return null;
  return (
    <>
      {!offload.goldenCoastOffload && <ClosedOffloadCostCorrection offload={offload} />}
      {!offload.goldenCoastOffload && !offload.linkedReceipt && !offload.managementCostCorrection && (
        <OffloadDetailSuspendToggle offload={offload} toggleOptionalMutation={toggleOptionalMutation} />
      )}
      {offload.goldenCoastOffload && <GoldenCoastReverseOffload offload={offload} />}
      {offload.linkedReceipt && <LinkedReceiptCorrectionControls offload={offload} />}
      <LinkedHistoricalReceiptAmendment offload={offload} />
      {offload.linkedPartialReturnAvailable && <LinkedReceiptPartialReturn offload={offload} />}
    </>
  );
}
