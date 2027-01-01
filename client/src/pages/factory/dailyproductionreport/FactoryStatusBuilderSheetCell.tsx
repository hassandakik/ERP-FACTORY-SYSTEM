// Extracted from ./FactoryStatusBuilderSheetBody.tsx: one data cell of a status sheet (manual, linked, DIFF or TOTAL).
import type { Dispatch, SetStateAction } from "react";
import { Input } from "@/components/ui/input";
import { Link2, Link2Off } from "lucide-react";
import type { Cell, CellValue, SheetRow, StatusBuilderSheet } from "../factorystatusbuilder/types";
import {
  computeDiffValue,
  computeTotalValue,
  fmt,
  getEffectiveValue,
  isDiffColumn,
  isTotalColumn,
  resolveCellValue,
} from "../factorystatusbuilder/utils";
import { StatusCellLinkMenu } from "../factorystatusbuilder/components/StatusCellLinkMenu";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

type DisplayValue = CellValue | "#REF!" | "#CYCLE!";

export interface StatusCellActions {
  canEdit: boolean;
  localSheets: StatusBuilderSheet[];
  hiddenColIds: string[];
  setCellDirect: (rowIdx: number, colIdx: number, val: string) => void;
  handleCellKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, ri: number, ci: number) => void;
  setActiveIdx: Dispatch<SetStateAction<number>>;
  openLinkDialog: (rowIdx: number, colIdx: number) => void;
  unlinkCell: (rowIdx: number, colIdx: number) => void;
  copyLinkValueAsManual: (rowIdx: number, colIdx: number) => void;
}

/** DIFF or TOTAL of the row's resolved numeric values. */
function computedValue(
  activeSheet: StatusBuilderSheet,
  row: SheetRow,
  ci: number,
  localSheets: StatusBuilderSheet[],
  isDiff: boolean
): DisplayValue {
  const colLabels = activeSheet.columns.map((c) => c.label);
  const rowResolvedVals: (number | null)[] = activeSheet.columns.map((_, idx) => {
    const c = row.cells[idx] ?? { value: null };
    const eff = getEffectiveValue(localSheets, c);
    return typeof eff === "number" ? eff : null;
  });
  return isDiff ? computeDiffValue(colLabels, rowResolvedVals, ci) : computeTotalValue(colLabels, rowResolvedVals);
}

/** "Sheet → Row → Column" of a resolvable link, else null. */
function linkDescription(localSheets: StatusBuilderSheet[], cell: Cell): string | null {
  const link = cell.link;
  if (!link) return null;
  const srcSheet = localSheets.find((s) => s.stableId === link.sourceSheetId);
  const srcRow = srcSheet?.rows.find((r) => r.id === link.sourceRowId);
  const srcCol = srcSheet?.columns.find((c) => c.id === link.sourceColumnId);
  if (srcSheet && srcRow && srcCol) {
    return `${srcSheet.name} → ${srcRow.label || "(row)"} → ${srcCol.label || "(col)"}`;
  }
  return null;
}

/** What the cell shows and whether its link is broken or circular. */
function resolveDisplay(activeSheet: StatusBuilderSheet, row: SheetRow, ci: number, localSheets: StatusBuilderSheet[]) {
  const col = activeSheet.columns[ci];
  const isDiff = isDiffColumn(col.label);
  const isTotal = isTotalColumn(col.label);
  const cell = row.cells[ci] ?? { value: null };
  const isLinked = !!cell.link;

  let displayValue: DisplayValue;
  let isBroken = false;
  let isCyclic = false;

  if (isDiff || isTotal) {
    displayValue = computedValue(activeSheet, row, ci, localSheets, isDiff);
  } else if (cell.link) {
    const res = resolveCellValue(localSheets, cell.link.sourceSheetId, cell.link.sourceRowId, cell.link.sourceColumnId);
    displayValue = res.value;
    isBroken = res.broken;
    isCyclic = res.circular;
  } else {
    displayValue = cell.value;
  }
  return { isDiff, isTotal, cell, isLinked, displayValue, isBroken, isCyclic };
}

type ResolvedCell = ReturnType<typeof resolveDisplay>;

function cellLook(r: ResolvedCell) {
  const { displayValue, isDiff, isLinked, cell } = r;
  return {
    isNeg: typeof displayValue === "number" && displayValue < 0,
    isErrorVal: displayValue === "#REF!" || displayValue === "#CYCLE!",
    isTextVal: !isDiff && !isLinked && typeof cell.value === "string" && cell.value !== "-",
  };
}

function readOnlyTestId(r: ResolvedCell, ri: number, ci: number): string {
  return r.isLinked
    ? `sb-linked-cell-${ri}-${ci}`
    : r.isDiff
      ? `sb-diff-cell-${ri}-${ci}`
      : `sb-total-cell-${ri}-${ci}`;
}

function readOnlyTone(r: ResolvedCell, isErrorVal: boolean, isNeg: boolean): string {
  return isErrorVal
    ? "text-destructive-soft-foreground font-mono"
    : isNeg
      ? "text-destructive-soft-foreground"
      : r.isDiff
        ? "text-foreground font-medium"
        : r.isTotal
          ? "text-brand-soft-foreground font-semibold"
          : "text-foreground";
}

function readOnlyTitle(r: ResolvedCell, linkInfo: string | null): string {
  return r.isDiff
    ? factoryProductionText("factory-production.autoCalculatedDiff")
    : r.isTotal
      ? factoryProductionText("factory-production.autoCalculatedSumOf")
      : r.isLinked && linkInfo
        ? factoryProductionText("factory-production.linkedFrom", { linkInfo: String(linkInfo) })
        : "";
}

