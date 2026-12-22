import type { SaleRow, InventoryItem } from "../pos-components/posTypes";
import {
  POS_COLUMNS,
  getPosPickerInventory,
  getPosKeyboardHighlightedIndex,
  stepPosKeyboardHighlight,
} from "../utils/posCalculations";
import { posText } from "@/i18n/catalog/pos";

interface PosKeyboardNavigationParams {
  rows: SaleRow[];
  activeRow: number | null;
  highlightedIndex: number;
  inventory: InventoryItem[];
  canSellNegativeStock?: boolean;
  setSelectedCell: React.Dispatch<React.SetStateAction<{ row: number; col: number }>>;
  setHighlightedIndex: React.Dispatch<React.SetStateAction<number>>;
  setRows: React.Dispatch<React.SetStateAction<SaleRow[]>>;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
  focusCell: (row: number, col: number) => void;
  focusInventoryPicker?: () => void;
  selectItem: (item: InventoryItem, targetRowOverride?: number) => void;
}

/**
 * Grid keyboard navigation (arrows, Enter, Tab, Backspace) for the POS sale
 * rows, including item-search highlight navigation.
 * Extracted from usePosHandlers.ts (Phase 18 structural split) — logic unchanged.
 */
export function usePosKeyboardNavigation({
  rows,
  activeRow,
  highlightedIndex,
  inventory,
  canSellNegativeStock = false,
  setSelectedCell,
  setHighlightedIndex,
  setRows,
  toast,
  focusCell,
  focusInventoryPicker,
  selectItem,
}: PosKeyboardNavigationParams) {
  function move(row: number, col: number) {
    setSelectedCell({ row, col });
    focusCell(row, col);
  }

  function advanceRow(rowIndex: number, colIndex: number) {
    if (POS_COLUMNS[colIndex]?.key === "quantity") {
      move(rowIndex, colIndex + 1);
    } else if (POS_COLUMNS[colIndex]?.key === "rate") {
      if (!rows[rowIndex + 1]) {
        setRows((prev) => [
          ...prev,
          { id: String(Date.now()), itemName: "", quantity: 0, rate: 0, rateUSD: 0, amount: 0 },
        ]);
        setTimeout(() => focusCell(rows.length, 0), 50);
      } else {
        move(rowIndex + 1, 0);
      }
    } else if (rowIndex < rows.length - 1) {
      move(rowIndex + 1, colIndex);
    }
  }

  function chooseItem(items: InventoryItem[], index: number, row: number) {
    const item = items[index] ?? (index === -1 ? items[0] : undefined);
    if (item) selectItem(item, row);
  }

  function navigateResults(e: React.KeyboardEvent, items: InventoryItem[], index: number, row: number) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const direction = e.key === "ArrowDown" ? 1 : -1;
      setHighlightedIndex((prev) => stepPosKeyboardHighlight(items, prev, direction, canSellNegativeStock));
      return true;
    }
    if (e.key !== "Enter") return false;
    e.preventDefault();
    chooseItem(items, index, row);
    return true;
  }

  function handleTab(e: React.KeyboardEvent, rowIndex: number, colIndex: number, hasUnselectedItem: boolean) {
    if (hasUnselectedItem) {
      e.preventDefault();
      toast({
        title: posText("pos.usePosKeyboardNavigation.invalidItem"),
        description: posText("pos.usePosKeyboardNavigation.pleaseSelectAnItemFromThe"),
        variant: "destructive",
      });
      return;
    }
    if (!e.shiftKey && colIndex < maxCol) {
      e.preventDefault();
      move(rowIndex, colIndex + 1);
    }
  }
  const maxCol = POS_COLUMNS.length - 4; // Exclude plBale, totalPL, delete
  // ISSUE 9: Real keyboard navigation — returns a handler bound to current searchTerm
  const makeHandleKeyDown = (searchTerm: string) => (e: React.KeyboardEvent, rowIndex: number, colIndex: number) => {
    const isItemNameField = POS_COLUMNS[colIndex]?.key === "itemName";
    // Must match InventoryPicker's order exactly or the highlighted row and
    // Enter/Tab can resolve to different stock items.
    // Read the active row input directly, avoiding a one-render stale search
    // when the cashier types and immediately presses an arrow.
    const visibleTerm = isItemNameField ? (e.currentTarget as HTMLInputElement).value : searchTerm;
    const filteredItems = getPosPickerInventory(inventory, visibleTerm);
    const selectedIndex = getPosKeyboardHighlightedIndex(filteredItems, highlightedIndex, canSellNegativeStock);

    const showingResults = isItemNameField && filteredItems.length > 0;
    if (showingResults && navigateResults(e, filteredItems, selectedIndex, rowIndex)) return;
    const currentRow = rows[rowIndex];
    const hasUnselectedItem = isItemNameField && currentRow?.itemName?.trim() && !currentRow?.stockItemId;

    // From the sale-line Item field, Right Arrow opens the actual inventory
    // search in the sidebar. Previously it showed "Invalid item" and trapped
    // cashiers in the grid even while matching products were visible.
    const matchesNameFieldKeyArrow = () => isItemNameField && e.key === "ArrowRight" && hasUnselectedItem;
    if (matchesNameFieldKeyArrow()) {
      e.preventDefault();
      focusInventoryPicker?.();
      return;
    }
    // A partial name is a search query, not an invalid item yet. Keep the
    // cursor in the input when there are no matches; never show the old
    // misleading validation warning simply for pressing navigation keys.

    if (hasUnselectedItem && filteredItems.length === 0 && ["ArrowUp", "ArrowDown", "Enter"].includes(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === "Tab") {
      if (showingResults && activeRow === rowIndex && !e.shiftKey) {
        e.preventDefault();
        chooseItem(filteredItems, selectedIndex, rowIndex);
        return;
      }
      handleTab(e, rowIndex, colIndex, Boolean(hasUnselectedItem));
      return;
    }
    navigateGrid(e, rowIndex, colIndex, isItemNameField);
  };
  function navigateGrid(e: React.KeyboardEvent, row: number, col: number, inSearch: boolean) {
    switch (e.key) {
      case "ArrowUp":
      case "ArrowDown":
        e.preventDefault();
        moveVertically(row, col, e.key === "ArrowUp" ? -1 : 1);
        break;
      case "Enter":
        e.preventDefault();
        advanceRow(row, col);
        break;
      case "ArrowLeft":
      case "ArrowRight":
        moveHorizontally(e, row, col, inSearch);
        break;
      case "Backspace":
        backspaceFromEmptyCell(e, row, col);
        break;
    }
  }

  function moveVertically(row: number, col: number, step: number) {
    const target = row + step;
    if (target >= 0 && target < rows.length) move(target, col);
  }

  function moveHorizontally(e: React.KeyboardEvent, row: number, col: number, inSearch: boolean) {
    // Left stays in the item search so the cashier can move the caret.
    if (e.key === "ArrowLeft" && inSearch) return;
    e.preventDefault();
    if (e.key === "ArrowLeft") {
      if (col > 0) move(row, col - 1);
    } else if (col < maxCol) move(row, col + 1);
  }

  function backspaceFromEmptyCell(e: React.KeyboardEvent, row: number, col: number) {
    const key = POS_COLUMNS[col]?.key;
    if ((e.target as HTMLInputElement).value === "" && (key === "quantity" || key === "rate")) {
      e.preventDefault();
      move(row, col - 1);
    }
  }
  return { makeHandleKeyDown };
}
