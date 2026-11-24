// Extracted from ./baleOrderSheetExport.ts
import type { FactoryBaleProduct } from "@shared/schema";

export interface BaleOrderSheetInput {
  products: FactoryBaleProduct[];
  categoryMap: Map<number, string>;
}

/**
 * The dynamically imported ExcelJS module as the caller receives it: the CommonJS
 * module namespace plus its interop `default` export.
 */
export type ExcelJSModule = typeof import("exceljs") & { default: typeof import("exceljs") };
