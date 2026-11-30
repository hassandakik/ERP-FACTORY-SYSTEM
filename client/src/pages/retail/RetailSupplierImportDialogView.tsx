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

export function RetailSupplierImportDialog(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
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

  return (
    <>
      <Dialog open={open && !receiptLabelsOpen && !historyOpen} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5" />
                Supplier Stock Import
              </DialogTitle>
              <Button type="button" size="sm" variant="outline" onClick={() => setHistoryOpen(true)}>
                <History className="mr-2 h-4 w-4" />
                Import history
              </Button>
            </div>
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
            <div role="alert" className="space-y-2 rounded-md border border-destructive/40 p-3 text-sm">
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" />
                <strong>
                  {purchaseResult ? "Posted receipt needs reconciliation" : "Supplier import needs attention"}
                </strong>
              </div>
              <p>{postingError}</p>
              {purchaseResult ? (
                <p className="text-xs text-muted-foreground">
                  The purchase is recorded. Do not re-import this invoice; review its stock movements and barcodes in
                  import history.
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    Your Excel is retained for retry. Check whether the previous request posted
                    before retrying with the same invoice and request ID.
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => void checkPurchaseStatus()}>
                    <ShieldCheck className="mr-2 h-4 w-4" />
                    Check whether receipt was posted
                  </Button>
                </>
              )}
            </div>
          )}
          {purchaseResult && (
            <div className="rounded-md border p-3 text-sm">
              {purchaseResult.sackCode && <p className="mb-1 font-semibold">{purchaseResult.sackCode}{purchaseResult.sackReference ? ` · ${purchaseResult.sackReference}` : ""}</p>}
              <strong>Purchase successfully recorded.</strong> Voucher #{purchaseResult.voucherId} ·{" "}
              {purchaseResult.items.length} variants · {purchaseResult.currency} {purchaseResult.purchaseTotal} credited
              to supplier.
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {purchaseResult && (
              <Button type="button" variant="outline" onClick={startNextDelivery}>
                New supplier import
              </Button>
            )}
            {purchaseResult && receiptLabelItems.length > 0 && (
              <Button type="button" variant="outline" onClick={() => setReceiptLabelsOpen(true)}>
                <Printer className="mr-2 h-4 w-4" />
                Print sack labels
              </Button>
            )}
            <Button
              type="button"
              disabled={!readyForPosting || saveMutation.isPending || Boolean(purchaseResult)}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending
                ? "Processing…"
                : purchaseResult
                  ? "Purchase recorded"
                  : "Confirm supplier purchase"}
            </Button>
          </div>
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
