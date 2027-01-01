// Extracted from ./BarcodeManager.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { apiGetFresh } from "@/lib/api/request";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useStockReportColumnMenus, type StockReportColumn } from "../stock-ledger/stockReportColumnMenus";
import { type PendingBarcode, barcodeLabelDocument, LABEL_IMAGES_WAIT_MS } from "./barcodeLabelDocument";
import { printDocument } from "@/lib/printDocument";
import { barcodeManagerText as t, barcodeManagerText } from "@/i18n/catalog/barcode-manager";

const pendingColumns: StockReportColumn<PendingBarcode>[] = [
  {
    id: "barcode",
    get label() {
      return barcodeManagerText("barcode-manager.barcode");
    },
    kind: "text",
    value: (b) => b.barcode,
  },
  {
    id: "status",
    get label() {
      return barcodeManagerText("barcode-manager.status");
    },
    kind: "text",
    value: (b) =>
      b.printed ? barcodeManagerText("barcode-manager.printed") : barcodeManagerText("barcode-manager.notPrinted"),
  },
  {
    id: "created",
    get label() {
      return barcodeManagerText("barcode-manager.created");
    },
    kind: "date",
    value: (b) => b.createdAt?.slice(0, 10) || null,
  },
];
const usedColumns: StockReportColumn<PendingBarcode>[] = [
  pendingColumns[0],
  {
    id: "status",
    get label() {
      return barcodeManagerText("barcode-manager.status");
    },
    kind: "text",
    value: () => barcodeManagerText("barcode-manager.inInventory"),
  },
  pendingColumns[2],
];

const isPendingBarcodeRow = (row: PendingBarcode | null, companyId: number) =>
  !!row &&
  row.companyId === companyId &&
  Number.isSafeInteger(row.id) &&
  typeof row.barcode === "string" &&
  typeof row.printed === "boolean" &&
  typeof row.used === "boolean";

/** The first-column barcodes of a sheet, skipping a "Barcode" header row and blank cells. */
function barcodesFromSheetRows(rows: unknown[][]): string[] {
  const barcodeList: string[] = [];
  rows.forEach((row, index) => {
    const firstCell = row[0];
    if (index === 0 && typeof firstCell === "string" && firstCell.toLowerCase().includes("barcode")) return;
    const barcode = firstCell == null ? "" : String(firstCell).trim();
    if (barcode) barcodeList.push(barcode);
  });
  return barcodeList;
}

/** The company's pending barcodes; refuses rows of another company, malformed rows and repeated ids. */
async function loadPendingBarcodes(companyId: number, signal: AbortSignal): Promise<PendingBarcode[]> {
  const snapshot = captureCompanyReadSnapshot();
  const payload = await apiGetFresh<PendingBarcode[]>(
    API.pendingBarcodes.root.path,
    barcodeManagerText("barcode-manager.unableToLoadBarcodes"),
    {
      signal,
    }
  );
  assertCompanyReadSnapshot(snapshot);
  if (!Array.isArray(payload) || !payload.every((row) => isPendingBarcodeRow(row, companyId))) {
    throw new Error(barcodeManagerText("barcode-manager.invalidBarcodeCompanyOr"));
  }
  if (new Set(payload.map((row) => row.id)).size !== payload.length)
    throw new Error(barcodeManagerText("barcode-manager.duplicateBarcodeRows"));
  return payload;
}

