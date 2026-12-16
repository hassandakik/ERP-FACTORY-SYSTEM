import "exceljs";

declare module "exceljs" {
  interface Worksheet {
    /** ExcelJS's internal merge map (address -> merged range); present at runtime, not in the published typings. */
    _merges?: Record<string, { model: { top: number; left: number; bottom: number; right: number } }>;
  }
}