/** A computed (DIFF/TOTAL) or linked cell: read-only text with its link state icon. */
function ReadOnlyCellValue({
  r,
  ri,
  ci,
  linkInfo,
}: {
  r: ResolvedCell;
  ri: number;
  ci: number;
  linkInfo: string | null;
}) {
  const { isErrorVal, isNeg, isTextVal } = cellLook(r);
  const { isLinked, isBroken, isCyclic } = r;
  return (
    <div
      data-testid={readOnlyTestId(r, ri, ci)}
      className={`h-10 px-3 flex items-center gap-1 text-sm font-medium tabular-nums select-none cursor-default
                                    ${readOnlyTone(r, isErrorVal, isNeg)}
                                    ${isTextVal ? "justify-start" : "justify-center"}`}
      title={readOnlyTitle(r, linkInfo)}
    >
      {isLinked && !isBroken && !isCyclic && <Link2 className="h-2.5 w-2.5 text-brand-soft-foreground shrink-0" />}
      {(isBroken || isCyclic) && <Link2Off className="h-2.5 w-2.5 text-destructive-soft-foreground shrink-0" />}
      <span className="tabular-nums">{fmt(r.displayValue)}</span>
    </div>
  );
}

function ManualCellInput({
  r,
  ri,
  ci,
  name,
  actions,
}: {
  r: ResolvedCell;
  ri: number;
  ci: number;
  /** Accessible name: the row label and the column label. */
  name: string;
  actions: StatusCellActions;
}) {
  const { isNeg, isTextVal } = cellLook(r);
  return (
    <Input
      value={fmt(r.cell.value)}
      onChange={(e) => actions.setCellDirect(ri, ci, e.target.value)}
      readOnly={!actions.canEdit}
      onKeyDown={(e) => actions.handleCellKeyDown(e, ri, ci)}
      className={`h-10 border-0 bg-transparent px-3 text-sm font-medium shadow-none focus-visible:ring-1 focus-visible:ring-primary tabular-nums
                                    ${isNeg ? "text-destructive-soft-foreground" : ""}
                                    ${isTextVal ? "text-start" : "text-center"}`}
      aria-label={name}
      data-testid={`sb-input-cell-${ri}-${ci}`}
      dir="auto"
    />
  );
}

function cellBackground(r: ResolvedCell): string {
  return r.isDiff ? "bg-muted/20" : r.isTotal ? "bg-brand/[0.075]/[0.13]" : "";
}

/** The link description and the index of the source sheet to jump to (-1 when not linked). */
function linkTarget(r: ResolvedCell, localSheets: StatusBuilderSheet[]) {
  const { cell, isLinked, isBroken, isCyclic } = r;
  const linkInfo = isLinked && !isBroken && !isCyclic ? linkDescription(localSheets, cell) : null;
  const sourceSheetId = isLinked ? cell.link?.sourceSheetId : undefined;
  const srcSheetIdxForJump =
    sourceSheetId !== undefined ? localSheets.findIndex((s) => s.stableId === sourceSheetId) : -1;
  return { linkInfo, srcSheetIdxForJump };
}

function CellLinkMenu({
  r,
  ri,
  ci,
  linkInfo,
  sourceSheetIdx,
  actions,
}: {
  r: ResolvedCell;
  ri: number;
  ci: number;
  linkInfo: string | null;
  sourceSheetIdx: number;
  actions: StatusCellActions;
}) {
  return (
    <StatusCellLinkMenu
      rowIdx={ri}
      colIdx={ci}
      isLinked={r.isLinked}
      isBroken={r.isBroken || r.isCyclic}
      linkInfo={linkInfo}
      canEdit={actions.canEdit}
      sourceSheetIdx={sourceSheetIdx}
      onJumpToSource={actions.setActiveIdx}
      onOpenLinkDialog={() => actions.openLinkDialog(ri, ci)}
      onUnlink={() => actions.unlinkCell(ri, ci)}
      onCopyAsManual={() => actions.copyLinkValueAsManual(ri, ci)}
    />
  );
}

/** A manual cell's accessible name: its row label and column label. */
function cellName(row: SheetRow, col: { label: string }, ri: number, ci: number): string {
  return `${row.label || factoryProductionText("factory-production.row2", { number: ri + 1 })} ${col.label || factoryProductionText("factory-production.column2", { number: ci + 1 })}`;
}

export function StatusSheetCell({
  activeSheet,
  row,
  ri,
  ci,
  actions,
}: {
  activeSheet: StatusBuilderSheet;
  row: SheetRow;
  ri: number;
  ci: number;
  actions: StatusCellActions;
}) {
  const { canEdit, localSheets, hiddenColIds } = actions;
  const col = activeSheet.columns[ci];
  const r = resolveDisplay(activeSheet, row, ci, localSheets);
  const { isDiff, isTotal, isLinked } = r;
  const { linkInfo, srcSheetIdxForJump } = linkTarget(r, localSheets);

  return (
    <td
      className={`border-b border-e border-border/50 px-0 py-0 ${cellBackground(r)} ${hiddenColIds.includes(col.id) ? "hidden" : ""}`}
    >
      <div className="relative group/cell">
        {isDiff || isTotal || isLinked ? (
          <ReadOnlyCellValue r={r} ri={ri} ci={ci} linkInfo={linkInfo} />
        ) : (
          <ManualCellInput r={r} ri={ri} ci={ci} name={cellName(row, col, ri, ci)} actions={actions} />
        )}

        {/* Link menu */}
        {!isDiff && !isTotal && (canEdit || isLinked) && (
          <CellLinkMenu
            r={r}
            ri={ri}
            ci={ci}
            linkInfo={linkInfo}
            sourceSheetIdx={srcSheetIdxForJump}
            actions={actions}
          />
        )}
      </div>
    </td>
  );
}
