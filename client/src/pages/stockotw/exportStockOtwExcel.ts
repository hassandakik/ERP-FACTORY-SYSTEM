/**
 * Stock On The Way Excel export, extracted from StockOTW.tsx.
 */
import { formatDate } from "@/lib/format";
import type { ExcelJS } from "@/lib/excelHelper";
import { exportFileName } from "@/lib/exportFile";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { stockotwText } from "@/i18n/catalog/stockotw";

export interface StockOtwExcelExportInput {
  filteredItems: GroupedStockItem[];
  otwContainerCount: number;
  totalQuantity: number;
  displayTotal: number;
  canExportCosts: boolean;
  projection?: UsdReportProjection;
  formatAmount: (amount: number) => string;
  searchTerm: string;
  selectedGrade: string;
  selectedCategory: string[];
  selectedSupplier: string[];
}

export async function exportStockOtwExcel({
  filteredItems,
  otwContainerCount,
  totalQuantity,
  displayTotal,
  canExportCosts,
  projection,
  formatAmount,
  searchTerm,
  selectedGrade,
  selectedCategory,
  selectedSupplier,
}: StockOtwExcelExportInput): Promise<void> {
  const { ExcelJS, writeFile } = await import("@/lib/excelHelper");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Stock OTW");

  const COLS = canExportCosts ? 8 : 6;
  const BLUE_DARK = "1D4ED8";
  const BLUE_MID = "DBEAFE";
  const BLUE_LIGHT = "EFF6FF";
  const GRAY_LIGHT = "F9FAFB";
  const WHITE = "FFFFFF";

  const hFill = (argb: string): ExcelJS.Fill => ({
    type: "pattern",
    pattern: "solid",
    fgColor: { argb },
  });
  const bold = (size = 11): Partial<ExcelJS.Font> => ({ bold: true, size });
  const right: Partial<ExcelJS.Alignment> = { horizontal: "right", vertical: "middle" };
  const mid: Partial<ExcelJS.Alignment> = { horizontal: "left", vertical: "middle" };
  // Project the USD payload exactly once, without changing quantities or source records.
  const currencyCode = projection?.currencyCode ?? "USD";
  const project = (amount: number) => (projection ? projection.amount(amount) : amount);
  ws.getColumn(6).numFmt = excelNumberFormat("decimal");
  if (canExportCosts) {
    ws.getColumn(7).numFmt = excelNumberFormat("unit-price", { currencyCode });
    ws.getColumn(8).numFmt = excelNumberFormat("money", { currencyCode });
  }

  // ── Title ──────────────────────────────────────────────────────────────
  ws.mergeCells(1, 1, 1, COLS);
  const titleCell = ws.getCell("A1");
  titleCell.value = stockotwText("stockotw.stockOnTheWay");
  titleCell.font = { bold: true, size: 16, color: { argb: "1E3A5F" } };
  titleCell.alignment = { horizontal: "left", vertical: "middle" };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, COLS);
  const subCell = ws.getCell("A2");
  subCell.value = stockotwText("stockotw.exportedOn", { date: formatDate(new Date()) });
  subCell.font = { italic: true, size: 10, color: { argb: "6B7280" } };
  subCell.alignment = mid;
  ws.getRow(2).height = 18;

  // ── Stats row ──────────────────────────────────────────────────────────
  ws.getRow(3).height = 8;
  const statsRow = ws.getRow(4);
  statsRow.height = 20;
  const resolveOtwContainerCountContainer = () => [
    stockotwText("stockotw.containersOtw", { count: otwContainerCount }),
    stockotwText("stockotw.uniqueItems", { count: filteredItems.length }),
    stockotwText("stockotw.totalQtyValue", { quantity: Math.round(totalQuantity).toLocaleString() }),
    ...(canExportCosts ? [stockotwText("stockotw.totalValueAmount", { amount: formatAmount(displayTotal) })] : []),
  ];
  const statsText = resolveOtwContainerCountContainer().join("     |     ");
  ws.mergeCells(4, 1, 4, COLS);
  const statsCell = ws.getCell("A4");
  statsCell.value = statsText;
  statsCell.font = { size: 10, color: { argb: "374151" } };
  statsCell.alignment = mid;

  writeStockOtwFilters(ws, COLS, { searchTerm, selectedGrade, selectedCategory, selectedSupplier });

  ws.getRow(6).height = 8;

  // ── Column headers ─────────────────────────────────────────────────────
  const HDR_ROW = 7;
  const headers = ["Item Name", "Grade", "Category", "Container #", "Supplier", "Quantity"];
  if (canExportCosts) headers.push("Rate", "Total Cost");
  const hRow = ws.getRow(HDR_ROW);
  hRow.height = 22;
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.font = { ...bold(11), color: { argb: WHITE } };
    cell.fill = hFill(BLUE_DARK);
    cell.alignment = i >= 5 ? right : mid;
    cell.border = {
      bottom: { style: "thin", color: { argb: "FFFFFF" } },
    };
  });

  // ── Data rows ──────────────────────────────────────────────────────────
  let rowIdx = HDR_ROW + 1;

  for (const item of filteredItems) {
    const uniqueSuppliers = Array.from(new Set(item.containers.map((c) => c.supplierName)));
    // Summary row
    const sRow = ws.getRow(rowIdx++);
    sRow.height = 20;
    const resolveSCells = () => [
      item.stockItemName,
      item.gradeName ?? "",
      item.categoryName ?? "",
      stockotwText("stockotw.containers", { count: item.containerCount, containerCount: item.containerCount }),
      uniqueSuppliers.join(", "),
      item.totalQuantity,
      ...(canExportCosts ? [null, project(item.totalCost)] : []),
    ];
    const sCells = resolveSCells();
    sCells.forEach((v, i) => {
      const cell = sRow.getCell(i + 1);
      cell.value = v;
      cell.fill = hFill(BLUE_LIGHT);
      cell.font = bold(10);
      cell.alignment = i >= 5 ? right : mid;
    });

    // Container sub-rows
    for (const con of item.containers) {
      const cRow = ws.getRow(rowIdx++);
      cRow.height = 18;
      const cCells = [
        `    ${con.containerNumber}`,
        "",
        "",
        con.containerNumber,
        con.supplierName,
        con.quantity,
        ...(canExportCosts ? [project(con.rate), project(con.cost)] : []),
      ];
      cCells.forEach((v, i) => {
        const cell = cRow.getCell(i + 1);
        cell.value = v;
        cell.fill = hFill(i % 2 === 0 ? WHITE : GRAY_LIGHT);
        cell.font = { size: 9, color: { argb: "374151" } };
        cell.alignment = i >= 5 ? right : mid;
      });
      // Unified subtle fill
      for (let i = 1; i <= COLS; i++) {
        cRow.getCell(i).fill = hFill(GRAY_LIGHT);
      }
    }
  }

  // ── Totals footer ──────────────────────────────────────────────────────
  const totRow = ws.getRow(rowIdx);
  totRow.height = 22;
  const totCells: (string | number | null)[] = [
    `Total — ${filteredItems.length} items`,
    "",
    "",
    "",
    "",
    totalQuantity,
    ...(canExportCosts ? [null, project(displayTotal)] : []),
  ];
  totCells.forEach((v, i) => {
    const cell = totRow.getCell(i + 1);
    cell.value = v;
    cell.fill = hFill(BLUE_MID);
    cell.font = bold(11);
    cell.alignment = i >= 5 ? right : mid;
  });

  // ── Column widths ──────────────────────────────────────────────────────
  ws.getColumn(1).width = 36;
  ws.getColumn(2).width = 14;
  ws.getColumn(3).width = 16;
  ws.getColumn(4).width = 18;
  ws.getColumn(5).width = 24;
  ws.getColumn(6).width = 12;
  if (canExportCosts) {
    ws.getColumn(7).width = 18;
    ws.getColumn(8).width = 20;
  }

  // Freeze rows above the header
  ws.views = [{ state: "frozen", xSplit: 0, ySplit: HDR_ROW }];

  await writeFile(wb, exportFileName("stock OTW", "xlsx"));
}

function writeStockOtwFilters(
  ws: ExcelJS.Worksheet,
  COLS: number,
  {
    searchTerm,
    selectedGrade,
    selectedCategory,
    selectedSupplier,
  }: Pick<StockOtwExcelExportInput, "searchTerm" | "selectedGrade" | "selectedCategory" | "selectedSupplier">
) {
  const mid: Partial<ExcelJS.Alignment> = { horizontal: "left", vertical: "middle" };
  const filters: string[] = [];
  if (searchTerm) filters.push(`Search: "${searchTerm}"`);
  if (selectedGrade !== "all") filters.push(`Grade: ${selectedGrade}`);
  if (selectedCategory.length > 0) filters.push(`Categories: ${selectedCategory.join(", ")}`);
  if (selectedSupplier.length > 0) filters.push(`Suppliers: ${selectedSupplier.join(", ")}`);
  if (filters.length > 0) {
    ws.getRow(5).height = 16;
    ws.mergeCells(5, 1, 5, COLS);
    const fCell = ws.getCell("A5");
    fCell.value = stockotwText("stockotw.activeFilters", { filters: filters.join(" | ") });
    fCell.font = { italic: true, size: 9, color: { argb: "9CA3AF" } };
    fCell.alignment = mid;
  }
}
