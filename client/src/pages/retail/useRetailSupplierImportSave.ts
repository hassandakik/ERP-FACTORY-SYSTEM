// Extracted from ./RetailSupplierImportDialog.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { RetailSupplierPurchaseDetail } from "./RetailSupplierImportHistory";
import type { SupplierPurchaseResult } from "./retailSupplierImportTypes";
import { confirmAction } from "@/components/ConfirmHost";
import { useRetailSupplierImportForm } from "./useRetailSupplierImportForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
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
      if (!response.ok) throw new Error("Could not check receipt status");
      const saved = (await response.json()) as RetailSupplierPurchaseDetail;
      if (!saved.movementsMatch || !saved.barcodesMatch) {
        setPostingError(
          "Purchase was recorded, but its receipt identity or stock movements need review. See import history before reprinting."
        );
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

  const saveMutation = useMutation<SupplierPurchaseResult>({
    mutationFn: async () => {
      if (!readyForPosting || !catalogPreview)
        throw new Error("Resolve all import validation errors before confirming");
      const confirmed = await confirmAction({
        title: "Receive these items from the supplier?",
        description:
          summary.totalCost === 0
            ? "This records the stock receipt without a financial posting."
            : "This posts the inventory and supplier credit voucher.",
        details: [
          { label: "Items", value: summary.totalUnits },
          { label: "Supplier", value: knownSupplier?.legalName || knownSupplier?.name || "—" },
        ],
        confirmText: "Receive and post",
        tone: "warning",
      });
      if (!confirmed) {
        throw new Error("Purchase confirmation cancelled");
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
          setUploadProgress("Uploading supplier invoice attachment…");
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
      setUploadProgress("Posting supplier purchase, stock, and accounting voucher…");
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
    onSuccess: (result) => showSavedPurchase(result),
    onError: (error) => {
      setUploadProgress("");
      if (error.message !== "Purchase confirmation cancelled") {
        setPostingError(error instanceof Error ? error.message : String(error));
        toast({
          title: t("retail.useRetailSupplierImportSave.supplierPurchaseNotPosted"),
          description: error instanceof Error ? error.message : String(error),
          variant: "destructive",
        });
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
    throw new Error(uploadResult.message || "Supplier invoice could not be uploaded");
  }
}
