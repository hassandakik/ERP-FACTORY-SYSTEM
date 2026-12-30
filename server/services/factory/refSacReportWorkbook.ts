import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import { writeWorkbookBuffer } from "../../lib/exportWorker/workbookWorker";
import ExcelJS from "exceljs";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";

const numeric = (value: string | null) => {
  if (value === null) return null;
  // Excel stores 15 significant digits. Preserve exceptionally large exact
  // decimal values as text instead of silently rounding away cents/grams.
  return value.replace(/[^0-9]/g, "").replace(/^0+/, "").length <= 15 ? Number(value) : value;
};

export function appendRefSacStockWorksheet(
  workbook: ExcelJS.Workbook,
  report: Pick<RefSacStockReport, "stock" | "totals" | "priceVisible">
) {
  const stock = workbook.addWorksheet("Independent Stock");
  const stockHeaders = [
    "Location",
    "Article",
    "Product",
    "Master records",
    "Open masters",
    "Original kg",
    "Remaining master kg",
    "Available sacks",
    "Available sack kg",
    "Sold sacks",
    "Sold kg",
    "Voided sacks",
    "Physical stock kg",
    "Available non-USD sacks",
    ...(report.priceVisible ? ["Available selling value (USD)"] : []),
  ];
  stock.addRow(stockHeaders);
  for (const row of report.stock)
    stock.addRow([
      row.locationName,
      row.articleCode,
      row.productName,
      row.masterCount,
      row.openMasterCount,
      numeric(row.originalKg),
      numeric(row.remainingKg),
      row.availableCount,
      numeric(row.availableKg),
      row.soldCount,
      numeric(row.soldKg),
      row.voidedCount,
      numeric(row.physicalKg),
      row.nonUsdAvailableCount,
      ...(report.priceVisible ? [numeric(row.availableSellingUsd)] : []),
    ]);
  const t = report.totals;
  const total = stock.addRow([
    "TOTAL",
    "",
    "",
    t.masterCount,
    t.openMasterCount,
    numeric(t.originalKg),
    numeric(t.remainingKg),
    t.availableCount,
    numeric(t.availableKg),
    t.soldCount,
    numeric(t.soldKg),
    t.voidedCount,
    numeric(t.physicalKg),
    t.nonUsdAvailableCount,
    ...(report.priceVisible ? [numeric(t.availableSellingUsd)] : []),
  ]);
  total.font = { bold: true };
  stockHeaders.forEach((h, i) => {
    stock.getColumn(i + 1).width = i < 3 ? 24 : Math.max(15, h.length + 2);
  });
  for (const index of [6, 7, 9, 11, 13]) stock.getColumn(index).numFmt = "#,##0.000";
  if (report.priceVisible) stock.getColumn(15).numFmt = '"$"#,##0.00';
  stock.views = [{ state: "frozen", ySplit: 1 }];
  stock.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, stock.rowCount - 1), column: stockHeaders.length },
  };
  return { name: stock.name, headerRow: 1 };
}

export async function buildRefSacReportWorkbook(report: RefSacStockReport, appearance?: UniversalExcelAppearance) {
  const workbook = new ExcelJS.Workbook();
  const styles = [appendRefSacStockWorksheet(workbook, report)];

  if (report.salesSummary) {
    const sales = workbook.addWorksheet("REF SAC POS Sales");
    const headings = [
      "Sale #",
      "Date",
      "Location",
      "Customer",
      "Payment",
      "Status",
      "REF SAC qty",
      "REF SAC kg",
      ...(report.priceVisible
        ? [
            "REF SAC revenue USD",
            "Whole sale USD",
            "All lines USD",
            "Daybook USD",
            "Voucher revenue USD",
            "Receipt #",
            "Reconciliation",
          ]
        : []),
    ];
    sales.addRow(headings);
    for (const row of report.sales)
      sales.addRow([
        row.saleNumber,
        row.date,
        row.locationName,
        row.customerName,
        row.paymentType,
        row.status,
        row.sackCount,
        numeric(row.kg),
        ...(report.priceVisible
          ? [
              numeric(row.refSacRevenueUsd),
              numeric(row.wholeSaleUsd),
              numeric(row.wholeLineTotalUsd),
              numeric(row.daybookUsd),
              numeric(row.voucherRevenueUsd),
              row.receiptNumber,
              row.reconciliation,
            ]
          : []),
      ]);
    headings.forEach((h, i) => {
      sales.getColumn(i + 1).width = Math.max(16, h.length + 2);
    });
    sales.getColumn(8).numFmt = "#,##0.000";
    if (report.priceVisible) for (const i of [9, 10, 11, 12, 13]) sales.getColumn(i).numFmt = '"$"#,##0.00';
    sales.views = [{ state: "frozen", ySplit: 1 }];
    sales.autoFilter = { from: { row: 1, column: 1 }, to: { row: sales.rowCount, column: headings.length } };
    styles.push({ name: sales.name, headerRow: 1 });
    const summary = workbook.addWorksheet("Sales Summary");
    summary.addRow(["Metric", "Qty", "KG", ...(report.priceVisible ? ["USD"] : [])]);
    const s = report.salesSummary;
    summary.addRow([
      "Completed (currently valid)",
      s.completedCount,
      numeric(s.completedKg),
      ...(report.priceVisible ? [numeric(s.completedRevenueUsd)] : []),
    ]);
    summary.addRow([
      "Reversed (excluded from revenue)",
      s.reversedCount,
      numeric(s.reversedKg),
      ...(report.priceVisible ? [numeric(s.reversedRevenueUsd)] : []),
    ]);
    if (report.priceVisible) summary.addRow(["Sales needing reconciliation review", s.reviewSaleCount]);
    summary.getColumn(1).width = 40;
    summary.getColumn(2).width = 16;
    summary.getColumn(3).width = 16;
    summary.getColumn(3).numFmt = "#,##0.000";
    if (report.priceVisible) {
      summary.getColumn(4).width = 22;
      summary.getColumn(4).numFmt = '"$"#,##0.00';
    }
    styles.push({ name: summary.name, headerRow: 1 });
  }
  const notes = workbook.addWorksheet("Basis");
  notes.addRow(["Report basis", "Meaning"]);
  notes.addRow([
    "Current physical stock",
    "Remaining master kg + available sack kg. Sold and voided sacks are not physical stock.",
  ]);
  notes.addRow(["Cost", "Not recorded; no cost or profit is inferred."]);
  notes.addRow(["Selling value", "Known USD prices of available sacks only. Unallocated master kg is unpriced."]);
  notes.addRow([
    "Sales",
    "Date filters apply to original POS sale dates. Status and reversals are current, not historical as-of reconstruction.",
  ]);
  notes.addRow([
    "Mixed sales",
    "Only REF SAC lines contribute to REF SAC revenue; whole sale and voucher are comparison evidence, not additional revenue.",
  ]);
  notes.addRow([
    "Container filter",
    report.salesExcludedByContainer
      ? "REF SAC POS sales excluded because they are not linked to containers."
      : "No container filter applied.",
  ]);
  notes.getColumn(1).width = 30;
  notes.getColumn(2).width = 100;
  notes.getColumn(2).alignment = { wrapText: true };
  styles.push({ name: notes.name, headerRow: 1 });
  styleFactoryOperationalWorkbook(workbook, styles, appearance);
  return writeWorkbookBuffer(workbook);
}