export function useBarcodeManagerState() {
  const {
    selectedCompany,
    isLoading: companyLoading,
    isCheckingCompanySession,
    isSyncingCompany,
    error: companyError,
  } = useCompany();
  const scopeReady =
    !!selectedCompany?.id && !companyLoading && !isCheckingCompanySession && !isSyncingCompany && !companyError;
  const { toast } = useToast();
  const { formatDisplayDate } = useDateFormat();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role]);
  const [savedSelection, setSavedSelection] = useState<{ scope: string; ids: number[] }>({ scope, ids: [] });
  const [usedLimit, setUsedLimit] = useState(10);
  if (savedSelection.scope !== scope) {
    setSavedSelection({ scope, ids: [] });
    setUsedLimit(10);
  }
  const setSelectedIds = (ids: number[]) => setSavedSelection({ scope, ids });
  const rawSelectedIds = savedSelection.scope === scope ? savedSelection.ids : [];
  const [manualBarcode, setManualBarcode] = useState("");

  const list = useQuery<PendingBarcode[]>({
    queryKey: [API.pendingBarcodes.root.path, selectedCompany?.id, selectedCompany?.role],
    enabled: scopeReady,
    queryFn: ({ signal }) => loadPendingBarcodes(Number(selectedCompany?.id), signal),
  });
  const ready = scopeReady && list.isSuccess && !list.isFetching && !list.isError && !list.isPlaceholderData;
  const barcodes = ready ? list.data : [];
  const isLoading = !scopeReady || list.isLoading || list.isFetching;
  const isError = list.isError;
  const refetch = list.refetch;
  if (!ready && savedSelection.ids.length) setSavedSelection({ scope, ids: [] });

  const unusedBarcodes = barcodes.filter((b) => !b.used);
  const usedBarcodes = barcodes.filter((b) => b.used);
  const pendingMenus = useStockReportColumnMenus(
    unusedBarcodes,
    pendingColumns,
    JSON.stringify([scope, ready]),
    "barcode-pending",
    () => setSelectedIds([])
  );
  const usedMenus = useStockReportColumnMenus(
    usedBarcodes,
    usedColumns,
    JSON.stringify([scope, ready]),
    "barcode-used",
    () => setUsedLimit(10)
  );
  const visibleUnusedBarcodes = pendingMenus.filteredRows;
  const visibleIds = new Set(visibleUnusedBarcodes.map((b) => b.id));
  const selectedIds = rawSelectedIds.filter((id) => visibleIds.has(id));
  const visibleUsedBarcodes = usedMenus.filteredRows.slice(0, usedLimit);

  const { importBarcodes, addBarcode, deleteBarcode } = useDeleteBarcode(selectedCompany, toast, setManualBarcode);

  const markAsPrinted = useSaveAction({
    mutationFn: async (ids: number[]) => {
      return await apiRequest("PATCH", "/api/pending-barcodes/mark-printed", { ids });
    },
    invalidate: [[API.pendingBarcodes.root.path, selectedCompany?.id]],
    success: t("barcode-manager.markedPrinted"),
    onSaved: () => setSelectedIds([]),
    errorTitle: t("barcode-manager.updateFailed"),
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const { read, utils } = await import("@/lib/excelHelper");
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = await read(data);
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const jsonData = utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];

        const barcodeList = barcodesFromSheetRows(jsonData);

        if (barcodeList.length > 0) {
          importBarcodes.mutate(barcodeList);
        } else {
          toast({ title: t("barcode-manager.noBarcodesFoundFile"), variant: "destructive" });
        }
      } catch {
        toast({ title: t("barcode-manager.errorReadingFile"), variant: "destructive" });
      }
    };
    reader.readAsArrayBuffer(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handlePrint = () => {
    const toPrint =
      selectedIds.length > 0
        ? visibleUnusedBarcodes.filter((b) => selectedIds.includes(b.id))
        : visibleUnusedBarcodes.filter((b) => !b.printed);

    if (toPrint.length === 0) {
      toast({ title: t("barcode-manager.noBarcodesPrint"), variant: "destructive" });
      return;
    }

    // The page cannot print itself: the security policy blocks its inline script.
    if (!printDocument(barcodeLabelDocument(toPrint), { fallbackMs: LABEL_IMAGES_WAIT_MS })) return;

    markAsPrinted.mutate(toPrint.map((b) => b.id));
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(visibleUnusedBarcodes.map((b) => b.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: number, checked: boolean) => {
    if (checked) {
      if (visibleIds.has(id)) setSelectedIds([...new Set([...selectedIds, id])]);
    } else {
      setSelectedIds(selectedIds.filter((i) => i !== id));
    }
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualBarcode.trim()) {
      addBarcode.mutate(manualBarcode.trim());
    }
  };

  return {
    pendingMenus,
    usedMenus,
    visibleUnusedBarcodes,
    visibleUsedBarcodes,
    showMoreUsed: () => setUsedLimit((limit) => limit + 50),
    selectedCompany,
    formatDisplayDate,
    fileInputRef,
    selectedIds,
    setSelectedIds,
    manualBarcode,
    setManualBarcode,
    isLoading,
    isError,
    barcodes,
    refetch,
    deleteBarcode,
    handleFileUpload,
    handlePrint,
    handleSelectAll,
    handleSelectOne,
    handleManualAdd,
    unusedBarcodes,
    usedBarcodes,
  };
}

function useDeleteBarcode(
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  toast: ReturnType<typeof useToast>["toast"],
  setManualBarcode: React.Dispatch<React.SetStateAction<string>>
) {
  const importBarcodes = useMutation({
    mutationFn: async (barcodeList: string[]) => {
      return await apiRequest("POST", "/api/pending-barcodes/import", {
        barcodes: barcodeList.map((b) => ({ barcode: b })),
      });
    },
    onSuccess: async (res) => {
      const data = (await res.json()) as { count: number };
      void queryClient.invalidateQueries({ queryKey: [API.pendingBarcodes.root.path, selectedCompany?.id] });
      toast({ title: t("barcode-manager.importedBarcodes", { count: String(data.count) }) });
    },
    onError: saveErrorToast(toast, { title: t("barcode-manager.importFailed") }),
  });

  const addBarcode = useSaveAction({
    mutationFn: async (barcode: string) => {
      return await apiRequest("POST", API.pendingBarcodes.root.path, { barcode });
    },
    invalidate: [[API.pendingBarcodes.root.path, selectedCompany?.id]],
    success: t("barcode-manager.barcodeAdded"),
    onSaved: () => setManualBarcode(""),
    errorTitle: t("barcode-manager.errorAddingBarcode"),
  });

  const deleteBarcode = useSaveAction({
    mutationFn: async (id: number) => {
      return await apiRequest("DELETE", `${API.pendingBarcodes.root.path}/${id}`, {});
    },
    invalidate: [[API.pendingBarcodes.root.path, selectedCompany?.id]],
    success: t("barcode-manager.barcodeDeleted"),
    errorTitle: t("barcode-manager.deleteFailed"),
  });
  return { importBarcodes, addBarcode, deleteBarcode };
}
