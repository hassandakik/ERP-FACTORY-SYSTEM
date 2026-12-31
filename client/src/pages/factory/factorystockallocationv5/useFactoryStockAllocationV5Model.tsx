import { XL } from "@shared/reportColors";
import type { UniversalExcelColumn } from "@shared/universal-excel/engine";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import type { Workbook } from "exceljs";
import { defined } from "@shared/defined";
import { useState, useEffect, useRef } from "react";
import { searchAny } from "@shared/searchNormalization";
import { fetchAllV5AllocationData } from "@/lib/v5AllocationPaginationClient";
import type { V5Row } from "./types";
import { useFactoryStockAllocationV5Rows, isGarbageOrWipers } from "./useFactoryStockAllocationV5Rows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type AllocationFilterState = ReturnType<typeof useFactoryStockAllocationV5Rows>["hs"];

/** Matches the visible allocation table: garbage/wipers, negative-only, categories and search. */
function matchesTable(row: V5Row, hs: AllocationFilterState, search: string): boolean {
  if (!hs.showGarbageWipers && isGarbageOrWipers(row)) return false;
  if (hs.showNegativeOnly && row.freeToPromise >= 0) return false;
  if (hs.categoryFilter.length > 0 && !hs.categoryFilter.includes(row.categoryName ?? "")) return false;
  return !search || searchAny(search, row.productName, row.articleCode);
}

/** The export's positive / negative / zero free-to-promise choices. */
function matchesExportSign(row: V5Row, hs: AllocationFilterState): boolean {
  if (row.freeToPromise > 0) return hs.exportIncludePositive;
  if (row.freeToPromise < 0) return hs.exportIncludeNegative;
  return hs.exportIncludeZero;
}

/** The complete rows narrowed exactly like the visible allocation table, then by the export sign choices. */
function exportableRows(complete: V5Row[], hs: AllocationFilterState): V5Row[] {
  const search = hs.searchQuery.trim();
  return complete.filter((row) => matchesTable(row, hs, search) && matchesExportSign(row, hs));
}

