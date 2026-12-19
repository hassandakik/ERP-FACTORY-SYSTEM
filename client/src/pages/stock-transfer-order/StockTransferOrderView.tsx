import { useStockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { useState } from "react";
import { AlertCircle, Check, GitBranch } from "lucide-react";
import { VoucherActionBar } from "@/pages/vouchers/VoucherActionBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RevisionDialog } from "./dialogs/RevisionDialog";
import { ImportDialog } from "./dialogs/ImportDialog";
import { QuantityPickerDialog } from "./dialogs/QuantityPickerDialog";
import { StockMovementDialog } from "./dialogs/StockMovementDialog";
import { DetailDialog } from "./dialogs/DetailDialog";
import { RevisionHistoryPanel } from "./RevisionHistoryPanel";
import { StockTransferOrderHeader } from "./StockTransferOrderHeader";
import { StockTransferOrderMatrix } from "./StockTransferOrderMatrix";
import { StockTransferOrderCharges } from "./StockTransferOrderCharges";
import { StockTransferOrderPanel } from "./StockTransferOrderPanel";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import { voidAsync } from "@/lib/voidAsync";

type Model = ReturnType<typeof useStockTransferOrderModel>;

interface StockTransferOrderViewProps {
  model: Model;
  onSwitchToNormalView?: () => void;
}

function ValidationErrorsCard({ errors }: { errors: string[] }) {
  return (
    <Card className="border-destructive bg-destructive/5">
      <CardContent className="py-3">
        <div className="flex items-start gap-2">
          <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium text-destructive">Validation Errors</p>
            <ul className="text-sm text-muted-foreground space-y-1">
              {errors.map((error, index) => (
                <li key={index}>{error}</li>
              ))}
            </ul>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function StockTransferOrderView({ model, onSwitchToNormalView }: StockTransferOrderViewProps) {
  const [orderPanelCollapsed, setOrderPanelCollapsed] = useState(false);
  const orderSummary = `${model.orderItems.length} items · ${model.totalBales} bales`;
  const {
    hasDraft,
    editVoucherId,
    discardDraft,
    restoreDraft,
    validationErrors,
    existingTransfer,
    revisions,
    revisionsExpanded,
    setRevisionsExpanded,
    computeRevisionItems,
    confirmSaveAsRevision,
    isSavingRevision,
    revisionDialogOpen,
    revisionNote,
    setRevisionDialogOpen,
    setRevisionNote,
    applyImport,
    downloadImportTemplate,
    exportPreviewExcel,
    exportPreviewPDF,
    handleImportFile,
    importDialogOpen,
    importFileRef,
    importLoading,
    importPreview,
    setImportDialogOpen,
    setImportPreview,
    pickerQuantity,
    quantityInputRef,
    quantityPicker,
    setPickerQuantity,
    setQuantityPicker,
    handleAddToOrder,
    formatAmount,
    historyData,
    historyDialogOpen,
    historyItem,
    historyLoading,
    historyLocation,
    historyPeriod,
    matrixRef,
    navigate,
    setDetailDirection,
    setDetailMonth,
    setDetailMonthName,
    setDetailOpen,
    setDetailYear,
    setHistoryDialogOpen,
    setHistoryPeriod,
    detailData,
    detailDirection,
    detailLoading,
    detailMonthName,
    detailOpen,
    detailYear,
  } = model;

  return (
    // overflow-x-clip, not -hidden: hidden makes this a scroll container and unpins the phone save bar.
    <div className="min-w-0 max-w-full space-y-4 overflow-x-clip">
      <TransferDraftBanner
        hasDraft={hasDraft}
        editVoucherId={editVoucherId}
        editDataLoaded={model.editDataLoaded}
        discardDraft={discardDraft}
        restoreDraft={restoreDraft}
      />

      <StockTransferOrderHeader model={model} onSwitchToNormalView={onSwitchToNormalView} />

      {validationErrors.length > 0 && <ValidationErrorsCard errors={validationErrors} />}

      <div className="@container min-w-0">
        <div className="mb-2 hidden justify-end md:flex phone-land:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={!orderPanelCollapsed}
            aria-controls="transfer-order-panel"
            onClick={() => setOrderPanelCollapsed((collapsed) => !collapsed)}
          >
            {orderPanelCollapsed ? `Show order (${orderSummary})` : "Expand inventory matrix"}
          </Button>
        </div>
        <div
          className={
            orderPanelCollapsed
              ? "flex min-w-0 flex-col gap-4"
              : "flex min-w-0 flex-col gap-4 @min-[60rem]:grid @min-[60rem]:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]"
          }
        >
          <StockTransferOrderMatrix model={model} />
          <div
            id="transfer-order-panel"
            className={orderPanelCollapsed ? "min-w-0 md:hidden phone-land:block" : "min-w-0"}
          >
            <StockTransferOrderPanel model={model} />
          </div>
        </div>
      </div>

      <StockTransferOrderCharges model={model} />

      <TransferOrderActionBar model={model} orderSummary={orderSummary} />

      <RevisionHistoryPanel
        editVoucherId={editVoucherId}
        transferId={existingTransfer?.id}
        revisions={revisions}
        revisionsExpanded={revisionsExpanded}
        setRevisionsExpanded={setRevisionsExpanded}
      />

      <RevisionDialog
        computeRevisionItems={computeRevisionItems}
        confirmSaveAsRevision={confirmSaveAsRevision}
        isSavingRevision={isSavingRevision}
        revisionDialogOpen={revisionDialogOpen}
        revisionNote={revisionNote}
        revisions={revisions}
        setRevisionDialogOpen={setRevisionDialogOpen}
        setRevisionNote={setRevisionNote}
      />

      <ImportDialog
        applyImport={applyImport}
        downloadImportTemplate={downloadImportTemplate}
        exportPreviewExcel={exportPreviewExcel}
        exportPreviewPDF={exportPreviewPDF}
        handleImportFile={handleImportFile}
        importDialogOpen={importDialogOpen}
        importFileRef={importFileRef}
        importLoading={importLoading}
        importPreview={importPreview}
        setImportDialogOpen={setImportDialogOpen}
        setImportPreview={setImportPreview}
      />

      <QuantityPickerDialog
        editVoucherId={editVoucherId}
        handleAddToOrder={handleAddToOrder}
        pickerQuantity={pickerQuantity}
        quantityInputRef={quantityInputRef}
        quantityPicker={quantityPicker}
        setPickerQuantity={setPickerQuantity}
        setQuantityPicker={setQuantityPicker}
      />

      <StockMovementDialog
        formatAmount={formatAmount}
        historyData={historyData}
        historyDialogOpen={historyDialogOpen}
        historyItem={historyItem}
        historyLoading={historyLoading}
        historyLocation={historyLocation}
        historyPeriod={historyPeriod}
        matrixRef={matrixRef}
        navigate={navigate}
        setDetailDirection={setDetailDirection}
        setDetailMonth={setDetailMonth}
        setDetailMonthName={setDetailMonthName}
        setDetailOpen={setDetailOpen}
        setDetailYear={setDetailYear}
        setHistoryDialogOpen={setHistoryDialogOpen}
        setHistoryPeriod={setHistoryPeriod}
      />

      <DetailDialog
        detailData={detailData}
        detailDirection={detailDirection}
        detailLoading={detailLoading}
        detailMonthName={detailMonthName}
        detailOpen={detailOpen}
        detailYear={detailYear}
        formatAmount={formatAmount}
        historyItem={historyItem}
        historyLocation={historyLocation}
        setDetailOpen={setDetailOpen}
      />
    </div>
  );
}

function TransferDraftBanner({
  hasDraft,
  editVoucherId,
  editDataLoaded,
  discardDraft,
  restoreDraft,
}: Pick<Model, "hasDraft" | "editVoucherId" | "editDataLoaded" | "discardDraft" | "restoreDraft">) {
  if (!hasDraft) return null;
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-md border border-warning-soft-border bg-warning-soft px-4 py-2 text-sm"
      data-testid="banner-draft-restore"
    >
      <span className="text-warning-soft-foreground">
        You have an unsaved draft. Restore it to continue where you left off.
      </span>
      <div className="flex gap-2 shrink-0">
        <Button size="sm" variant="outline" onClick={voidAsync(discardDraft)} data-testid="button-discard-draft">
          Discard
        </Button>
        <Button
          size="sm"
          disabled={!!editVoucherId && !editDataLoaded}
          onClick={voidAsync(restoreDraft)}
          data-testid="button-restore-draft"
        >
          Restore Draft
        </Button>
      </div>
    </div>
  );
}

function TransferOrderActionBar({ model, orderSummary }: { model: Model; orderSummary: string }) {
  const t = useStockTransferChargeText();
  const { editVoucherId, existingTransfer, isSavingRevision } = model;
  return (
    <VoucherActionBar
      isEditing={!!editVoucherId}
      saving={model.isProcessing}
      disabled={model.chargedSaveBlocked || model.orderItems.length === 0 || !model.destinationLocationId}
      onSave={voidAsync(model.handleProcessOrder)}
      saveTestId="button-process-order"
      data-testid="transfer-order-actions"
      className="rounded-lg border"
      summary={
        <span className="font-mono text-sm tabular-nums text-muted-foreground" dir="ltr">
          {orderSummary}
        </span>
      }
      phoneSummary={orderSummary}
      status={
        model.chargedSaveBlocked
          ? { ok: false, label: t("resolveOrder") }
          : model.orderItems.length === 0
            ? { ok: false, label: "Add an item" }
            : !model.destinationLocationId
              ? { ok: false, label: "Choose destination" }
              : undefined
      }
      secondary={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={voidAsync(model.handleValidate)}
            data-testid="button-validate-order"
          >
            <Check className="h-4 w-4 me-1" />
            Validate
          </Button>
          {editVoucherId && existingTransfer?.id && (
            <Button
              type="button"
              variant="outline"
              onClick={voidAsync(model.handleSaveAsRevision)}
              disabled={model.pendingCharges || isSavingRevision || !model.destinationLocationId}
              data-testid="button-save-as-revision"
            >
              <GitBranch className="h-4 w-4 me-1" />
              Save as Revision
            </Button>
          )}
        </>
      }
    />
  );
}
