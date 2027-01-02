import { Button } from "@/components/ui/button";
import { usePosNumericDraft } from "../hooks/usePosNumericDraft";
import { Trash2 } from "lucide-react";
import type { PosToast, SaleRow } from "./posTypes";
import { PosCartCell, PosCartGrid, PosCartRow, PosCartSummary } from "./PosCartGrid";
import { sumPosDisplayAmounts, type POSColumn } from "../utils/posCalculations";
import { SaleGridProfitCell } from "./SaleGridProfitCell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface SaleGridProps {
  rows: SaleRow[];
  columns: POSColumn[];
  selectedCell: { row: number; col: number };
  highlightedIndex: number;
  matchingItemCount: number;
  pickerListId: string;
  setSelectedCell: (cell: { row: number; col: number }) => void;
  updateRow: (index: number, field: keyof SaleRow, value: string | number) => void;
  handleDeleteRow: (index: number) => void;
  handleKeyDown: (e: React.KeyboardEvent, rowIndex: number, colIndex: number) => void;
  setActiveRow: (row: number | null) => void;
  setSearchTerm: (term: string) => void;
  setHighlightedIndex: (index: number) => void;
  getStockWarning: (row: SaleRow) => string | null;
  formatDisplayAmount: (amount: number) => string;
  activeCurrency: string;
  exchangeRate: number | null;
  inputRefs: React.MutableRefObject<{ [key: string]: HTMLInputElement }>;
  clearActiveRowTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  focusCell: (rowIndex: number, colIndex: number) => void;
  toast: PosToast;
  /** When true (edit mode), skip the "incomplete item" mousedown guard so
   *  items loaded from the DB don't lock the entire grid. */
  isEditMode?: boolean;
}

