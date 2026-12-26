// Extracted from ./useSupplierProfitCheckModel.tsx to keep that module under the source-size cap.
import { useCallback, useEffect, useEffectEvent, useMemo } from "react";
import { apiRequest } from "@/lib/queryClient";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import type { ColKey, ComputedRow } from "./types";
import { ALL_COLUMNS, DEFAULT_COL_VISIBILITY, STORAGE_KEY_COLS } from "./utils";
import { errorMessage, useSupplierProfitCheckState, type SaveProformaResult } from "./useSupplierProfitCheckState";
import { useSupplierProfitCheckItemEditing } from "./useSupplierProfitCheckItemEditing";
import { useSupplierProfitCheckStatusFilter } from "./useSupplierProfitCheckStatusFilter";
import { voidAsync } from "@/lib/voidAsync";
import { profitStatus } from "./safeModel";
import { supplierprofitcheckText } from "@/i18n/catalog/supplierprofitcheck";

type ProfitCheckResultsInputs = Pick<
  Awaited<ReturnType<typeof useSupplierProfitCheckState>> &
    Awaited<ReturnType<typeof useSupplierProfitCheckItemEditing>>,
  | "activeStatuses"
  | "autosaveTimerRef"
  | "colVisibility"
  | "extraCostPerBale"
  | "importedRows"
  | "isLoading"
  | "manualAvgPrices"
  | "manualPoPrices"
  | "periodFilter"
  | "proformaId"
  | "proformaNotes"
  | "proformaRef"
  | "qtyMap"
  | "qtyVersion"
  | "queryEnabled"
  | "recordChanges"
  | "rows"
  | "savedProforma"
  | "search"
  | "selectedSupplier"
  | "sellPriceSource"
  | "setActiveStatuses"
  | "setAutosaveStatus"
  | "setColVisibility"
  | "setIsSaving"
  | "setSavedProforma"
  | "setShowConfirmModal"
  | "sourceType"
  | "supplierId"
  | "toast"
>;

