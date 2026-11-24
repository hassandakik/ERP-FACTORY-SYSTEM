// Extracted from ./FactoryStatusBuilder.tsx
import { Input } from "@/components/ui/input";
import { X, Link2, Link2Off } from "lucide-react";
import type { CellValue } from "./factorystatusbuilder/types";
import {
  computeDiffValue,
  computeTotalValue,
  fmt,
  getEffectiveValue,
  isDiffColumn,
  isTotalColumn,
  resolveCellValue,
} from "./factorystatusbuilder/utils";
import { StatusAddRow } from "./factorystatusbuilder/components/StatusAddRow";
import { StatusCellLinkMenu } from "./factorystatusbuilder/components/StatusCellLinkMenu";
import { StatusDiffFooterRow } from "./factorystatusbuilder/components/StatusDiffFooterRow";
import type { StatusBuilderSheet } from "@/pages/factory/factorystatusbuilder/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { PendingDelete } from "@/pages/factory/factorystatusbuilder/types";

export function FactoryStatusBuilderSheetBody({
  activeSheet,
  fmtLabel,
  setRowLabel,
  canEdit,
  setPendingDelete,
  localSheets,
  hiddenColIds,
  setCellDirect,
  handleCellKeyDown,
  setActiveIdx,
  openLinkDialog,
  unlinkCell,
  copyLinkValueAsManual,
  addRow,
  diffRow,
}: {
  activeSheet: StatusBuilderSheet;
  fmtLabel: (label: string) => string;
  setRowLabel: (rowIdx: number, val: string) => void;
  canEdit: boolean;
  setPendingDelete: Dispatch<SetStateAction<PendingDelete | null>>;
  localSheets: StatusBuilderSheet[];
  hiddenColIds: string[];
  setCellDirect: (rowIdx: number, colIdx: number, val: string) => void;
  handleCellKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, ri: number, ci: number) => void;
  setActiveIdx: Dispatch<SetStateAction<number>>;
  openLinkDialog: (rowIdx: number, colIdx: number) => void;
  unlinkCell: (rowIdx: number, colIdx: number) => void;
  copyLinkValueAsManual: (rowIdx: number, colIdx: number) => void;
  addRow: () => void;
  diffRow: (number | null)[];
}) {
  return (
    <tbody>
      {activeSheet.rows.map((row, ri) => (
        <tr key={row.id} className="group transition-colors hover:bg-blue-500/[0.035] dark:hover:bg-blue-400/[0.055]">
          {/* Row label */}
          <td className="border-b border-r border-border/50 bg-muted/20 px-2 py-1 group-hover:bg-muted/40">
            <div className="flex items-center gap-1">
              <Input
                value={fmtLabel(row.label)}
                onChange={(e) => setRowLabel(ri, e.target.value)}
                readOnly={!canEdit}
                className="h-9 flex-1 border-0 bg-transparent px-2 text-sm font-medium text-foreground shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                data-testid={`sb-input-row-label-${ri}`}
                dir="auto"
              />
              {canEdit && (
                <button
                  data-testid={`sb-button-remove-row-${ri}`}
                  onClick={() =>
                    setPendingDelete({
                      type: "row",
                      idx: ri,
                      label: fmtLabel(row.label) || `Row ${ri + 1}`,
                    })
                  }
                  className="text-muted-foreground hover:text-destructive shrink-0 transition-colors opacity-0 group-hover:opacity-100 touch:opacity-100"
                  style={{ visibility: "visible" }}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </td>

          {/* Data cells */}
          {activeSheet.columns.map((col, ci) => {
            const isDiff = isDiffColumn(col.label);
            const isTotal = isTotalColumn(col.label);
            const cell = row.cells[ci] ?? { value: null };
            const isLinked = !!cell.link;

            let displayValue: CellValue | "#REF!" | "#CYCLE!";
            let isBroken = false;
            let isCyclic = false;

            if (isDiff || isTotal) {
              const colLabels = activeSheet.columns.map((c) => c.label);
              const rowResolvedVals: (number | null)[] = activeSheet.columns.map((_, idx) => {
                const c = row.cells[idx] ?? { value: null };
                const eff = getEffectiveValue(localSheets, c);
                return typeof eff === "number" ? eff : null;
              });
              displayValue = isDiff
                ? computeDiffValue(colLabels, rowResolvedVals, ci)
                : computeTotalValue(colLabels, rowResolvedVals);
            } else if (isLinked) {
              const res = resolveCellValue(
                localSheets,
                cell.link!.sourceSheetId,
                cell.link!.sourceRowId,
                cell.link!.sourceColumnId
              );
              displayValue = res.value;
              isBroken = res.broken;
              isCyclic = res.circular;
            } else {
              displayValue = cell.value;
            }

            const isNeg = typeof displayValue === "number" && displayValue < 0;
            const isErrorVal = displayValue === "#REF!" || displayValue === "#CYCLE!";
            const isTextVal = !isDiff && !isLinked && typeof cell.value === "string" && cell.value !== "-";

            let linkInfo: string | null = null;
            if (isLinked && !isBroken && !isCyclic) {
              const srcSheet = localSheets.find((s) => s.stableId === cell.link!.sourceSheetId);
              const srcRow = srcSheet?.rows.find((r) => r.id === cell.link!.sourceRowId);
              const srcCol = srcSheet?.columns.find((c) => c.id === cell.link!.sourceColumnId);
              if (srcSheet && srcRow && srcCol) {
                linkInfo = `${srcSheet.name} → ${srcRow.label || "(row)"} → ${srcCol.label || "(col)"}`;
              }
            }

            const srcSheetIdxForJump = isLinked
              ? localSheets.findIndex((s) => s.stableId === cell.link!.sourceSheetId)
              : -1;

            return (
              <td
                key={col.id}
                className={`border-b border-r border-border/50 px-0 py-0 ${isDiff ? "bg-muted/20" : isTotal ? "bg-blue-500/[0.075] dark:bg-blue-600/[0.13]" : ""} ${hiddenColIds.includes(col.id) ? "hidden" : ""}`}
              >
                <div className="relative group/cell">
                  {isDiff || isTotal || isLinked ? (
                    <div
                      data-testid={
                        isLinked
                          ? `sb-linked-cell-${ri}-${ci}`
                          : isDiff
                            ? `sb-diff-cell-${ri}-${ci}`
                            : `sb-total-cell-${ri}-${ci}`
                      }
                      className={`h-10 px-3 flex items-center gap-1 text-sm font-medium tabular-nums select-none cursor-default
                                    ${isErrorVal ? "text-red-500 font-mono" : isNeg ? "text-red-500" : isDiff ? "text-foreground font-medium" : isTotal ? "text-blue-700 dark:text-blue-300 font-semibold" : "text-foreground"}
                                    ${isTextVal ? "justify-start" : "justify-center"}`}
                      title={
                        isDiff
                          ? "Auto-calculated: DIFF"
                          : isTotal
                            ? "Auto-calculated: sum of all columns"
                            : isLinked && linkInfo
                              ? `Linked from: ${linkInfo}`
                              : ""
                      }
                    >
                      {isLinked && !isBroken && !isCyclic && <Link2 className="h-2.5 w-2.5 text-blue-400 shrink-0" />}
                      {(isBroken || isCyclic) && <Link2Off className="h-2.5 w-2.5 text-red-400 shrink-0" />}
                      <span className="tabular-nums">{fmt(displayValue)}</span>
                    </div>
                  ) : (
                    <Input
                      value={fmt(cell.value)}
                      onChange={(e) => setCellDirect(ri, ci, e.target.value)}
                      readOnly={!canEdit}
                      onKeyDown={(e) => handleCellKeyDown(e, ri, ci)}
                      className={`h-10 border-0 bg-transparent px-3 text-sm font-medium shadow-none focus-visible:ring-1 focus-visible:ring-primary tabular-nums
                                    ${isNeg ? "text-red-500" : ""}
                                    ${isTextVal ? "text-left" : "text-center"}`}
                      data-testid={`sb-input-cell-${ri}-${ci}`}
                      dir="auto"
                    />
                  )}

                  {/* Link menu */}
                  {!isDiff && !isTotal && (canEdit || isLinked) && (
                    <StatusCellLinkMenu
                      rowIdx={ri}
                      colIdx={ci}
                      isLinked={isLinked}
                      isBroken={isBroken || isCyclic}
                      linkInfo={linkInfo}
                      canEdit={canEdit}
                      sourceSheetIdx={srcSheetIdxForJump}
                      onJumpToSource={setActiveIdx}
                      onOpenLinkDialog={() => openLinkDialog(ri, ci)}
                      onUnlink={() => unlinkCell(ri, ci)}
                      onCopyAsManual={() => copyLinkValueAsManual(ri, ci)}
                    />
                  )}
                </div>
              </td>
            );
          })}
          {/* Add column placeholder */}
          <td className="border border-border" />
        </tr>
      ))}

      {canEdit && (
        <StatusAddRow
          columnIds={activeSheet.columns.map((col) => col.id)}
          hiddenColumnIds={hiddenColIds}
          onAddRow={addRow}
        />
      )}

      {/* Footer — DIFFERENCE row */}
      {activeSheet.rows.length > 0 && (
        <StatusDiffFooterRow
          diffRow={diffRow}
          columnIds={activeSheet.columns.map((col) => col.id)}
          hiddenColumnIds={hiddenColIds}
        />
      )}
    </tbody>
  );
}
