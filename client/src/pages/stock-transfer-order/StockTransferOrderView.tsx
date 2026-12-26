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
import { TransferDraftBanner } from "./TransferDraftBanner";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

export type Model = ReturnType<typeof useStockTransferOrderModel>;

interface StockTransferOrderViewProps {
  model: Model;
  onSwitchToNormalView?: () => void;
}

function ValidationErrorsCard({ errors }: { errors: string[] }) {
  const { t: mt } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <Card className="border-destructive bg-destructive/5">
      <CardContent className="py-3">
        <div className="flex items-start gap-2">
          <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium text-destructive">{mt("stock-transfer-order.validationErrors")}</p>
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
  const { t: mt } = useModuleTranslation(stockTransferOrderCatalog);
  const [orderPanelCollapsed, setOrderPanelCollapsed] = useState(false);
  const orderSummary = `${model.orderItems.length} items · ${model.totalBales} bales`;
  const {
    editVoucherId,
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
  } = model;

  return (
    // overflow-x-clip, not -hidden: hidden makes this a scroll container and unpins the phone save bar.
    <div className="min-w-0 max-w-full space-y-4 overflow-x-clip">
      <TransferDraftBanner model={model} />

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
            {orderPanelCollapsed
              ? mt("stock-transfer-order.showOrder", { orderSummary })
              : mt("stock-transfer-order.expandInventoryMatrix")}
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

      <TransferStockMovementDialogs model={model} />
    </div>
  );
}

function TransferStockMovementDialogs({ model }: { model: Model }) {
  const { formatAmount, matrixRef, navigate, stockMovement } = model;
  const { history, detail, chooseMonth } = stockMovement;
  return (
    <>
      <StockMovementDialog
        formatAmount={formatAmount}
        matrixRef={matrixRef}
        navigate={navigate}
        {...history}
        {...chooseMonth}
      />
      <DetailDialog
        formatAmount={formatAmount}
        historyItem={history.historyItem}
        historyLocation={history.historyLocation}
        {...detail}
      />
    </>
  );
}

function TransferOrderActionBar({ model, orderSummary }: { model: Model; orderSummary: string }) {
  const { t: mt } = useModuleTranslation(stockTransferOrderCatalog);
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
            ? { ok: false, label: mt("stock-transfer-order.addAnItem") }
            : !model.destinationLocationId
              ? { ok: false, label: mt("stock-transfer-order.chooseDestination") }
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
            {mt("stock-transfer-order.validate")}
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
              {mt("stock-transfer-order.saveAsRevision")}
            </Button>
          )}
        </>
      }
    />
  );
}
