import type { Dispatch, SetStateAction } from "react";
// Extracted from ./useFactoryMonthlyProductionMatrixState.tsx
import { downloadBlob } from "@/lib/downloadBlob";
import { Button } from "@/components/ui/button";
import { moveProductNearItem, moveProductToPosition } from "./monthlyProductionRowOrder";
import type { MonthlyProductionExportBale } from "./monthlyProductionWorkbookDrilldown";
import { RotateCcw } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { exportFileName } from "@/lib/exportFile";
import { csvCell } from "./FactoryMonthlyProductionMatrixCurrentMonth";
import type { useFactoryMonthlyProductionMatrixRows } from "./useFactoryMonthlyProductionMatrixRows";
import type { useFactoryMonthlyProductionMatrixCategories } from "./useFactoryMonthlyProductionMatrixCategories";
import type { useFactoryMonthlyProductionMatrixData } from "./useFactoryMonthlyProductionMatrixData";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export function useFactoryMonthlyProductionMatrixReordering({
  canReorder,
  persistOrder,
  rowPositionById,
  visibleProducts,
  byId,
  rowTotal,
  orderedProducts,
  saving,
  setMoveItemId,
  setMoveRowNumber,
  setMoveSearch,
  setDestinationId,
  moveItemId,
  destinationId,
  moveRowNumber,
  moveSearch,
  mhd,
  pickedMonth,
  setPickedMonths,
  mode,
  setMode,
  t,
  months,
  monthLabel,
  exportingExcel,
  data,
  setExportingExcel,
  setExportProgress,
  selectedCategories,
  search,
  toast,
  isFetching,
  refetch,
  exportProgress,
}: Pick<
  ReturnType<typeof useFactoryMonthlyProductionMatrixRows>,
  "canReorder" | "persistOrder" | "rowPositionById" | "visibleProducts" | "byId" | "rowTotal"
> &
  Pick<ReturnType<typeof useFactoryMonthlyProductionMatrixCategories>, "orderedProducts"> &
  Pick<
    ReturnType<typeof useFactoryMonthlyProductionMatrixData>,
    | "saving"
    | "setMoveItemId"
    | "setMoveRowNumber"
    | "setMoveSearch"
    | "setDestinationId"
    | "moveItemId"
    | "destinationId"
    | "moveRowNumber"
    | "moveSearch"
    | "mhd"
    | "pickedMonth"
    | "setPickedMonths"
    | "mode"
    | "setMode"
    | "t"
    | "months"
    | "monthLabel"
    | "exportingExcel"
    | "data"
    | "setExportingExcel"
    | "setExportProgress"
    | "selectedCategories"
    | "search"
    | "toast"
    | "isFetching"
    | "refetch"
    | "exportProgress"
  >) {
  const reorder = (sourceId: number, targetId: number) => {
    if (!canReorder || sourceId === targetId) return;
    const current = orderedProducts.map((product) => product.id);
    const to = current.indexOf(targetId);
    if (to === -1) return;
    void persistOrder(moveProductToPosition(current, sourceId, to + 1));
  };
  const moveOne = (id: number, direction: number) => {
    if (!canReorder) return;
    const current = orderedProducts.map((product) => product.id);
    const from = current.indexOf(id);
    if (from < 0 || from + direction < 0 || from + direction >= current.length) return;
    void persistOrder(moveProductToPosition(current, id, from + direction + 1));
  };
  const openMoveDialog = (id: number) => {
    const index = orderedProducts.findIndex((product) => product.id === id);
    if (index === -1 || saving) return;
    setMoveItemId(id);
    setMoveRowNumber(String(index + 1));
    setMoveSearch("");
    setDestinationId(null);
  };
  const moveToPosition = async (position: number) => {
    if (moveItemId === null) return;
    const current = orderedProducts.map((product) => product.id);
    if (!Number.isSafeInteger(position) || position < 1 || position > current.length) return;
    if (await persistOrder(moveProductToPosition(current, moveItemId, position))) {
      setMoveItemId(null);
    }
  };
  const moveNextToItem = async (placement: "before" | "after") => {
    if (moveItemId === null || destinationId === null) return;
    const current = orderedProducts.map((product) => product.id);
    if (await persistOrder(moveProductNearItem(current, moveItemId, destinationId, placement))) {
      setMoveItemId(null);
    }
  };
  const movingProduct = orderedProducts.find((product) => product.id === moveItemId);
  const currentPosition = movingProduct ? (rowPositionById.get(movingProduct.id) ?? 0) : 0;
  const parsedMoveRow = /^\d+$/.test(moveRowNumber.trim()) ? Number(moveRowNumber) : Number.NaN;
  const validMoveRow =
    Number.isSafeInteger(parsedMoveRow) && parsedMoveRow >= 1 && parsedMoveRow <= orderedProducts.length;
  const moveMatches = moveSearch.trim()
    ? orderedProducts
        .filter(
          (product) =>
            product.id !== moveItemId &&
            (mhd.nameFor(product.articleCode, product.name) + " " + product.articleCode + " " + product.categoryName)
              .toLowerCase()
              .includes(moveSearch.trim().toLowerCase())
        )
        .slice(0, 12)
    : [];
  const selectedDestination = orderedProducts.find((product) => product.id === destinationId);
  const addMonth = createAddMonth({ pickedMonth, setPickedMonths, mode, setMode });
  const exportCsv = () => {
    const rows: (string | number)[][] = [
      [
        t("monthlyProduction.code"),
        t("monthlyProduction.item"),
        t("monthlyProduction.category"),
        ...months.map(monthLabel),
        t("monthlyProduction.total"),
      ],
      ...visibleProducts.map((p) => [
        p.articleCode,
        p.name,
        p.categoryName,
        ...months.map((m) => byId(p.id, m)),
        rowTotal(p.id),
      ]),
    ];
    const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadBlob(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      exportFileName("factory monthly production", "csv")
    );
  };
  async function collectExportBales() {
    const bales: MonthlyProductionExportBale[] = [];
    if (!visibleProducts.length) return bales;
    const params = new URLSearchParams({
      productIds: visibleProducts.map((product) => String(product.id)).join(","),
      months: months.join(","),
    });
    for (let page = 1; ; page++) {
      if (page > 200) throw new Error(factoryProductionText("factory-production.tooManyProductionRecords"));
      params.set("page", String(page));
      const batch = await loadBaleExportPage(params, page);
      bales.push(...batch.bales);
      if (bales.length > 250_000) throw new Error(factoryProductionText("factory-production.thisExportIsToo"));
      setExportProgress(
        factoryProductionText("factory-production.loadedBales", { count: bales.length.toLocaleString() })
      );
      if (!batch.hasMore) break;
    }

    return bales;
  }
  const exportExcel = async () => {
    if (exportingExcel || months.length === 0 || !data) return;
    setExportingExcel(true);
    setExportProgress(factoryProductionText("factory-production.collectingBales"));
    try {
      // Collect every page so the workbook works offline.
      const bales = await collectExportBales();
      // Recompute the matrix counts using the exact exported bale records so
      // every click, worker total and reference list reconciles in the file.
      const exportedCounts = countExportedBales(bales);
      const rows = visibleProducts.map((product) => ({
        productId: product.id,
        name: mhd.nameFor(product.articleCode, product.name),
        articleCode: product.articleCode,
        categoryName: product.categoryName,
        values: months.map((month) => exportedCounts.get(product.id + "|" + month) ?? 0),
      }));
      setExportProgress(factoryProductionText("factory-production.buildingExcelSheets"));
      const { exportMonthlyProductionExcel } = await import("./monthlyProductionExcelExport");
      await exportMonthlyProductionExcel({
        rows,
        months,
        monthLabels: months.map(monthLabel),
        category: selectedCategories.join(", "),
        search,
        bales,
      });
      toast({
        title: factoryProductionText("factory-production.excelWorkbookExported"),
        description: factoryProductionText("factory-production.clickACountTo"),
      });
    } catch (error) {
      toast({
        title: factoryProductionText("factory-production.exportFailed"),
        description:
          error instanceof Error ? error.message : factoryProductionText("factory-production.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setExportingExcel(false);
      setExportProgress("");
    }
  };
  const totals = months.map((month) => visibleProducts.reduce((sum, product) => sum + byId(product.id, month), 0));
  const overallTotal = totals.reduce((sum, count) => sum + count, 0);

  const headerActions = (
    <>
      <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
        <RotateCcw className="me-2 h-4 w-4" /> {t("monthlyProduction.refresh")}
      </Button>
      <ExportButton
        size="sm"
        disabled={!data || months.length === 0 || exportingExcel}
        label={exportingExcel ? exportProgress || factoryProductionText("factory-production.exporting") : undefined}
        onClick={() => void exportExcel()}
        data-testid="export-monthly-production-excel"
      />
      <ExportButton
        kind="csv"
        size="sm"
        disabled={!data || months.length === 0}
        label={t("monthlyProduction.exportCsv")}
        onClick={exportCsv}
        data-testid="export-monthly-production-csv"
      />
    </>
  );
  return {
    reorder,
    moveOne,
    openMoveDialog,
    moveToPosition,
    moveNextToItem,
    movingProduct,
    currentPosition,
    parsedMoveRow,
    validMoveRow,
    moveMatches,
    selectedDestination,
    addMonth,
    totals,
    overallTotal,
    headerActions,
  };
}

async function loadBaleExportPage(params: URLSearchParams, page: number) {
  const response = await fetch("/api/factory/monthly-production-matrix/export-bales?" + params.toString(), {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || factoryProductionText("factory-production.unableToLoadBale"));
  }
  const batch: { bales: MonthlyProductionExportBale[]; hasMore: boolean; page: number } = await response.json();
  if (
    !Array.isArray(batch.bales) ||
    typeof batch.hasMore !== "boolean" ||
    batch.page !== page ||
    (batch.hasMore && batch.bales.length === 0)
  ) {
    throw new Error(factoryProductionText("factory-production.incompleteProductionDetailsRet"));
  }
  return batch;
}

function countExportedBales(bales: MonthlyProductionExportBale[]) {
  const exportedCounts = new Map<string, number>();
  for (const bale of bales) {
    const key = bale.productId + "|" + bale.month;
    exportedCounts.set(key, (exportedCounts.get(key) ?? 0) + 1);
  }
  return exportedCounts;
}

function createAddMonth({
  pickedMonth,
  setPickedMonths,
  mode,
  setMode,
}: {
  pickedMonth: string;
  setPickedMonths: Dispatch<SetStateAction<string[]>>;
  mode: "selected" | "all";
  setMode: Dispatch<SetStateAction<"selected" | "all">>;
}) {
  return () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(pickedMonth)) return;
    setPickedMonths((previous) => [...new Set(mode === "all" ? [pickedMonth] : [...previous, pickedMonth])].sort());
    setMode("selected");
  };
}
