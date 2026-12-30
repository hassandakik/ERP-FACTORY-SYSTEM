// Extracted from ./mixBatchCostExport.ts to keep that module under the source-size cap.
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import type { MixBatchRow } from "./MixBatchList";
import type { MixBatchCostSourceRow } from "./mixBatchCostExportGroupDailySupplierCosts";
import { createMixBatchCostAnalysisWorkbook } from "./createMixBatchCostAnalysisWorkbook";
import {
  highlightSupplierTotals,
  writeCostDashboard,
  writeDailyTotalsSheet,
  writeMonthlyAverageSheet,
} from "./mixBatchCostSheets";

export async function exportMixBatchCostAnalysis(
  batches: MixBatchRow[],
  requestedMonth: string,
  sources: MixBatchCostSourceRow[] = []
): Promise<void> {
  const analysis = await createMixBatchCostAnalysisWorkbook(batches, requestedMonth, sources);
  const { writeFile, workbook, allTime, month } = analysis;
  highlightSupplierTotals(analysis);
  writeDailyTotalsSheet(analysis);
  writeMonthlyAverageSheet(analysis);
  writeCostDashboard(analysis);
  // High/low amounts remain visible with readable fixed USD and KG formats.
  styleFactoryOperationalWorkbook(
    workbook,
    [
      { name: "Daily Supplier Costs", headerRow: 4, titleRow: 1 },
      { name: "Daily Totals", headerRow: 4, titleRow: 1 },
      { name: "Monthly Average", headerRow: 4, titleRow: 1 },
      { name: "Source Details", headerRow: 4, titleRow: 1 },
      { name: "Mix Batch Details", headerRow: 4, titleRow: 1 },
    ],
    await optionalSpecializedExcelAppearance()
  );
  await writeFile(workbook, `Raw_Materials_Cost_Analysis_${allTime ? "All_Time" : month}.xlsx`);
}