export function useSupplierProfitCheckResults({
  activeStatuses,
  autosaveTimerRef,
  colVisibility,
  extraCostPerBale,
  importedRows,
  isLoading,
  manualAvgPrices,
  manualPoPrices,
  periodFilter,
  proformaId,
  proformaNotes,
  proformaRef,
  qtyMap,
  qtyVersion,
  queryEnabled,
  recordChanges,
  rows,
  savedProforma,
  search,
  selectedSupplier,
  sellPriceSource,
  setActiveStatuses,
  setAutosaveStatus,
  setColVisibility,
  setIsSaving,
  setSavedProforma,
  setShowConfirmModal,
  sourceType,
  supplierId,
  toast,
}: ProfitCheckResultsInputs) {
  const computedRows = useMemo<ComputedRow[]>(() => {
    const existingIds = new Set(rows.map((row) => row.stockItemId));
    const allRows = [...rows, ...importedRows.filter((row) => !existingIds.has(row.stockItemId))];
    return allRows.map((row) => {
      const manualPo = parseFloat(manualPoPrices[row.stockItemId] ?? "");
      const poPrice = !Number.isNaN(manualPo) && manualPo > 0 ? manualPo : row.poPrice;
      const manualAvg = parseFloat(manualAvgPrices[row.stockItemId] ?? "");
      const sell =
        sellPriceSource === "location_group"
          ? (row.groupSellingPrice ?? null)
          : !Number.isNaN(manualAvg) && manualAvg > 0
            ? manualAvg
            : row.avgSellingPrice;
      const landingCost = poPrice != null ? poPrice + extraCostPerBale : null;
      const costProfit = sell != null && landingCost != null ? sell - landingCost : null;
      const costProfitPct = costProfit != null && sell != null && sell > 0 ? (costProfit / sell) * 100 : null;
      const computedStatus = profitStatus(sell, poPrice, costProfit);
      return {
        ...row,
        landingCost,
        costProfit,
        costProfitPct,
        computedStatus,
        hassanProfit: row.configPrice - row.inventoryAvgCost,
      };
    });
  }, [rows, importedRows, extraCostPerBale, manualPoPrices, manualAvgPrices, sellPriceSource]);

  // Autosave is scheduled only by a quantity edit (qtyVersion); the rest of
  // the state is read at that moment through this effect event.
  const scheduleQtyAutosave = useEffectEvent(() => {
    if (!recordChanges.allowed) return;
    const targetId = sourceType === "proforma" && proformaId ? Number(proformaId) : (savedProforma?.id ?? null);
    if (!targetId) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    setAutosaveStatus("saving");
    autosaveTimerRef.current = setTimeout(
      voidAsync(async () => {
        try {
          const items = computedRows
            .filter((row) => Number(qtyMap[row.stockItemId]) > 0)
            .map((row) => ({
              barcode: row.code,
              code: row.code,
              name: row.name,
              itemName: row.name,
              qty: Number(qtyMap[row.stockItemId]) || 0,
              supplierPrice: row.poPrice ?? row.nCost,
              weight: 0,
            }));
          const response = await apiRequest("PUT", `/api/supplier-profit-check/proforma/${targetId}/update-items`, {
            items,
          });
          if (!response.ok) throw new Error(supplierprofitcheckText("supplierprofitcheck.saveFailed"));
          setAutosaveStatus("saved");
          setTimeout(() => setAutosaveStatus("idle"), 2500);
        } catch {
          setAutosaveStatus("error");
          setTimeout(() => setAutosaveStatus("idle"), 3000);
        }
      }),
      1200
    );
  });
  useEffect(() => {
    if (qtyVersion === 0) return;
    scheduleQtyAutosave();
  }, [qtyVersion]);

  const statusFilter = useSupplierProfitCheckStatusFilter(
    setActiveStatuses,
    activeStatuses,
    computedRows,
    search,
    qtyMap,
    sellPriceSource
  );
  const { toggleStatus, statusFilterLabel, filteredRows, summary } = statusFilter;

  const itemsWithQty = useMemo(
    () => computedRows.filter((row) => Number(qtyMap[row.stockItemId]) > 0),
    [computedRows, qtyMap]
  );
  const toggleCol = useCallback(
    (key: ColKey) =>
      setColVisibility((previous) => {
        const next = { ...previous, [key]: !previous[key] };
        localStorage.setItem(STORAGE_KEY_COLS, JSON.stringify(next));
        return next;
      }),
    [setColVisibility]
  );
  const resetCols = useCallback(() => {
    setColVisibility({ ...DEFAULT_COL_VISIBILITY });
    localStorage.setItem(STORAGE_KEY_COLS, JSON.stringify(DEFAULT_COL_VISIBILITY));
  }, [setColVisibility]);
  const visibleColCount = ALL_COLUMNS.filter((column) => colVisibility[column.key]).length;
  const loaded = queryEnabled && !isLoading && rows.length >= 0;

  const handleSaveProforma = useCallback(async () => {
    setIsSaving(true);
    try {
      const items = itemsWithQty.map((row) => ({
        barcode: row.code,
        code: row.code,
        name: row.name,
        itemName: row.name,
        qty: Number(qtyMap[row.stockItemId]) || 0,
        supplierPrice: row.poPrice ?? row.nCost,
        weight: 0,
      }));
      const response = await apiRequest("POST", "/api/supplier-profit-check/save-proforma", {
        supplierId: Number(supplierId),
        reference: proformaRef || undefined,
        notes: proformaNotes || undefined,
        items,
      });
      const data = (await response.json()) as SaveProformaResult;
      setSavedProforma(data);
      setShowConfirmModal(false);
      toast({
        title: supplierprofitcheckText("supplierprofitcheck.proformaSaved2"),
        description: supplierprofitcheckText("supplierprofitcheck.reference", { reference: String(data.reference) }),
      });
      try {
        await downloadFromUrl(`/api/supplier-profit-check/proforma/${data.id}/export-supplier`, {
          fileName: exportFileName(`proforma ${data.reference}`, "xlsx"),
        });
      } catch {
        /* manual download remains available */
      }
    } catch (error: unknown) {
      toast({
        title: supplierprofitcheckText("supplierprofitcheck.saveFailed"),
        description: errorMessage(error, supplierprofitcheckText("supplierprofitcheck.saveFailed")),
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  }, [
    itemsWithQty,
    qtyMap,
    supplierId,
    proformaRef,
    proformaNotes,
    toast,
    setIsSaving,
    setSavedProforma,
    setShowConfirmModal,
  ]);

  const handleExportSupplier = useCallback(async () => {
    if (!savedProforma) return;
    try {
      await downloadFromUrl(`/api/supplier-profit-check/proforma/${savedProforma.id}/export-supplier`, {
        fileName: exportFileName(`proforma ${savedProforma.reference}`, "xlsx"),
      });
    } catch (error: unknown) {
      toast({
        title: supplierprofitcheckText("supplierprofitcheck.exportFailed"),
        description: errorMessage(error, supplierprofitcheckText("supplierprofitcheck.exportFailed")),
        variant: "destructive",
      });
    }
  }, [savedProforma, toast]);

  const handleExportInternal = useCallback(async () => {
    try {
      const exportRows = itemsWithQty.map((row) => ({ ...row, qty: Number(qtyMap[row.stockItemId]) || 0 }));
      await downloadFromUrl("/api/supplier-profit-check/export-internal", {
        method: "POST",
        body: {
          rows: exportRows,
          supplierName: selectedSupplier?.legalName || selectedSupplier?.legal_name || "",
          fromDate: periodFilter.fromDate,
          toDate: periodFilter.toDate,
          proformaRef: savedProforma?.reference || "",
        },
        fileName: exportFileName(`profit analysis ${savedProforma?.reference ?? ""}`, "xlsx", {
          from: periodFilter.fromDate,
          to: periodFilter.toDate,
        }),
      });
    } catch (error: unknown) {
      toast({
        title: supplierprofitcheckText("supplierprofitcheck.exportFailed"),
        description: errorMessage(error, supplierprofitcheckText("supplierprofitcheck.exportFailed")),
        variant: "destructive",
      });
    }
  }, [itemsWithQty, qtyMap, selectedSupplier, periodFilter, savedProforma, toast]);
  return {
    computedRows,
    filteredRows,
    handleExportInternal,
    handleExportSupplier,
    handleSaveProforma,
    itemsWithQty,
    loaded,
    resetCols,
    statusFilterLabel,
    summary,
    toggleCol,
    toggleStatus,
    visibleColCount,
  };
}
