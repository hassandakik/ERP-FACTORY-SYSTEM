import { allSheets } from "@shared/universal-excel/sheetLayouts";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import type ExcelJS from "exceljs";
import type { ProductionTargetBonusReport } from "@shared/productionTargetBonusReporting";
import { buildProductionTargetBonusReport } from "@shared/productionTargetBonusReporting";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import {
  addBonusHistorySheet,
  addBonusOverviewSheet,
  addWorkerStatementsSheet,
  addWorkerTotalsSheet,
} from "./productionBonusHistorySheets";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

/** Pure workbook construction allows testing without browser downloads. */
export function buildProductionBonusReportWorkbook(
  report: ProductionTargetBonusReport,
  WorkbookCtor: new () => ExcelJS.Workbook,
  appearance?: UniversalExcelAppearance
): ExcelJS.Workbook {
  // Revalidate financial totals against source rows rather than trusting a
  // caller-supplied summary. Inconsistent/missing payment evidence is an error.
  const checked = buildProductionTargetBonusReport(report.start, report.end, report.rows, report.generatedAt);
  const book = new WorkbookCtor();
  book.creator = "Factory Production Targets";
  book.created = new Date(checked.generatedAt);
  const subtitle = factoryProductionText("factory-production.productionDatesToPayment", {
    start: String(checked.start),
    end: String(checked.end),
    generatedAt: String(checked.generatedAt.slice(0, 19).replace("T", " ")),
  });

  addBonusOverviewSheet(book, checked, subtitle);
  addWorkerTotalsSheet(book, checked, subtitle);
  addBonusHistorySheet(book, checked, subtitle);
  addWorkerStatementsSheet(book, checked, subtitle);
  styleFactoryOperationalWorkbook(book, allSheets(book, { titleRow: 1, headerRow: 5 }), appearance);
  return book;
}

export async function exportProductionBonusHistoryExcel(report: ProductionTargetBonusReport): Promise<void> {
  const excelModule = await import("exceljs");
  const runtime = excelModule.default ?? excelModule;
  const book = buildProductionBonusReportWorkbook(report, runtime.Workbook, await optionalSpecializedExcelAppearance());
  const buffer = await book.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, exportFileName("production bonuses", "xlsx", { from: report.start, to: report.end }));
}
