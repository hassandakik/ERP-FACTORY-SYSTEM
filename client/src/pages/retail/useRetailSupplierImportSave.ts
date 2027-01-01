// Extracted from ./RetailSupplierImportDialog.tsx to keep that module under the source-size cap.
import { apiRequest } from "@/lib/queryClient";
import type { RetailSupplierPurchaseDetail } from "./RetailSupplierImportHistory";
import type { SupplierPurchaseResult } from "./retailSupplierImportTypes";
import { confirmAction } from "@/components/ConfirmHost";
import { useRetailSupplierImportForm } from "./useRetailSupplierImportForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
export { useRetailSupplierImportSpreadsheet } from "./useRetailSupplierImportSpreadsheet";

export function useRetailSupplierImportSave({
  catalogPreview,
  currency,
  exchangeRate,
  importKey,
  invoiceDate,
  sackReference,
  invoiceFile,
  resolvedInvoiceReference,
  locationId,
  locations,
  needsRate,
  readyForPosting,
  rows,
  setFileError,
  setFileName,
  setImportKey,
  setSackReference,
  setInvoiceFile,
  setInvoiceFileError,
  setPostingError,
  setPurchaseResult,
  setReceiptLabelItems,
  setReceiptLabelsOpen,
  setRows,
  setShowProblemsOnly,
  setUploadProgress,
  showSavedPurchase,
  summary,
  supplierId,
  suppliers,
  toast,
  uploadedInvoiceCache,
}: Pick<
  Awaited<ReturnType<typeof useRetailSupplierImportForm>>,
  | "catalogPreview"
  | "currency"
  | "exchangeRate"
  | "importKey"
  | "invoiceDate"
  | "sackReference"
  | "invoiceFile"
  | "resolvedInvoiceReference"
  | "locationId"
  | "locations"
  | "needsRate"
  | "readyForPosting"
  | "rows"
  | "setFileError"
  | "setFileName"
  | "setImportKey"
  | "setSackReference"
  | "setInvoiceFile"
  | "setInvoiceFileError"
  | "setPostingError"
  | "setPurchaseResult"
  | "setReceiptLabelItems"
  | "setReceiptLabelsOpen"
  | "setRows"
  | "setShowProblemsOnly"
  | "setUploadProgress"
  | "showSavedPurchase"
  | "summary"
  | "supplierId"
  | "suppliers"
  | "toast"
  | "uploadedInvoiceCache"
>) {
  const { t } = useModuleTranslation(retailCatalog);

  /** Inspect the durable receipt identity after a lost network response. Never submit stock again here. */
  const checkPurchaseStatus = async () => {
    try {
      const response = await fetch(`/api/retail/supplier-import/requests/${encodeURIComponent(importKey)}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (response.status === 404) {
        toast({
          title: t("retail.useRetailSupplierImportSave.noCommittedReceiptFound"),
          description: t("retail.useRetailSupplierImportSave.thePurchaseIsNotRecordedUnder"),
        });
        return;
      }
      if (!response.ok) throw new Error(retailText("retail.couldNotCheckReceipt"));
      const saved = (await response.json()) as RetailSupplierPurchaseDetail;
      if (!saved.movementsMatch || !saved.barcodesMatch) {
        setPostingError(retailText("retail.purchaseWasRecordedBut"));
        setPurchaseResult({
          replayed: true,
          operationId: saved.operationId,
          sackCode: saved.sackCode,
          sackReference: saved.sackReference,
          voucherId: saved.voucherId,
          purchaseTotal: saved.purchaseTotal,
          baseTotal: saved.baseTotal,
          currency: saved.currency,
          items: saved.items,
        });
        setReceiptLabelItems([]);
        setReceiptLabelsOpen(false);
        return;
      }
      showSavedPurchase({
        replayed: true,
        operationId: saved.operationId,
        sackCode: saved.sackCode,
        sackReference: saved.sackReference,
        voucherId: saved.voucherId,
        purchaseTotal: saved.purchaseTotal,
        baseTotal: saved.baseTotal,
        currency: saved.currency,
        items: saved.items,
      });
    } catch (error) {
      toast({
        title: t("retail.useRetailSupplierImportSave.receiptStatusCheckFailed"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const startNextDelivery = () => {
    setPurchaseResult(null);
    setReceiptLabelItems([]);
    setReceiptLabelsOpen(false);
    setRows([]);
    setFileName("");
    setSackReference("");
    setInvoiceFile(null);
    setInvoiceFileError("");
    uploadedInvoiceCache.current = null;
    setFileError("");
    setShowProblemsOnly(false);
    setPostingError("");
    setImportKey(`retail-supplier-${crypto.randomUUID()}`);
  };

  const saveMutation = useSaveAction<SupplierPurchaseResult>({
    mutationFn: async () => {
      if (!readyForPosting || !catalogPreview) throw new Error(retailText("retail.resolveAllImportValidation"));
      const confirmed = await confirmAction({
        title: retailText("retail.receiveTheseItemsFrom"),
        description:
          summary.totalCost === 0
            ? retailText("retail.thisRecordsTheStock")
            : retailText("retail.thisPostsTheInventory"),
        details: [
          { label: retailText("retail.items"), value: summary.totalUnits },
          { label: retailText("retail.supplier2"), value: knownSupplier?.legalName || knownSupplier?.name || "—" },
        ],
        confirmText: retailText("retail.receiveAndPost"),
        tone: "warning",
      });
      if (!confirmed) {
        throw new Error(retailText("retail.purchaseConfirmationCancelled"));
      }
      const lines = [];
      for (const row of rows) {
        lines.push({
          rowNumber: row.rowNumber,
          name: row.name,
          category: row.category,
          brand: row.brand,
          color: row.color || "Default",
          size: row.size || "One Size",
          quantity: row.quantity,
          costPrice: row.costPrice,
          sellingPrice: row.sellingPrice,
          barcode: row.barcode,
          sku: row.sku,
          description: row.description,
          imageUrls: [],
        });
      }
      let invoiceFileId: number | null = null;
      if (invoiceFile) {
        if (uploadedInvoiceCache.current?.file === invoiceFile) {
          invoiceFileId = uploadedInvoiceCache.current.id;
        } else {
          setUploadProgress(retailText("retail.uploadingSupplierInvoiceAttach"));
          const formData = new FormData();
          formData.append("file", invoiceFile);
          const uploadResponse = await fetch("/api/files/upload", {
            method: "POST",
            credentials: "include",
            body: formData,
          });
          const uploadResult = (await uploadResponse.json().catch(() => ({}))) as { id?: number; message?: string };
          validateInvoiceUpload(uploadResponse, uploadResult);
          invoiceFileId = uploadResult.id;
          uploadedInvoiceCache.current = { file: invoiceFile, id: invoiceFileId };
        }
      }
      setUploadProgress(retailText("retail.postingSupplierPurchaseStock"));
      const response = await apiRequest("POST", "/api/retail/supplier-import/confirm", {
        idempotencyKey: importKey,
        supplierId: Number(supplierId),
        locationId: Number(locationId),
        invoiceReference: resolvedInvoiceReference,
        sackReference: sackReference.trim(),
        invoiceDate,
        currency,
        partialReceipt: false,
        deliveryReference: "",
        invoiceFileId,
        exchangeRate: needsRate ? (1 / Number(exchangeRate)).toFixed(10) : "1",
        lines,
      });
      return response.json();
    },
    onSaved: (result) => showSavedPurchase(result),
    errorTitle: shownOnScreen, // The dialog keeps the reason, and an unconfirmed purchase is not a failure.
    onFailed: (error) => {
      setUploadProgress("");
      if (error.message !== retailText("retail.purchaseConfirmationCancelled")) {
        const title = t("retail.useRetailSupplierImportSave.supplierPurchaseNotPosted");
        const description = error instanceof Error ? error.message : String(error);
        setPostingError(description);
        toast({ title, description, variant: "destructive" });
      }
    },
  });

  const knownSupplier = suppliers.find((supplier) => String(supplier.id) === supplierId);
  const knownLocation = locations.find((location) => String(location.id) === locationId);
  return { checkPurchaseStatus, knownLocation, knownSupplier, saveMutation, startNextDelivery };
}

function validateInvoiceUpload(
  uploadResponse: Response,
  uploadResult: { id?: number; message?: string }
): asserts uploadResult is { id: number } {
  if (!uploadResponse.ok || !uploadResult.id) {
    throw new Error(uploadResult.message || retailText("retail.supplierInvoiceCouldNot"));
  }
}