export function SaleGrid(props: SaleGridProps) {
  const {
    rows,
    columns,
    handleDeleteRow,
    formatDisplayAmount,
    activeCurrency,
    exchangeRate,
    focusCell,
    toast,
    isEditMode = false,
  } = props;
  const { t } = useModuleTranslation(posCatalog);
  const numericDraft = usePosNumericDraft();

  const validCount = rows.filter((r) => r.amount > 0).length;
  const qty = rows.reduce((s, r) => s + (r.quantity || 0), 0);
  const total = sumPosDisplayAmounts(rows);
  return (
    <PosCartGrid
      columns={columns}
      className="flex-1"
      minWidthClassName={columns.some((column) => column.key === "plBale") ? "min-w-[552px]" : "min-w-[424px]"}
      bodyMaxHeight="var(--workspace-editor-max-height)"
      summary={<PosCartSummary itemCount={validCount} quantity={qty} total={formatDisplayAmount(total)} />}
    >
      {rows.map((row, rowIndex) => (
        <PosCartRow key={row.id} index={rowIndex}>
          {columns.map((col, colIndex) => (
            <PosCartCell
              key={col.key}
              width={col.width}
              className={`h-9 ${col.key === "amount" ? "bg-muted/30" : ""}`}
              onMouseDown={(_e) => {
                // In edit mode all rows are loaded from the DB and already
                // have valid stockItemIds, so the incomplete-item guard is
                // irrelevant and would incorrectly lock the grid.
                if (isEditMode) return;
                const invalidIdx = rows.findIndex((r) => r.itemName?.trim() && !r.stockItemId);
                if (invalidIdx !== -1 && !(rowIndex === invalidIdx && col.key === "itemName")) {
                  // Show warning but do NOT call e.preventDefault() — that
                  // would block focus on every input and lock the entire grid.
                  toast({
                    title: t("pos.saleGrid.selectAnItemFirst"),
                    description: t("pos.saleGrid.rowHasAnIncompleteItemPlease", { value: String(invalidIdx + 1) }),
                    variant: "destructive",
                  });
                  focusCell(invalidIdx, 0);
                }
              }}
            >
              {col.key === "delete" ? (
                <div className="flex items-center justify-center h-full opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity duration-150">
                  {rows.length > 1 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteRow(rowIndex)}
                      className="h-8 w-8"
                      aria-label={t("pos.saleGrid.removeLine", { value: String(rowIndex + 1) })}
                      data-testid={`button-delete-row-${rowIndex}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              ) : col.key === "plBale" || col.key === "totalPL" ? (
                <SaleGridProfitCell
                  row={row}
                  lineTotal={col.key === "totalPL"}
                  activeCurrency={activeCurrency}
                  exchangeRate={exchangeRate}
                  formatDisplayAmount={formatDisplayAmount}
                />
              ) : (
                <SaleGridInput {...{ grid: props, row, rowIndex, col, colIndex, numericDraft }} />
              )}
            </PosCartCell>
          ))}
        </PosCartRow>
      ))}
    </PosCartGrid>
  );
}

type SaleGridInputProps = {
  grid: SaleGridProps;
  row: SaleRow;
  rowIndex: number;
  col: POSColumn;
  colIndex: number;
  numericDraft: ReturnType<typeof usePosNumericDraft>;
};
function SaleGridInput({ grid, row, rowIndex, col, colIndex, numericDraft }: SaleGridInputProps) {
  const { t } = useModuleTranslation(posCatalog);
  const {
    inputRefs,
    activeCurrency,
    updateRow,
    setSearchTerm,
    setHighlightedIndex,
    handleKeyDown,
    clearActiveRowTimerRef,
    setActiveRow,
    getStockWarning,
  } = grid;
  const isNumeric = col.key === "quantity" || col.key === "rate";
  const isItem = col.key === "itemName";
  const isAmount = col.key === "amount";
  return (
    <input
      ref={(el) => {
        if (el) inputRefs.current[`${rowIndex}-${colIndex}`] = el;
      }}
      {...itemPickerAttributes(grid, isItem)}
      type={isNumeric ? "number" : "text"}
      inputMode={isNumeric ? "decimal" : undefined}
      step={isNumeric ? "any" : undefined}
      value={saleGridInputValue({ grid, row, col, numericDraft, isNumeric, isAmount })}
      onChange={(e) => {
        if (isNumeric) {
          numericDraft.remember(`${row.id}:${col.key}:${activeCurrency}`, e.target.value);
        }
        if (!isAmount) {
          updateRow(rowIndex, col.key as keyof SaleRow, e.target.value);
          if (isItem) {
            setSearchTerm(e.target.value);
            setHighlightedIndex(0);
          }
        }
      }}
      onKeyDown={(e) => handleKeyDown(e, rowIndex, colIndex)}
      onFocus={() => focusSaleGridInput({ grid, row, rowIndex, colIndex, isItem, isNumeric, t })}
      onBlur={() => {
        numericDraft.clear(`${row.id}:${col.key}:${activeCurrency}`);
        if (isItem) {
          clearActiveRowTimerRef.current = setTimeout(() => {
            setActiveRow(null);
          }, 200);
        }
      }}
      readOnly={isAmount}
      title={isItem && row.itemName ? row.itemName : undefined}
      className={saleGridInputClass(isNumeric, isAmount, col.key === "quantity" && Boolean(getStockWarning(row)))}
      placeholder={isItem ? t("pos.typeToSearch") : ""}
      aria-label={t("pos.saleGrid.line", { label: col.label, value: String(rowIndex + 1) })}
      data-testid={`input-${col.key}-${rowIndex}`}
    />
  );
}

function focusSaleGridInput({
  grid,
  row,
  rowIndex,
  colIndex,
  isItem,
  isNumeric,
  t,
}: Pick<SaleGridInputProps, "grid" | "row" | "rowIndex" | "colIndex"> & {
  isItem: boolean;
  isNumeric: boolean;
  t: (key: "pos.saleGrid.invalidItem" | "pos.saleGrid.pleaseSelectAnItemFromThe") => string;
}) {
  const {
    clearActiveRowTimerRef,
    setSelectedCell,
    setActiveRow,
    setSearchTerm,
    setHighlightedIndex,
    toast,
    focusCell,
  } = grid;
  if (clearActiveRowTimerRef.current) clearTimeout(clearActiveRowTimerRef.current);
  setSelectedCell({ row: rowIndex, col: colIndex });
  if (isItem) {
    setActiveRow(rowIndex);
    setSearchTerm(row.itemName);
    setHighlightedIndex(0);
  } else if (isNumeric && row.itemName?.trim() && !row.stockItemId) {
    toast({
      title: t("pos.saleGrid.invalidItem"),
      description: t("pos.saleGrid.pleaseSelectAnItemFromThe"),
      variant: "destructive",
    });
    setTimeout(() => {
      setSelectedCell({ row: rowIndex, col: 0 });
      focusCell(rowIndex, 0);
      setActiveRow(rowIndex);
      setSearchTerm(row.itemName);
      setHighlightedIndex(0);
    }, 0);
    return;
  }
}

function itemPickerAttributes(grid: SaleGridProps, isItem: boolean): React.InputHTMLAttributes<HTMLInputElement> {
  if (!isItem) return {};
  const { matchingItemCount, pickerListId, highlightedIndex } = grid;
  return {
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": matchingItemCount > 0,
    "aria-controls": pickerListId,
    "aria-activedescendant":
      matchingItemCount > 0 && highlightedIndex >= 0
        ? `${pickerListId}-item-${Math.min(highlightedIndex, matchingItemCount - 1)}`
        : undefined,
  };
}

function saleGridInputValue({
  grid,
  row,
  col,
  numericDraft,
  isNumeric,
  isAmount,
}: Pick<SaleGridInputProps, "grid" | "row" | "col" | "numericDraft"> & { isNumeric: boolean; isAmount: boolean }) {
  if (isAmount) return grid.formatDisplayAmount(row.amount);
  if (isNumeric && (col.key === "quantity" || col.key === "rate"))
    return numericDraft.valueFor(`${row.id}:${col.key}:${grid.activeCurrency}`, row[col.key]);
  return row[col.key as keyof SaleRow];
}

function saleGridInputClass(isNumeric: boolean, isAmount: boolean, hasWarning: boolean) {
  return `w-full h-full px-1.5 sm:px-3 bg-transparent outline-hidden focus:bg-accent/20 text-xs sm:text-sm ${
    isNumeric || isAmount ? "font-mono text-end" : ""
  } ${isAmount ? "cursor-not-allowed" : ""} ${hasWarning ? "text-destructive font-bold" : ""}`;
}
