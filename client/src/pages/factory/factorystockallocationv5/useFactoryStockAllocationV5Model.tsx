import { defined } from "@shared/defined";
import { useState, useEffect, useRef } from "react";
import { searchAny } from "@shared/searchNormalization";
import { fetchAllV5AllocationData } from "@/lib/v5AllocationPaginationClient";
import type { V5Row } from "./types";
import { useFactoryStockAllocationV5Rows, isGarbageOrWipers } from "./useFactoryStockAllocationV5Rows";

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
        title: "Export failed",
        description: error instanceof Error ? error.message : "The complete filtered allocation could not be loaded.",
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
      articleCode: "TOTALS",
      productName: filtered.length + " products",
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
        title: "Factory Stock Allocation",
        filters: [
          { label: "Search", value: hs.searchQuery.trim() || "All" },
          { label: "Include positive", value: String(hs.exportIncludePositive) },
          { label: "Include negative", value: String(hs.exportIncludeNegative) },
          { label: "Include zero", value: String(hs.exportIncludeZero) },
          { label: "Include garbage/wipers", value: String(hs.showGarbageWipers) },
          { label: "Categories", value: hs.categoryFilter.length ? hs.categoryFilter.join(", ") : "All" },
          { label: "Negative only", value: String(hs.showNegativeOnly) },
        ],
        sheets: [
          {
            kind: "table",
            name: "Stock Allocation",
            columns: [
              { key: "articleCode", header: "Article Code", width: 16 },
              { key: "productName", header: "Product Name", width: 36 },
              { key: "stockAvailable", header: "Stock Available", type: "decimal", width: 16 },
              { key: "expectedToLoad", header: "Expected to Load", type: "decimal", width: 18 },
              { key: "totalLoaded", header: "Total Loaded", type: "decimal", width: 14 },
              { key: "freeToPromise", header: "Available Balance", type: "decimal", width: 18 },
            ],
            rows,
            footer: totals,
          },
        ],
      });
      // Retain the legacy red/green meaning for available balance. Header,
      // filters and export design come from the universal workbook builder.
      const worksheet = defined(workbook.getWorksheet("Stock Allocation"), "Stock Allocation worksheet");
      rows.forEach((row, i) => {
        const cell = worksheet.getRow(i + 6).getCell(6);
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: row.freeToPromise > 0 ? "FFDCFCE7" : row.freeToPromise < 0 ? "FFFEE2E2" : "FFF1F5F9" },
        };
        cell.font = {
          name: "Aptos",
          color: { argb: row.freeToPromise > 0 ? "FF15803D" : row.freeToPromise < 0 ? "FFDC2626" : "FF64748B" },
        };
      });
      await writeFile(workbook, "stock_allocation_" + stamp + ".xlsx");
    } catch (error: unknown) {
      hs.toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Could not export stock allocation",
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
      ? "All Categories"
      : hs.categoryFilter.length === 1
        ? hs.categoryFilter[0]
        : `${hs.categoryFilter.length} categories`;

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
