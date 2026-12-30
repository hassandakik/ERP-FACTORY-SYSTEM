// Extracted from ./monthlyProductionExcelExport.ts
import { XL } from "@shared/reportColors";
import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import { type MonthlyProductionExportBale } from "./monthlyProductionWorkbookDrilldown";

export type MonthlyProductionExcelRow = {
  productId: number;
  name: string;
  articleCode: string;
  categoryName: string;
  values: number[];
};

export type MonthlyProductionExcelOptions = {
  rows: MonthlyProductionExcelRow[];
  months: string[];
  monthLabels: string[];
  category: string;
  search: string;
  bales: MonthlyProductionExportBale[];
  appearance?: UniversalExcelAppearance;
};

export const PALETTE = {
  navy: XL.brand,
  blue: XL.brandMid,
  title: XL.ink,
  subdued: XL.muted,
  border: XL.line,
  white: XL.white,
  stripe: XL.panel,
  emeraldFill: XL.successSoft,
  emeraldText: XL.success,
  redFill: XL.dangerSoft,
  redText: XL.danger,
  totalFill: XL.brandSoft,
  totalText: XL.brand,
};
