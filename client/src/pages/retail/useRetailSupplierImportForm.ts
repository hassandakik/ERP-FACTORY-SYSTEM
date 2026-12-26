// Extracted from ./RetailSupplierImportDialog.tsx to keep that module under the source-size cap.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import {
  buildRetailSupplierReceiptLabelItems,
  type RetailSupplierReceiptLabelItem,
} from "./retailSupplierReceiptLabels";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { getJson, type Location } from "./retailInventoryTypes";
import { type RetailSupplierImportRow, summarizeRetailSupplierImport } from "./retailSupplierImportDraft";
import { localISODate } from "./retailSupplierImportSpreadsheet";
import {
  retailSupplierCatalogPreviewPolicy,
  resolveRetailSupplierInvoiceReference,
  type CatalogPreview,
  type SupplierOption,
  type SupplierPurchaseResult,
} from "./retailSupplierImportTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

/** A fresh idempotency key for one supplier stock import. */
function newSupplierImportKey() {
  return `retail-supplier-${
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
  }`;
}

/** Refresh the catalog, stock, supplier and accounting views a recorded supplier purchase changes. */
function refreshAfterSupplierPurchase(companyId: number) {
  void queryClient.invalidateQueries({ queryKey: ["retail-products"] });
  void queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] });
  void queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] });
  void queryClient.invalidateQueries({ queryKey: ["retail-brands"] });
  void queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] });
  void queryClient.invalidateQueries({ queryKey: ["retail-supplier-import-history"] });
  void queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/accounts"] });
  void invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId);
  void invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId);
}

export function useRetailSupplierImportForm(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { open, onOpenChange } = props;
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id ?? 0;
  const enabled = open && selectedCompany?.companyType === "retail";
  const { toast } = useToast();

  const [supplierId, setSupplierId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [exchangeRate, setExchangeRate] = useState("");
  const [importKey, setImportKey] = useState(newSupplierImportKey);
  const [uploadProgress, setUploadProgress] = useState("");
  const [purchaseResult, setPurchaseResult] = useState<SupplierPurchaseResult | null>(null);
  const [receiptLabelItems, setReceiptLabelItems] = useState<RetailSupplierReceiptLabelItem[]>([]);
  const [receiptLabelsOpen, setReceiptLabelsOpen] = useState(false);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoiceFileError, setInvoiceFileError] = useState("");
  const uploadedInvoiceCache = useRef<{ file: File; id: number } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [postingError, setPostingError] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(localISODate);
  const [sackReference, setSackReference] = useState("");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<RetailSupplierImportRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const [showProblemsOnly, setShowProblemsOnly] = useState(false);

  useEffect(() => {
    setSupplierId("");
    setLocationId("");
    setInvoiceDate(localISODate());
    setSackReference("");
    setCurrency("USD");
    setExchangeRate("");
    setShowProblemsOnly(false);
    setFileName("");
    setRows([]);
    setFileError("");
    setPurchaseResult(null);
    setReceiptLabelItems([]);
    setReceiptLabelsOpen(false);
    setInvoiceFile(null);
    setInvoiceFileError("");
    uploadedInvoiceCache.current = null;
    setHistoryOpen(false);
    setPostingError("");
    setImportKey(newSupplierImportKey());
  }, [companyId]);

  const { data: suppliers = [], isError: suppliersFailed } = useQuery<SupplierOption[]>({
    queryKey: ["retail-supplier-import-suppliers", companyId],
    queryFn: () => getJson(API.suppliers.list.path),
    enabled,
  });
  const { data: locations = [], isError: locationsFailed } = useQuery<Location[]>({
    queryKey: ["retail-locations", companyId],
    queryFn: () => getJson(API.locations.list.path),
    enabled,
  });
  const summary = useMemo(() => summarizeRetailSupplierImport(rows), [rows]);
  const {
    data: catalogPreview,
    isFetching: catalogChecking,
    isError: catalogFailed,
    refetch: recheckCatalog,
  } = useQuery<CatalogPreview>({
    queryKey: ["retail-supplier-catalog-preview", companyId, rows],
    queryFn: async () => loadCatalogPreview(rows),
    enabled: enabled && rows.length > 0 && summary.invalidRows === 0,
    ...retailSupplierCatalogPreviewPolicy,
  });
  const needsRate = currency !== "USD";
  const validRate = !needsRate || (Number.isFinite(Number(exchangeRate)) && Number(exchangeRate) > 0);
  const resolvedInvoiceReference = resolveRetailSupplierInvoiceReference("", false, importKey);
  const resolveHasMissingContext = () =>
    !supplierId ||
    !locationId ||
    !invoiceDate.trim() ||
    !resolvedInvoiceReference ||
    /^SACK-ID-/i.test(sackReference.trim()) ||
    !validRate ||
    Boolean(invoiceFileError);
  const hasMissingContext = resolveHasMissingContext();
  const readyForPosting =
    rows.length > 0 &&
    !busy &&
    !summary.invalidRows &&
    !hasMissingContext &&
    Boolean(catalogPreview) &&
    !catalogChecking &&
    !catalogFailed &&
    !catalogPreview?.summary.conflicts;
  const showSavedPurchase = (result: SupplierPurchaseResult) => {
    setPurchaseResult(result);
    setPostingError("");
    setUploadProgress("");
    try {
      const labels = buildRetailSupplierReceiptLabelItems(result.items, rows);
      setReceiptLabelItems(labels);
      if (labels.length) setReceiptLabelsOpen(true);
    } catch (error) {
      toast({
        title: t("retail.useRetailSupplierImportForm.purchaseRecordedBarcodeLabelsNeedReview"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
    refreshAfterSupplierPurchase(companyId);
    toast({
      title: result.replayed
        ? retailText("retail.purchaseAlreadyRecorded")
        : retailText("retail.supplierStockReceived"),
      description: result.voucherId
        ? retailText("retail.voucherSupplierPayable", {
            voucherId: result.voucherId,
            currency: result.currency,
            purchaseTotal: result.purchaseTotal,
          })
        : retailText("retail.stockReceipt0No", { operationId: result.operationId, currency: result.currency }),
    });
  };
  return {
    busy,
    catalogChecking,
    catalogFailed,
    catalogPreview,
    companyId,
    currency,
    exchangeRate,
    fileError,
    fileName,
    historyOpen,
    importKey,
    invoiceDate,
    sackReference,
    invoiceFile,
    invoiceFileError,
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
    resolvedInvoiceReference,
    receiptLabelItems,
    receiptLabelsOpen,
    rows,
    selectedCompany,
    setBusy,
    setCurrency,
    setExchangeRate,
    setFileError,
    setFileName,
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
    setRows,
    setShowProblemsOnly,
    setSupplierId,
    setUploadProgress,
    showProblemsOnly,
    showSavedPurchase,
    summary,
    supplierId,
    suppliers,
    suppliersFailed,
    toast,
    uploadProgress,
    uploadedInvoiceCache,
    validRate,
  };
}

async function loadCatalogPreview(rows: RetailSupplierImportRow[]) {
  const response = await apiRequest("POST", "/api/retail/supplier-import/catalog-preview", {
    rows: rows.map((row) => ({
      rowNumber: row.rowNumber,
      name: row.name,
      brand: row.brand,
      category: row.category,
      size: row.size,
      color: row.color,
      sku: row.sku,
      barcode: row.barcode,
    })),
  });
  return response.json();
}
