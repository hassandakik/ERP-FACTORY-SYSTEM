// Extracted from ./useSupplierProfitCheckResults.ts
import { searchAny } from "@shared/searchNormalization";
import { useCallback, useMemo } from "react";
import type { ComputedRow } from "./types";
import { STATUS_OPTIONS } from "./utils";
import { useSupplierProfitCheckState } from "./useSupplierProfitCheckState";
import { useSupplierProfitCheckItemEditing } from "./useSupplierProfitCheckItemEditing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";

function useStatusFilterLabel(activeStatuses: readonly string[]) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return useMemo(
    () =>
      activeStatuses.length === 0
        ? t("supplierprofitcheck.allStatuses")
        : activeStatuses.length === 1
          ? (STATUS_OPTIONS.find((status) => status.value === activeStatuses[0])?.label ?? activeStatuses[0])
          : t("supplierprofitcheck.statusCount", { count: activeStatuses.length }),
    [activeStatuses, t]
  );
}

export function useSupplierProfitCheckStatusFilter(
  setActiveStatuses: Pick<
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
  >["setActiveStatuses"],
  activeStatuses: Pick<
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
  >["activeStatuses"],
  computedRows: ComputedRow[],
  search: Pick<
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
  >["search"],
  qtyMap: Pick<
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
  >["qtyMap"],
  sellPriceSource: Pick<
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
  >["sellPriceSource"]
) {
  const toggleStatus = useCallback(
    (value: string) =>
      setActiveStatuses((previous) =>
        previous.includes(value) ? previous.filter((status) => status !== value) : [...previous, value]
      ),
    [setActiveStatuses]
  );
  const statusFilterLabel = useStatusFilterLabel(activeStatuses);
  const filteredRows = useMemo(
    () =>
      computedRows.filter((row) => {
        if (search) {
          if (!searchAny(search, row.code, row.name)) return false;
        }
        if (activeStatuses.length > 0) {
          const matchesStatus = activeStatuses.includes(row.computedStatus);
          const matchesMissingPo = activeStatuses.includes("missing_po") && row.poPriceSource === "missing";
          if (!matchesStatus && !matchesMissingPo) return false;
        }
        return true;
      }),
    [computedRows, search, activeStatuses]
  );

  const summary = useMemo(() => {
    const withQty = computedRows.filter((row) => Number(qtyMap[row.stockItemId]) > 0);
    const totalQty = withQty.reduce((sum, row) => sum + (Number(qtyMap[row.stockItemId]) || 0), 0);
    const totalLandingCost = withQty.reduce(
      (sum, row) => (row.landingCost != null ? sum + (Number(qtyMap[row.stockItemId]) || 0) * row.landingCost : sum),
      0
    );
    const effectiveSellPrice = (row: ComputedRow) =>
      sellPriceSource === "location_group" ? row.groupSellingPrice : row.avgSellingPrice;
    const totalEstSales = withQty.reduce((sum, row) => {
      const price = effectiveSellPrice(row);
      return price != null ? sum + (Number(qtyMap[row.stockItemId]) || 0) * price : sum;
    }, 0);
    const totalCostProfit = withQty.reduce(
      (sum, row) => (row.costProfit != null ? sum + (Number(qtyMap[row.stockItemId]) || 0) * row.costProfit : sum),
      0
    );
    return {
      totalItems: computedRows.length,
      selectedCount: withQty.length,
      totalQty,
      totalLandingCost,
      totalEstSales,
      totalCostProfit,
      costProfitPct: totalEstSales > 0 ? (totalCostProfit / totalEstSales) * 100 : null,
      losingCount: computedRows.filter((row) => row.computedStatus === "losing").length,
      noDataCount: computedRows.filter((row) => row.computedStatus === "no_sales_data").length,
      missingPoCount: computedRows.filter((row) => row.poPriceSource === "missing").length,
      noGroupPriceCount:
        sellPriceSource === "location_group" ? computedRows.filter((row) => row.groupSellingPrice == null).length : 0,
    };
  }, [computedRows, qtyMap, sellPriceSource]);
  return { toggleStatus, statusFilterLabel, filteredRows, summary };
}
