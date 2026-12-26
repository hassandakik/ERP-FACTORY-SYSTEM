import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./RetailSupplierImportDialog.tsx to keep that module under the source-size cap.
import { RetailLabelPrintDialog } from "./retailLabels";
import { RetailSupplierImportHistory } from "./RetailSupplierImportHistory";
import { AlertTriangle, FileSpreadsheet, History, Printer, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RetailSupplierImportPreview } from "./RetailSupplierImportPreview";
import { useRetailSupplierImportDialogState } from "./useRetailSupplierImportDialogState";
import { RetailSupplierImportDetailsFields } from "./RetailSupplierImportDetailsFields";
import { RetailSupplierImportFileUploads } from "./RetailSupplierImportFileUploads";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailSupplierImportDialog(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const {
    busy,
    catalogChecking,
    catalogFailed,
    catalogPreview,
    checkPurchaseStatus,
    companyId,
    currency,
    exchangeRate,
    fileError,
    fileName,
    handleSpreadsheet,
    historyOpen,
    importKey,
    invoiceDate,
    sackReference,
    invoiceFile,
    invoiceFileError,
    knownLocation,
    knownSupplier,
    locationId,
    locations,
    locationsFailed,
    needsRate,
    onOpenChange,
    open,
    postingError,
    purchaseResult,
    readyForPosting,
    recheckCatalog,
    receiptLabelItems,
    receiptLabelsOpen,
    rows,
    saveMutation,
    setCurrency,
    setExchangeRate,
    setHistoryOpen,
    setImportKey,
    setInvoiceDate,
    setSackReference,
    setInvoiceFile,
    setInvoiceFileError,
    setLocationId,
    setPostingError,
    setPurchaseResult,
    setReceiptLabelItems,
    setReceiptLabelsOpen,
    setShowProblemsOnly,
    setSupplierId,
    showProblemsOnly,
    startNextDelivery,
    summary,
    supplierId,
    suppliers,
    suppliersFailed,
    toast,
    uploadProgress,
    uploadedInvoiceCache,
    validRate,
  } = useRetailSupplierImportDialogState(props);

  const renderPrinter = () => (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
        {t("retail.retailSupplierImportDialogView.close")}
      </Button>
      {purchaseResult && (
        <Button type="button" variant="outline" onClick={startNextDelivery}>
          {t("retail.retailSupplierImportDialogView.newSupplierImport")}
        </Button>
      )}
      {purchaseResult && receiptLabelItems.length > 0 && (
        <Button type="button" variant="outline" onClick={() => setReceiptLabelsOpen(true)}>
          <Printer className="me-2 h-4 w-4" />
          {t("retail.retailSupplierImportDialogView.printSackLabels")}
        </Button>
      )}
      <Button
        type="button"
        disabled={!readyForPosting || saveMutation.isPending || Boolean(purchaseResult)}
        onClick={() => saveMutation.mutate()}
      >
        {saveMutation.isPending
          ? t("retail.processing")
          : purchaseResult
            ? t("retail.purchaseRecorded")
            : t("retail.confirmSupplierPurchase")}
      </Button>
    </div>
  );
  return (
    <>
      <Dialog open={open && !receiptLabelsOpen && !historyOpen} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <SupplierImportHeading setHistoryOpen={setHistoryOpen} />
          </DialogHeader>

          <RetailSupplierImportDetailsFields
            supplierId={supplierId}
            setSupplierId={setSupplierId}
            setPurchaseResult={setPurchaseResult}
            setImportKey={setImportKey}
            suppliers={suppliers}
            suppliersFailed={suppliersFailed}
            locationId={locationId}
            setLocationId={setLocationId}
            locations={locations}
            locationsFailed={locationsFailed}
            invoiceDate={invoiceDate}
            setInvoiceDate={setInvoiceDate}
            sackReference={sackReference}
            setSackReference={setSackReference}
            currency={currency}
            setCurrency={setCurrency}
            setPostingError={setPostingError}
            setInvoiceFile={setInvoiceFile}
            setInvoiceFileError={setInvoiceFileError}
            uploadedInvoiceCache={uploadedInvoiceCache}
            invoiceFile={invoiceFile}
            invoiceFileError={invoiceFileError}
            needsRate={needsRate}
            exchangeRate={exchangeRate}
            setExchangeRate={setExchangeRate}
            validRate={validRate}
          />

          <RetailSupplierImportFileUploads
            toast={toast}
            importKey={importKey}
            handleSpreadsheet={handleSpreadsheet}
            busy={busy}
            fileError={fileError}
            fileName={fileName}
          />
          {rows.length > 0 && (
            <RetailSupplierImportPreview
              rows={rows}
              summary={summary}
              currency={currency}
              catalogPreview={catalogPreview}
              catalogChecking={catalogChecking}
              catalogFailed={catalogFailed}
              onRecheckCatalog={() => void recheckCatalog()}
              knownSupplier={knownSupplier}
              knownLocation={knownLocation}
              invoiceDate={invoiceDate}
              purchaseRecorded={Boolean(purchaseResult)}
              showProblemsOnly={showProblemsOnly}
              onToggleProblemsOnly={() => setShowProblemsOnly((value) => !value)}
            />
          )}
          {uploadProgress && <p className="text-xs text-muted-foreground">{uploadProgress}</p>}
          {postingError && (
            <ErrorText role="alert" className="space-y-2 rounded-md border border-destructive/40 p-3 text-sm">
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" />
                <strong>
                  {purchaseResult
                    ? t("retail.postedReceiptNeedsReconciliati")
                    : t("retail.supplierImportNeedsAttention")}
                </strong>
              </div>
              <p>{postingError}</p>
              {purchaseResult ? (
                <p className="text-xs text-muted-foreground">
                  {t("retail.retailSupplierImportDialogView.thePurchaseIsRecordedDoNot")}
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    {t("retail.retailSupplierImportDialogView.yourExcelIsRetainedForRetry")}
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => void checkPurchaseStatus()}>
                    <ShieldCheck className="me-2 h-4 w-4" />
                    {t("retail.retailSupplierImportDialogView.checkWhetherReceiptWasPosted")}
                  </Button>
                </>
              )}
            </ErrorText>
          )}
          {purchaseResult && (
            <div className="rounded-md border p-3 text-sm">
              {purchaseResult.sackCode && (
                <p className="mb-1 font-semibold">
                  {purchaseResult.sackCode}
                  {purchaseResult.sackReference ? ` · ${purchaseResult.sackReference}` : ""}
                </p>
              )}
              <strong>{t("retail.retailSupplierImportDialogView.purchaseSuccessfullyRecorded")}</strong>{" "}
              {tNode("retail.retailSupplierImportDialogView.voucherVariantsCreditedToSupplier", {
                voucherId: purchaseResult.voucherId,
                count: purchaseResult.items.length,
                currency: purchaseResult.currency,
                purchaseTotal: purchaseResult.purchaseTotal,
              })}
            </div>
          )}
          {renderPrinter()}
        </DialogContent>
      </Dialog>
      <RetailSupplierImportHistory
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        companyId={companyId}
        onReprint={(items) => {
          setReceiptLabelItems(items);
          setHistoryOpen(false);
          setReceiptLabelsOpen(true);
        }}
      />
      <RetailLabelPrintDialog
        open={receiptLabelsOpen}
        onOpenChange={setReceiptLabelsOpen}
        items={receiptLabelItems}
        purpose="supplier-receipt"
      />
    </>
  );
}

function SupplierImportHeading({
  setHistoryOpen,
}: {
  setHistoryOpen: ReturnType<typeof useRetailSupplierImportDialogState>["setHistoryOpen"];
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex items-center justify-between gap-2">
      <DialogTitle className="flex items-center gap-2">
        <FileSpreadsheet className="h-5 w-5" />
        {t("retail.retailSupplierImportDialogView.supplierStockImport")}
      </DialogTitle>
      <Button type="button" size="sm" variant="outline" onClick={() => setHistoryOpen(true)}>
        <History className="me-2 h-4 w-4" />
        {t("retail.retailSupplierImportDialogView.importHistory")}
      </Button>
    </div>
  );
}
