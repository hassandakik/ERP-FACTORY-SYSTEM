// Extracted from ./FactoryStatusBuilder.tsx
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";
import { StatusAddRow } from "../factorystatusbuilder/components/StatusAddRow";
import { StatusSheetCell } from "./FactoryStatusBuilderSheetCell";
import { StatusDiffFooterRow } from "../factorystatusbuilder/components/StatusDiffFooterRow";
import type { StatusBuilderSheet } from "@/pages/factory/factorystatusbuilder/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { PendingDelete } from "@/pages/factory/factorystatusbuilder/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

function StatusRowLabelCell({
  label,
  ri,
  fmtLabel,
  setRowLabel,
  canEdit,
  setPendingDelete,
}: {
  label: string;
  ri: number;
  fmtLabel: (label: string) => string;
  setRowLabel: (rowIdx: number, val: string) => void;
  canEdit: boolean;
  setPendingDelete: Dispatch<SetStateAction<PendingDelete | null>>;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <td className="border-b border-e border-border/50 bg-muted/20 px-2 py-1 group-hover:bg-muted/40">
      <div className="flex items-center gap-1">
        <Input
          value={fmtLabel(label)}
          onChange={(e) => setRowLabel(ri, e.target.value)}
          readOnly={!canEdit}
          className="h-9 flex-1 border-0 bg-transparent px-2 text-sm font-medium text-foreground shadow-none focus-visible:ring-1 focus-visible:ring-primary"
          aria-label={t("factory-production.label")}
          data-testid={`sb-input-row-label-${ri}`}
          dir="auto"
        />
        {canEdit && (
          <button
            aria-label={t("factory-production.delete2", {
              fmtLabel: String(fmtLabel(label) || t("factory-production.row", { value: String(ri + 1) })),
            })}
            data-testid={`sb-button-remove-row-${ri}`}
            onClick={() =>
              setPendingDelete({
                type: "row",
                idx: ri,
                label: fmtLabel(label) || t("factory-production.row", { value: String(ri + 1) }),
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
  );
}

interface FactoryStatusBuilderSheetBodyProps {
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
}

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
}: FactoryStatusBuilderSheetBodyProps) {
  const actions = {
    canEdit,
    localSheets,
    hiddenColIds,
    setCellDirect,
    handleCellKeyDown,
    setActiveIdx,
    openLinkDialog,
    unlinkCell,
    copyLinkValueAsManual,
  };
  return (
    <tbody>
      {activeSheet.rows.map((row, ri) => (
        <tr key={row.id} className="group transition-colors hover:bg-blue-500/[0.035] dark:hover:bg-blue-400/[0.055]">
          {/* Row label */}
          <StatusRowLabelCell
            label={row.label}
            ri={ri}
            fmtLabel={fmtLabel}
            setRowLabel={setRowLabel}
            canEdit={canEdit}
            setPendingDelete={setPendingDelete}
          />

          {/* Data cells */}
          {activeSheet.columns.map((col, ci) => (
            <StatusSheetCell key={col.id} activeSheet={activeSheet} row={row} ri={ri} ci={ci} actions={actions} />
          ))}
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
