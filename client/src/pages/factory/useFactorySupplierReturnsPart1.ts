// Extracted from ./useFactorySupplierReturns.ts
import Decimal from "decimal.js";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { getSupplierReturnsCopy } from "@/i18n/supplierReturnsTranslations";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { type PostedSupplierReturnRow } from "./erpSupplierReturnPostedWorkbook";
import { isValidSupplierReturnQuantity } from "./supplierReturnQuantityValidation";
import { validateSupplierReturnAllocations, type EditableAllocation } from "./supplierReturnAllocationReview";

export interface Candidate {
  offloadItemId: number;
  offloadId: number;
  containerId: number;
  containerNumber: string;
  supplierId: number | null;
  supplierName: string | null;
  stockItemId: number;
  locationId: number;
  supplierCount: number;
  currencyCount: number;
  currency: string | null;
  code: string;
  name: string;
  originalQty: string;
  returnedQty: string;
  remainingQty: string;
  availableQty: string;
  unitPurchaseCost: string;
  unitLandedCost: string;
  averageCost: string;
}

export interface PreviewRow {
  row: number;
  code: string;
  quantity: string;
  status: string;
  suggestedOffloadItemId: number | null;
  allocations?: EditableAllocation[];
  allocatedQty?: string;
  unallocatedQty?: string;
  candidates: Candidate[];
}

export interface HistoryRow {
  id: number;
  returnDate: string;
  fileName: string | null;
  reason: string | null;
  createdBy: string | null;
  totalQty: string;
  supplierCreditUsd: string;
  inventoryReductionUsd: string;
  lineCount: number;
}

export function useFactorySupplierReturnsPart1() {
  const { selectedCompany } = useCompany();
  const { language } = useApplicationLanguage();
  const copy = getSupplierReturnsCopy(language);
  const { toast } = useToast();
  const [sourceFile, setSourceFile] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualQty, setManualQty] = useState("1");
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [previewSupplierId, setPreviewSupplierId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportingBatch, setExportingBatch] = useState<number | null>(null);
  const suppliers = useQuery<{ rows: Array<{ id: number; name: string }> }>({
    queryKey: ["/api/erp/supplier-returns/suppliers", selectedCompany?.id],
    enabled: !!selectedCompany,
    queryFn: async () => (await apiRequest("GET", "/api/erp/supplier-returns/suppliers")).json(),
  });
  // Retry the same financial operation after a network error, never create a second posting.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [rawRows, setRawRows] = useState<Array<{ code: string; quantity: string }>>([]);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [allocations, setAllocations] = useState<Record<number, EditableAllocation[]>>({});
  const [reason, setReason] = useState("");
  const [returnDate, setReturnDate] = useState(() => {
    const now = new Date();
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
  });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ id: number; totalQty?: string; replayed?: boolean } | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<number | null>(null);
  const [detailRows, setDetailRows] = useState<PostedSupplierReturnRow[]>([]);
  useEffect(() => {
    setSourceFile("");
    setManualCode("");
    setManualQty("1");
    setSupplierId(null);
    setPreviewSupplierId(null);
    setRawRows([]);
    setPreview([]);
    setAllocations({});
    setConfirm(false);
    setReceipt(null);
    setRequestKey(crypto.randomUUID());
  }, [selectedCompany?.id]);

  const history = useQuery<{ rows: HistoryRow[] }>({
    queryKey: ["/api/erp/supplier-returns/history", selectedCompany?.id],
    enabled: !!selectedCompany,
    queryFn: async () => (await apiRequest("GET", "/api/erp/supplier-returns/history")).json(),
  });

  const combined = useMemo(() => validateSupplierReturnAllocations(preview, allocations), [preview, allocations]);
  const ready = preview.length > 0 && previewSupplierId === supplierId && combined.valid;
  const totalBales = preview.reduce((total, row) => total.plus(row.quantity), new Decimal(0)).toFixed(3);
  function changeAllocation(row: number, index: number, change: Partial<EditableAllocation>) {
    setAllocations((current) => ({
      ...current,
      [row]: (current[row] ?? []).map((line, at) => (at === index ? { ...line, ...change } : line)),
    }));
    setConfirm(false);
  }
  function addAllocation(row: number) {
    setAllocations((current) => ({
      ...current,
      [row]: [...(current[row] ?? []), { offloadItemId: 0, quantity: "" }],
    }));
    setConfirm(false);
  }
  function removeAllocation(row: number, index: number) {
    setAllocations((current) => ({
      ...current,
      [row]: (current[row] ?? []).filter((_, at) => at !== index),
    }));
    setConfirm(false);
  }
  function addManual() {
    const code = manualCode.trim();
    const qty = manualQty.trim();
    if (
      !code ||
      code.length > 50 ||
      !isValidSupplierReturnQuantity(qty) ||
      Number(qty) <= 0 ||
      rawRows.length >= 1000
    ) {
      toast({ title: copy.invalidManual, variant: "destructive" });
      return;
    }
    setRawRows((current) => [...current, { code, quantity: qty }]);
    setManualCode("");
    setManualQty("1");
    setSourceFile("");
    setPreview([]);
    setPreviewSupplierId(null);
    setAllocations({});
    setReceipt(null);
    setConfirm(false);
    setRequestKey(crypto.randomUUID());
  }
  return {
    language,
    copy,
    toast,
    sourceFile,
    setSourceFile,
    manualCode,
    setManualCode,
    manualQty,
    setManualQty,
    supplierId,
    setSupplierId,
    previewSupplierId,
    setPreviewSupplierId,
    exporting,
    setExporting,
    exportingBatch,
    setExportingBatch,
    suppliers,
    requestKey,
    setRequestKey,
    rawRows,
    setRawRows,
    preview,
    setPreview,
    setAllocations,
    reason,
    setReason,
    returnDate,
    setReturnDate,
    confirm,
    setConfirm,
    busy,
    setBusy,
    receipt,
    setReceipt,
    selectedBatch,
    setSelectedBatch,
    detailRows,
    setDetailRows,
    history,
    combined,
    ready,
    totalBales,
    changeAllocation,
    addAllocation,
    removeAllocation,
    addManual,
  };
}
