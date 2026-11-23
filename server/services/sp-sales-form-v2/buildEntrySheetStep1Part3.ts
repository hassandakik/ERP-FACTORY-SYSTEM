// Extracted from ./buildEntrySheetStep1.ts
import ExcelJS from "exceljs";
import { ItemRow, SpSalesFormV2Params } from "./types";
import { buildEntrySheetStep1Part1 } from "./buildEntrySheetStep1Part1";
import { buildEntrySheetStep1Part2 } from "./buildEntrySheetStep1Part2";

export function buildEntrySheetStep1Part3(
  wb: ExcelJS.Workbook,
  dayCount: number,
  items: ItemRow[],
  params: SpSalesFormV2Params,
  dates: string[]
) {
  const step1Result = buildEntrySheetStep1Part1(wb, dayCount);
  const { ws, dayBase, totalCols, closeQtyCol } = step1Result;

  // ── Group items (preserve sort order from buildItemRegistry) ─────────────────
  const groupOrderedNames: string[] = [];
  const groupedItems = new Map<string, ItemRow[]>();
  for (const item of items) {
    const g = item.groupName || "(Ungrouped)";
    if (!groupedItems.has(g)) {
      groupedItems.set(g, []);
      groupOrderedNames.push(g);
    }
    groupedItems.get(g)!.push(item);
  }

  const step2Result = buildEntrySheetStep1Part2(
    { ws, totalCols, dayBase, closeQtyCol },
    groupOrderedNames,
    groupedItems,
    params,
    dayCount,
    dates
  );
  const {
    groupBounds,
    subtotalRowNums,
    totalRowNum,
    cashHdrRow,
    cashSubHdrRow,
    openCashRow,
    depositRow,
    receiptRow,
    paymentsHdrRow,
  } = step2Result;
  return {
    ws,
    dayBase,
    totalCols,
    closeQtyCol,
    groupBounds,
    subtotalRowNums,
    totalRowNum,
    cashHdrRow,
    cashSubHdrRow,
    openCashRow,
    depositRow,
    receiptRow,
    paymentsHdrRow,
  };
}
