import type ExcelJS from "exceljs";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { loadCompanyExcelAppearance } from "../excelAppearanceSettings";

/** The backup is also read by the importer, so only the SUMMARY sheet carries the print design. */
export function styleSummarySheet(workbook: ExcelJS.Workbook, appearance: UniversalExcelAppearance): void {
  styleSpecializedWorkbook(workbook, { appearance, sheets: [{ name: "SUMMARY", purpose: "report" }] });
}

/** The company's design for its backup. A backup is still made, in the system design, when it cannot be read. */
export async function loadBackupAppearance(companyId: number): Promise<UniversalExcelAppearance> {
  try {
    return await loadCompanyExcelAppearance(companyId);
  } catch (error: unknown) {
    logger.warn(`[FullExport] Saved Excel design not loaded: ${getErrorMessage(error)}`);
    return DEFAULT_EXCEL_APPEARANCE_SETTINGS;
  }
}
