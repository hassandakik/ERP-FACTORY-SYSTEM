// Extracted from ./useSupplierProfitCheckModel.tsx to keep that module under the source-size cap.
import { loadStyledSheets } from "@/lib/exportFile";
import { useCallback, useEffect, useMemo } from "react";
import { apiRequest } from "@/lib/queryClient";
import {
  errorMessage,
  useSupplierProfitCheckState,
  type ImportPreview,
  type ImportedPriceRow,
} from "./useSupplierProfitCheckState";
import { useSupplierProfitCheckImportConfirm } from "./useSupplierProfitCheckImportConfirm";
import { supplierprofitcheckText } from "@/i18n/catalog/supplierprofitcheck";

/** Why the file could not be read. */
const parseFailedMessage = (error: unknown) => ({
  title: supplierprofitcheckText("supplierprofitcheck.failedToParseFile"),
  description: errorMessage(error, supplierprofitcheckText("supplierprofitcheck.failedToParseFile")),
  variant: "destructive" as const,
});

/** Why the import failed. */
const importFailedMessage = (error: unknown) => ({
  title: supplierprofitcheckText("supplierprofitcheck.importFailed"),
  description: errorMessage(error, supplierprofitcheckText("supplierprofitcheck.importFailed")),
  variant: "destructive" as const,
});

/** The file has no rows. */
const emptyFileMessage = () => ({
  title: supplierprofitcheckText("supplierprofitcheck.emptyFile"),
  description: supplierprofitcheckText("supplierprofitcheck.theExcelFileHas"),
  variant: "destructive" as const,
});

