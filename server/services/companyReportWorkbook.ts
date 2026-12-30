/**
 * Finish an Excel report in the company's saved design and send it.
 *
 * One call instead of three: load the design, style the workbook, send it. The
 * file is built before any header is set, so a failure can still answer in JSON.
 */
import type { Workbook } from "exceljs";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import { allReportSheets, allSheets } from "@shared/universal-excel/sheetLayouts";
import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";
import { sendWorkbook, type FileResponse } from "../excelHelper";
import { loadCompanyExcelAppearance } from "./excelAppearanceSettings";

/** The company the report is for, or its design when that is already loaded. */
type ReportDesign = number | UniversalExcelAppearance;

async function appearanceOf(design: ReportDesign): Promise<UniversalExcelAppearance> {
  return typeof design === "number" ? loadCompanyExcelAppearance(design) : design;
}

/** A report over several companies carries the system design, not one company's. */
export async function loadScopeAppearance(companyIds: readonly number[]): Promise<UniversalExcelAppearance> {
  return companyIds.length === 1 ? loadCompanyExcelAppearance(companyIds[0]) : DEFAULT_EXCEL_APPEARANCE_SETTINGS;
}

/** Statements, payroll and other money reports. */
export async function sendFinancialReport(
  res: FileResponse,
  workbook: Workbook,
  fileName: string,
  design: ReportDesign,
  sheets: Parameters<typeof styleUniversalFinancialWorkbook>[1] = allSheets(workbook)
): Promise<void> {
  styleUniversalFinancialWorkbook(workbook, sheets, await appearanceOf(design));
  await sendWorkbook(res, workbook, fileName);
}

/** Factory stock and production tables. */
export async function sendFactoryReport(
  res: FileResponse,
  workbook: Workbook,
  fileName: string,
  design: ReportDesign,
  sheets: Parameters<typeof styleFactoryOperationalWorkbook>[1]
): Promise<void> {
  styleFactoryOperationalWorkbook(workbook, sheets, await appearanceOf(design));
  await sendWorkbook(res, workbook, fileName);
}

/** Documents with their own layout, such as a proforma: only the print branding is added. */
export async function sendDocumentWorkbook(
  res: FileResponse,
  workbook: Workbook,
  fileName: string,
  design: ReportDesign
): Promise<void> {
  const appearance = await appearanceOf(design);
  styleSpecializedWorkbook(workbook, { appearance, sheets: allReportSheets(workbook) });
  await sendWorkbook(res, workbook, fileName);
}