export function useFactoryStockAllocationV5Model() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const factoryStockAllocationV5Rows = useFactoryStockAllocationV5Rows();
  const {
    hs,
    cancelDialog,
    setCancelDialog,
    cancelContainerMut,
    query,
    garbageWipersCount,
    rows,
    allCategories,
    totals,
    handleRefresh,
    toggleRow,
  } = factoryStockAllocationV5Rows;

  /* ── Excel export ────────────────────────────────────────────────────────── */
  async function handleExportExcel() {
    // Export every matching article across pages, not just the visible grid.
    const exportParams = new URLSearchParams();
    if (hs.hideZero) exportParams.set("hideZero", "true");
    if (hs.searchQuery.trim()) exportParams.set("search", hs.searchQuery.trim());

    let exportRows: V5Row[];
    try {
      const complete = await fetchAllV5AllocationData(exportParams);
      exportRows = complete.rows as V5Row[];
    } catch (error) {
      hs.toast({
        title: t("factory-sales.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-sales.theCompleteFilteredAllocation"),
        variant: "destructive",
      });
      return;
    }
    const filtered = exportableRows(exportRows, hs);

    const rows = filtered.map((r) => ({
      articleCode: r.articleCode,
      productName: r.productName,
      stockAvailable: r.stockAvailable,
      expectedToLoad: r.expectedToLoad,
      totalLoaded: r.totalLoaded,
      freeToPromise: r.freeToPromise,
    }));
    const totals = {
      articleCode: t("factory-sales.totalsRow"),
      productName: t("factory-sales.productCount", { count: filtered.length }),
      stockAvailable: filtered.reduce((s, r) => s + r.stockAvailable, 0),
      expectedToLoad: filtered.reduce((s, r) => s + r.expectedToLoad, 0),
      totalLoaded: filtered.reduce((s, r) => s + r.totalLoaded, 0),
      freeToPromise: filtered.reduce((s, r) => s + r.freeToPromise, 0),
    };
    const now = new Date();
    const stamp =
      String(now.getFullYear()) + String(now.getMonth() + 1).padStart(2, "0") + String(now.getDate()).padStart(2, "0");
    try {
      const { buildUniversalExcelWorkbook } = await import("@shared/universal-excel/engine");
      const { writeFile } = await import("@/lib/excelHelper");
      const { workbook } = buildUniversalExcelWorkbook({
        schemaVersion: 1,
        mode: "report",
        appearance: await optionalSpecializedExcelAppearance(),
        title: t("factory-sales.factoryStockAllocation"),
        filters: [
          { label: t("factory-sales.search"), value: hs.searchQuery.trim() || t("factory-sales.all2") },
          { label: t("factory-sales.includePositive"), value: String(hs.exportIncludePositive) },
          { label: t("factory-sales.includeNegative"), value: String(hs.exportIncludeNegative) },
          { label: t("factory-sales.includeZero"), value: String(hs.exportIncludeZero) },
          { label: t("factory-sales.includeGarbageWipers"), value: String(hs.showGarbageWipers) },
          {
            label: t("factory-sales.categories"),
            value: hs.categoryFilter.length ? hs.categoryFilter.join(", ") : t("factory-sales.all2"),
          },
          { label: t("factory-sales.negativeOnly3"), value: String(hs.showNegativeOnly) },
        ],
        sheets: [
          {
            kind: "table",
            name: "Stock Allocation",
            columns: allocationColumns(t),
            rows,
            footer: totals,
          },
        ],
      });
      tintAvailableBalance(workbook, rows);
      await writeFile(workbook, "stock_allocation_" + stamp + ".xlsx");
    } catch (error: unknown) {
      hs.toast({
        title: t("factory-sales.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-sales.couldNotExportStock"),
        variant: "destructive",
      });
      return;
    }
    hs.setExportDialogOpen(false);
  }

  /* ── Category multi-select helpers ───────────────────────────────────── */
  const [catDropOpen, setCatDropOpen] = useState(false);
  const catDropRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (catDropRef.current && !catDropRef.current.contains(e.target as Node)) setCatDropOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);
  function toggleCategory(cat: string) {
    hs.setCategoryFilter((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]));
  }
  const catLabel =
    hs.categoryFilter.length === 0
      ? t("factory-sales.allCategories")
      : hs.categoryFilter.length === 1
        ? hs.categoryFilter[0]
        : t("factory-sales.categories2", { count: String(hs.categoryFilter.length) });

  return {
    focusProformaId: hs.focusProformaId,
    firstMatchRef: hs.firstMatchRef,
    createDrawerOpen: hs.createDrawerOpen,
    setCreateDrawerOpen: hs.setCreateDrawerOpen,
    expandedRows: hs.expandedRows,
    hideZero: hs.hideZero,
    setHideZero: hs.setHideZero,
    showNegativeOnly: hs.showNegativeOnly,
    setShowNegativeOnly: hs.setShowNegativeOnly,
    showGarbageWipers: hs.showGarbageWipers,
    setShowGarbageWipers: hs.setShowGarbageWipers,
    refreshFlash: hs.refreshFlash,
    searchQuery: hs.searchQuery,
    setSearchQuery: hs.setSearchQuery,
    categoryFilter: hs.categoryFilter,
    setCategoryFilter: hs.setCategoryFilter,
    exportDialogOpen: hs.exportDialogOpen,
    setExportDialogOpen: hs.setExportDialogOpen,
    exportIncludePositive: hs.exportIncludePositive,
    setExportIncludePositive: hs.setExportIncludePositive,
    exportIncludeNegative: hs.exportIncludeNegative,
    setExportIncludeNegative: hs.setExportIncludeNegative,
    exportIncludeZero: hs.exportIncludeZero,
    setExportIncludeZero: hs.setExportIncludeZero,
    addCtDialog: hs.addCtDialog,
    setAddCtDialog: hs.setAddCtDialog,
    ctCount: hs.ctCount,
    ctNames: hs.ctNames,
    openAddContainers: hs.openAddContainers,
    handleCtCountChange: hs.handleCtCountChange,
    handleCtNameChange: hs.handleCtNameChange,
    addContainersMut: hs.addContainersMut,
    submitAddContainers: hs.submitAddContainers,
    closeDialog: hs.closeDialog,
    setCloseDialog: hs.setCloseDialog,
    closeProformaMut: hs.closeProformaMut,
    editDraftDialog: hs.editDraftDialog,
    setEditDraftDialog: hs.setEditDraftDialog,
    editDraftQtys: hs.editDraftQtys,
    setEditDraftQtys: hs.setEditDraftQtys,
    openEditDraft: hs.openEditDraft,
    editDraftMut: hs.editDraftMut,
    submitEditDraft: hs.submitEditDraft,
    linkDialog: hs.linkDialog,
    setLinkDialog: hs.setLinkDialog,
    linkSelected: hs.linkSelected,
    setLinkSelected: hs.setLinkSelected,
    unlinkedQuery: hs.unlinkedQuery,
    linkMut: hs.linkMut,
    restoreDialogOpen: hs.restoreDialogOpen,
    setRestoreDialogOpen: hs.setRestoreDialogOpen,
    cancelledContainersQuery: hs.cancelledContainersQuery,
    restoreContainerMut: hs.restoreContainerMut,
    cancelDialog,
    setCancelDialog,
    cancelContainerMut,
    query,
    garbageWipersCount,
    rows,
    allCategories,
    totals,
    handleRefresh,
    toggleRow,
    handleExportExcel,
    catDropOpen,
    setCatDropOpen,
    catDropRef,
    toggleCategory,
    catLabel,
  } as const;
}

/** Keeps the red/green meaning of the available balance; the rest of the design comes from the workbook builder. */
function tintAvailableBalance(workbook: Workbook, rows: { freeToPromise: number }[]) {
  const worksheet = defined(workbook.getWorksheet("Stock Allocation"), "Stock Allocation worksheet");
  rows.forEach((row, i) => {
    const cell = worksheet.getRow(i + 6).getCell(6);
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: row.freeToPromise > 0 ? XL.successSoft : row.freeToPromise < 0 ? XL.dangerSoft : XL.panel },
    };
    cell.font = {
      name: "Aptos",
      color: { argb: row.freeToPromise > 0 ? XL.success : row.freeToPromise < 0 ? XL.danger : XL.muted },
    };
  });
}

function allocationColumns(t: (key: keyof typeof factorySalesCatalog.english) => string): UniversalExcelColumn[] {
  return [
    { key: "articleCode", header: t("factory-sales.articleCode"), width: 16 },
    { key: "productName", header: t("factory-sales.productName"), width: 36 },
    { key: "stockAvailable", header: t("factory-sales.stockAvailable"), type: "decimal", width: 16 },
    { key: "expectedToLoad", header: t("factory-sales.expectedToLoad"), type: "decimal", width: 18 },
    { key: "totalLoaded", header: t("factory-sales.totalLoaded"), type: "decimal", width: 14 },
    { key: "freeToPromise", header: t("factory-sales.availableBalance"), type: "decimal", width: 18 },
  ];
}
