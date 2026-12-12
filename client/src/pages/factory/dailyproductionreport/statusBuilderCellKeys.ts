// Extracted from ./useFactoryStatusBuilderState.tsx: keyboard movement between status sheet cells.
import { makeId } from "../factorystatusbuilder/utils";
import type { StatusBuilderSheet } from "../factorystatusbuilder/types";

type CellKeyEvent = React.KeyboardEvent<HTMLInputElement>;

export interface CellKeyContext {
  ri: number;
  ci: number;
  rowCount: number;
  visibleCols: number[];
  previousCol: number | null;
  nextCol: number | null;
  canEdit: boolean;
  focusCell: (rowIdx: number, colIdx: number) => void;
  updateSheet: (fn: (s: StatusBuilderSheet) => StatusBuilderSheet) => void;
}

/** Row count and the visible columns around column ci (hidden columns are skipped). */
export function cellNeighbourhood(sheet: StatusBuilderSheet, hiddenIds: string[], ci: number) {
  const rowCount = sheet.rows.length;
  const visibleCols = sheet.columns
    .map((col, index) => (hiddenIds.includes(col.id) ? -1 : index))
    .filter((index) => index !== -1);
  const visiblePosition = visibleCols.indexOf(ci);
  const previousCol = visiblePosition > 0 ? visibleCols[visiblePosition - 1] : null;
  const nextCol =
    visiblePosition >= 0 && visiblePosition < visibleCols.length - 1 ? visibleCols[visiblePosition + 1] : null;
  return { rowCount, visibleCols, previousCol, nextCol };
}

/** Enter moves down; on the last row it adds a row (when editable) and moves into it. */
function enterKey(e: CellKeyEvent, { ri, ci, rowCount, canEdit, focusCell, updateSheet }: CellKeyContext) {
  e.preventDefault();
  if (ri >= rowCount - 1) {
    if (!canEdit) return;
    updateSheet((s) => ({
      ...s,
      rows: [...s.rows, { id: `row_${makeId()}`, label: "", cells: Array(s.columns.length).fill({ value: null }) }],
    }));
    setTimeout(() => focusCell(rowCount, ci), 30);
  } else focusCell(ri + 1, ci);
}

/** Tab / Shift+Tab move across visible columns, wrapping to the next or previous row. */
function tabKey(e: CellKeyEvent, { ri, rowCount, visibleCols, previousCol, nextCol, focusCell }: CellKeyContext) {
  e.preventDefault();
  if (e.shiftKey) {
    if (previousCol !== null) focusCell(ri, previousCol);
    else if (ri > 0 && visibleCols.length > 0) focusCell(ri - 1, visibleCols[visibleCols.length - 1]);
  } else {
    if (nextCol !== null) focusCell(ri, nextCol);
    else if (ri < rowCount - 1 && visibleCols.length > 0) focusCell(ri + 1, visibleCols[0]);
  }
}

function arrowUpKey(e: CellKeyEvent, { ri, ci, focusCell }: CellKeyContext) {
  e.preventDefault();
  if (ri > 0) focusCell(ri - 1, ci);
}

function arrowDownKey(e: CellKeyEvent, { ri, ci, rowCount, focusCell }: CellKeyContext) {
  e.preventDefault();
  if (ri < rowCount - 1) focusCell(ri + 1, ci);
}

/** Left/Right leave the cell only from the start/end of its text. */
function arrowLeftKey(e: CellKeyEvent, { ri, previousCol, focusCell }: CellKeyContext) {
  const input = e.currentTarget;
  if (input.selectionStart === 0 && input.selectionEnd === 0 && previousCol !== null) {
    e.preventDefault();
    focusCell(ri, previousCol);
  }
}

function arrowRightKey(e: CellKeyEvent, { ri, nextCol, focusCell }: CellKeyContext) {
  const input = e.currentTarget;
  if (input.selectionStart === input.value.length && nextCol !== null) {
    e.preventDefault();
    focusCell(ri, nextCol);
  }
}

const CELL_KEYS = new Map<string, (e: CellKeyEvent, ctx: CellKeyContext) => void>([
  ["Enter", enterKey],
  ["Tab", tabKey],
  ["ArrowUp", arrowUpKey],
  ["ArrowDown", arrowDownKey],
  ["ArrowLeft", arrowLeftKey],
  ["ArrowRight", arrowRightKey],
]);

export function handleStatusCellKey(e: CellKeyEvent, ctx: CellKeyContext) {
  CELL_KEYS.get(e.key)?.(e, ctx);
}
