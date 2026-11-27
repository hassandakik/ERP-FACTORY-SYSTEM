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
    deliveryReference,
    exchangeRate,
    fileError,
    fileName,
    handlePhotoArchive,
    handleSpreadsheet,
    historyOpen,
    imageIssueCount,
    imageMatchedCount,
    imageMatches,
    importKey,
    invoiceDate,
    invoiceFile,
    invoiceFileError,
    invoiceReference,
    knownLocation,
    knownSupplier,
    locationId,
    locations,
    locationsFailed,
    needsRate,
    onOpenChange,
    open,
    partialReceipt,
    photoArchive,
    photoArchiveName,
    photoBusy,
    photoError,
    photoPreviewUrls,
    postingError,
    purchaseResult,
    readyForPosting,
    recheckCatalog,
    resolvedInvoiceReference,
    receiptLabelItems,
    receiptLabelsOpen,
    rows,
    saveMutation,
    setCurrency,
    setDeliveryReference,
    setExchangeRate,
    setHistoryOpen,
    setImportKey,
    setInvoiceDate,
    setInvoiceFile,
    setInvoiceFileError,
    setInvoiceReference,
    setLocationId,
    setPartialReceipt,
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
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
            <strong>Supplier stock import.</strong> Confirming receives additional units, posts the inventory debit and
            supplier payable credit together, then opens the barcode label dialog with one label per unit received (in
            printable batches). An unused Retail company can automatically initialize a zero inventory opening on its
            first purchase today. Companies with existing stock or accounting history must apply a reviewed opening first.
          </div>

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
            invoiceReference={invoiceReference}
            setInvoiceReference={setInvoiceReference}
            invoiceDate={invoiceDate}
            setInvoiceDate={setInvoiceDate}
            currency={currency}
            setCurrency={setCurrency}
            partialReceipt={partialReceipt}
            setPartialReceipt={setPartialReceipt}
            setDeliveryReference={setDeliveryReference}
            setPostingError={setPostingError}
            deliveryReference={deliveryReference}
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
            fileName={fileName}
            photoBusy={photoBusy}
            handlePhotoArchive={handlePhotoArchive}
            photoArchiveName={photoArchiveName}
            photoArchive={photoArchive}
            photoError={photoError}
            fileError={fileError}
          />

          {rows.length > 0 && (
            <RetailSupplierImportPreview
              rows={rows}
              summary={summary}
              currency={currency}
              imageMatches={imageMatches}
              imageMatchedCount={imageMatchedCount}
              imageIssueCount={imageIssueCount}
              catalogPreview={catalogPreview}
              catalogChecking={catalogChecking}
              catalogFailed={catalogFailed}
              onRecheckCatalog={() => void recheckCatalog()}
              knownSupplier={knownSupplier}
              knownLocation={knownLocation}
              invoiceReference={resolvedInvoiceReference}
              invoiceDate={invoiceDate}
              purchaseRecorded={Boolean(purchaseResult)}
              showProblemsOnly={showProblemsOnly}
              onToggleProblemsOnly={() => setShowProblemsOnly((value) => !value)}
              photoPreviewUrls={photoPreviewUrls}
              readyForPosting={readyForPosting}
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
                    Your Excel and uploaded pictures are retained for retry. Check whether the previous request posted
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
              <strong>Purchase successfully recorded.</strong> Voucher #{purchaseResult.voucherId} ·{" "}
              {purchaseResult.items.length} variants · {purchaseResult.currency} {purchaseResult.purchaseTotal} credited
              to supplier.
              <p className="text-xs text-muted-foreground">
                Barcodes are saved. You can print or skip received-unit labels without affecting the posted stock or
                supplier balance.
              </p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {purchaseResult && (
              <Button type="button" variant="outline" onClick={startNextDelivery}>
                {partialReceipt ? "Start next delivery" : "New supplier import"}
              </Button>
            )}
            {purchaseResult && receiptLabelItems.length > 0 && (
              <Button type="button" variant="outline" onClick={() => setReceiptLabelsOpen(true)}>
                <Printer className="mr-2 h-4 w-4" />
                Print received labels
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
        currency="USD"
        purpose="supplier-receipt"
      />
    </>
  );
}
