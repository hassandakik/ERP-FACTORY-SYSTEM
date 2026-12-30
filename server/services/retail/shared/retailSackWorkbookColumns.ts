import type { UniversalExcelAppearance } from "@shared/universal-excel/design";
import type { UniversalExcelColumn } from "@shared/universal-excel/engine";

export type SackWorkbookScope = {
  companyName?: string;
  filters?: readonly { label: string; value: string }[];
  appearance?: UniversalExcelAppearance;
};

export function column(
  key: string,
  header: string,
  width: number,
  type: UniversalExcelColumn["type"] = "text"
): UniversalExcelColumn {
  return { key, header, width, type };
}

/** Excel date serials have no timezone. Encode the actual document day. */
export function excelDocumentDate(day: string) {
  return new Date(day + "T00:00:00.000Z");
}
