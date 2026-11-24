import type { ReportColumnType, ReportCellValue, ReportAccountKind } from "./dataSources";
import type { FinancialSectionResult } from "./financialAnalysis";
import type { WorksheetFormatting } from "./worksheetFormatting";

export const WORKSHEET_LAYOUT_LIMITS = { rows: 50000, columns: 512, occupiedCells: 250000, textChars: 32767 } as const;

export interface CellRectangle {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}
export interface ColumnRange {
  readonly field: string;
  readonly type: ReportColumnType;
  readonly column: number;
  readonly data: CellRectangle | null;
}
export interface SectionRange {
  readonly key: string;
  readonly kind: "label" | "table" | "formula" | "financial";
  readonly originalAnchor: { readonly row: number; readonly column: number };
  readonly bounds: CellRectangle;
  readonly header: CellRectangle | null;
  readonly data: CellRectangle | null;
  readonly empty: CellRectangle | null;
  readonly footer: CellRectangle | null;
  readonly rowCount: number;
  readonly columns: readonly ColumnRange[];
  readonly recordIdentities?: readonly { companyId: number; recordId: number; accountKind?: ReportAccountKind }[];
}
export interface PlannedCell {
  readonly row: number;
  readonly column: number;
  readonly value: ReportCellValue;
  readonly type: ReportColumnType;
  readonly role: "label" | "header" | "detail" | "empty" | "footer";
}
export interface PlannedWorksheet {
  readonly key: string;
  readonly name: string;
  readonly sections: readonly SectionRange[];
  readonly cells: readonly PlannedCell[];
  readonly merges: readonly CellRectangle[];
  readonly formatting?: WorksheetFormatting;
}
export interface WorksheetPlan {
  readonly version: 1;
  readonly origin: "blank" | "imported";
  readonly importReview?: "not-required" | "pending" | "reviewed";
  readonly snapshotSha256: string | null;
  readonly sheets: readonly PlannedWorksheet[];
  readonly occupiedCells: number;
  readonly financialResults?: readonly FinancialSectionResult[];
  readonly formulaResults?: readonly {
    sheetKey: string;
    sectionKey: string;
    value: string;
    unit: import("./formulaDefinition").FormulaUnit;
  }[];
}
export class WorksheetLayoutError extends Error {
  constructor(
    readonly code:
      | "INVALID_TEMPLATE"
      | "MISSING_DATASET"
      | "SNAPSHOT_MISMATCH"
      | "UNMAPPED_SECTION"
      | "EMPTY_REQUIRED_TABLE"
      | "INVALID_FIELD"
      | "INVALID_TOTAL"
      | "COLLISION"
      | "LAYOUT_LIMIT"
      | "UNSAFE_VALUE"
      | "IMPORT_STYLE_PENDING"
      | "FORMAT_CONFIG"
      | "FORMAT_LIMIT"
      | "FORMULA_REFERENCE"
      | "FORMULA_UNIT"
      | "FORMULA_VALUE"
      | "FORMULA_LIMIT"
      | "FORMULA_CYCLE"
      | "FINANCIAL_DATA"
      | "FINANCIAL_OVERLAP"
      | "FINANCIAL_PERIOD",
    message: string
  ) {
    super(message);
    this.name = "WorksheetLayoutError";
  }
}