export function useSupplierProfitCheckItemEditing({
  duties,
  freight,
  importParsed,
  importPreview,
  otherCharges,
  periodFilter,
  qtyMap,
  queryClient,
  recordChanges,
  rows,
  saveOverrideMutation,
  selectedLocationId,
  sellPriceSource,
  setAutosaveStatus,
  setImportLoading,
  setImportParsed,
  setImportPreview,
  setImportedRows,
  setManualAvgPrices,
  setManualPoPrices,
  setQtyMap,
  setSavedProforma,
  setShowAddItemDialog,
  setShowImportDialog,
  supplierId,
  surcharge,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useSupplierProfitCheckState>>,
  | "duties"
  | "freight"
  | "importParsed"
  | "importPreview"
  | "otherCharges"
  | "periodFilter"
  | "qtyMap"
  | "queryClient"
  | "recordChanges"
  | "rows"
  | "saveOverrideMutation"
  | "selectedLocationId"
  | "sellPriceSource"
  | "setAutosaveStatus"
  | "setImportLoading"
  | "setImportParsed"
  | "setImportPreview"
  | "setImportedRows"
  | "setManualAvgPrices"
  | "setManualPoPrices"
  | "setQtyMap"
  | "setSavedProforma"
  | "setShowAddItemDialog"
  | "setShowImportDialog"
  | "supplierId"
  | "surcharge"
  | "toast"
>) {
  const handleExcelFile = useCallback(
    async (file: File) => {
      try {
        const XLSX = await loadStyledSheets();
        const data = await file.arrayBuffer();
        const workbook = XLSX.read(data, { type: "array" });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: "" }) as unknown[][];
        if (raw.length < 2) {
          toast(emptyFileMessage());
          return;
        }
        const headers = raw[0].map((heading) => String(heading).toLowerCase().trim());
        const colCode = headers.findIndex(
          (heading) => heading.includes("code") || heading === "item" || heading === "barcode"
        );
        const colCost = headers.findIndex(
          (heading) => heading.includes("cost") || heading.includes("dubai") || heading.includes("po")
        );
        const colSell = findSellColumn(headers, colCost);
        const colQty = headers.findIndex((heading) => heading.includes("qty") || heading.includes("quantity"));
        const codeIndex = colCode >= 0 ? colCode : 0;
        const parsed: ImportedPriceRow[] = [];
        for (let index = 1; index < raw.length; index += 1) {
          const row = raw[index];
          const code = String(row[codeIndex] ?? "").trim();
          if (!code) continue;
          const readPricing = () => {
            const costPrice = colCost >= 0 ? parseFloat(String(row[colCost] ?? "")) : Number.NaN;
            const sellPrice =
              colSell >= 0 && colSell !== codeIndex ? parseFloat(String(row[colSell] ?? "")) : Number.NaN;
            const qty = colQty >= 0 ? parseFloat(String(row[colQty] ?? "")) : Number.NaN;
            return { costPrice, sellPrice, qty };
          };
          const { costPrice, sellPrice, qty } = readPricing();
          parseProduct(parsed, code, costPrice, sellPrice, qty);
        }
        if (!parsed.length) {
          toast({
            title: supplierprofitcheckText("supplierprofitcheck.noValidCodesFound"),
            variant: "destructive" as const,
          });
          return;
        }
        setImportParsed(parsed);
        setImportPreview(null);
        setShowImportDialog(true);
        setImportLoading(true);
        try {
          const response = await apiRequest("POST", "/api/supplier-profit-check/import-by-codes", {
            codes: parsed.map((item) => item.code),
            supplierId: supplierId ? Number(supplierId) : undefined,
            fromDate: periodFilter.fromDate || undefined,
            toDate: periodFilter.toDate || undefined,
            sellPriceSource,
            locationId:
              sellPriceSource === "location_group" && selectedLocationId ? Number(selectedLocationId) : undefined,
          });
          setImportPreview((await response.json()) as ImportPreview);
        } catch (error: unknown) {
          toast(importFailedMessage(error));
        } finally {
          setImportLoading(false);
        }
      } catch (error: unknown) {
        toast(parseFailedMessage(error));
      }
    },
    [
      supplierId,
      periodFilter,
      sellPriceSource,
      selectedLocationId,
      toast,
      setImportLoading,
      setImportParsed,
      setImportPreview,
      setShowImportDialog,
    ]
  );

  const { handleConfirmImport, addItemMutation } = useSupplierProfitCheckImportConfirm({
    importParsed,
    importPreview,
    queryClient,
    setImportPreview,
    setImportedRows,
    setManualAvgPrices,
    setManualPoPrices,
    setQtyMap,
    setShowAddItemDialog,
    setShowImportDialog,
    supplierId,
    toast,
  });

  // These handlers are called only after the full price is committed by the
  // input (blur, Enter or Arrow navigation). Save immediately, not 800ms after
  // the first keystroke, so keyboard navigation persists each completed row.
  const handleManualPoChange = useCallback(
    (stockItemId: number, value: string) => {
      setManualPoPrices((previous) => ({ ...previous, [stockItemId]: value }));
      const number = Number(value);
      if (recordChanges.allowed && value.trim() && Number.isFinite(number) && number > 0 && supplierId)
        saveOverrideMutation.mutate({ supplierId: Number(supplierId), stockItemId, poPrice: number });
    },
    [supplierId, saveOverrideMutation, recordChanges.allowed, setManualPoPrices]
  );

  const handleManualAvgChange = useCallback(
    (stockItemId: number, value: string) => {
      setManualAvgPrices((previous) => ({ ...previous, [stockItemId]: value }));
      const number = Number(value);
      if (recordChanges.allowed && value.trim() && Number.isFinite(number) && number > 0 && supplierId)
        saveOverrideMutation.mutate({ supplierId: Number(supplierId), stockItemId, avgPrice: number });
    },
    [supplierId, saveOverrideMutation, recordChanges.allowed, setManualAvgPrices]
  );

  const handleArrowNav = useCallback((event: React.KeyboardEvent<HTMLInputElement>, dataAttr: string) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(`[${dataAttr}]`));
    const index = inputs.indexOf(event.currentTarget);
    const target = event.key === "ArrowDown" ? inputs[index + 1] : inputs[index - 1];
    if (target) {
      target.focus();
      target.select();
    } else {
      // Even at the last/first row, Arrow navigation must commit the edit.
      event.currentTarget.blur();
    }
  }, []);

  useEffect(() => {
    const initialQty: Record<number, string> = {};
    for (const row of rows)
      if (row.proformaQty != null && row.proformaQty > 0) initialQty[row.stockItemId] = String(row.proformaQty);
    setQtyMap(initialQty);
    setSavedProforma(null);
    setAutosaveStatus("idle");
  }, [rows, setAutosaveStatus, setQtyMap, setSavedProforma]);

  const totalBales = useMemo(() => {
    const fromProforma = rows.reduce((sum, row) => sum + (row.proformaQty ?? 0), 0);
    return fromProforma > 0
      ? fromProforma
      : Object.values(qtyMap).reduce((sum, value) => sum + (Number(value) || 0), 0);
  }, [rows, qtyMap]);
  const totalExtraCharges =
    (Number(freight) || 0) + (Number(duties) || 0) + (Number(otherCharges) || 0) + (Number(surcharge) || 0);
  const extraCostPerBale = totalBales > 0 ? totalExtraCharges / totalBales : 0;
  return {
    addItemMutation,
    extraCostPerBale,
    handleArrowNav,
    handleConfirmImport,
    handleExcelFile,
    handleManualAvgChange,
    handleManualPoChange,
    totalBales,
    totalExtraCharges,
  };
}

/** The selling price: a "sell" or "avg" heading, else a plain "price" that is not the cost ("Dubai Price", "PO Price"). */
function findSellColumn(headers: string[], colCost: number) {
  const find = (...words: string[]) =>
    headers.findIndex((heading, index) => index !== colCost && words.some((word) => heading.includes(word)));
  const named = find("sell", "avg");
  return named >= 0 ? named : find("price");
}

function parseProduct(parsed: ImportedPriceRow[], code: string, costPrice: number, sellPrice: number, qty: number) {
  parsed.push({
    code,
    costPrice: !Number.isNaN(costPrice) && costPrice > 0 ? costPrice : undefined,
    sellPrice: !Number.isNaN(sellPrice) && sellPrice > 0 ? sellPrice : undefined,
    qty: !Number.isNaN(qty) && qty > 0 ? qty : undefined,
  });
}
