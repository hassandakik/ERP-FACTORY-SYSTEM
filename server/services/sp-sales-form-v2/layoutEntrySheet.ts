// Extracted from ./writeEntrySheetItemRows.ts
import ExcelJS from "exceljs";
import { ItemRow, SpSalesFormV2Params } from "./types";
import { createEntrySheetWorksheet } from "./createEntrySheetWorksheet";
import { writeEntrySheetHeaderRows } from "./writeEntrySheetHeaderRows";

export function layoutEntrySheet(
  wb: ExcelJS.Workbook,
  dayCount: number,
  items: ItemRow[],
  params: SpSalesFormV2Params,
  dates: string[]
) {
  const entrySheetWorksheet = createEntrySheetWorksheet(wb, dayCount);
  const { ws, dayBase, totalCols, closeQtyCol } = entrySheetWorksheet;

  // ── Group items (preserve sort order from buildItemRegistry) ─────────────────
  const groupOrderedNames: string[] = [];
  const groupedItems = new Map<string, ItemRow[]>();
  for (const item of items) {
    const g = item.groupName || "(Ungrouped)";
    let group = groupedItems.get(g);
    if (!group) {
      group = [];
      groupedItems.set(g, group);
      groupOrderedNames.push(g);
    }
    group.push(item);
  }

  const entrySheetHeaderRows = writeEntrySheetHeaderRows(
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
  } = entrySheetHeaderRows;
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
