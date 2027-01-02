// The sale-line grid: cell focus and keyboard movement, item search, picking an
// item into a line and editing a line's quantity or price.
import { useMemo, useRef, useState } from "react";
import type { AuthMe } from "@shared/apiTypes";
import type { PosToast } from "../pos-components/posTypes";
import type { SaleGridProps } from "../pos-components/SaleGrid";
import type { InventoryPickerProps } from "../pos-components/InventoryPicker";
import { usePosRowCalculations } from "../hooks/usePosRowCalculations";
import { usePosKeyboardNavigation } from "../hooks/usePosKeyboardNavigation";
import { makeFocusCell } from "../utils/posKeyboardHelpers";
import {
  POS_COLUMNS,
  formatDisplayAmount,
  getPosKeyboardHighlightedIndex,
  getPosPickerInventory,
} from "../utils/posCalculations";
import type { PosCart, PosLineEditing, PosSaleCurrency } from "./posSaleContracts";
import type { PosInventory } from "./usePosInventory";

export const POS_PICKER_LIST_ID = "pos-desktop-item-options";

export interface PosSaleGridInput {
  cart: PosCart;
  inventory: PosInventory;
  currency: PosSaleCurrency;
  user: { authUser?: AuthMe | null; posUser?: AuthMe | null; canSellNegativeStock: boolean };
  editing: boolean;
  toast: PosToast;
  /** Reports an item the stock rule refused (the zero-stock alert). */
  outOfStock: { setItemName: (name: string) => void; setOpen: (open: boolean) => void };
}

export function usePosSaleGrid({ cart, inventory, currency, user, editing, toast, outOfStock }: PosSaleGridInput) {
  const { rows, setRows } = cart;
  const { activeCurrency, exchangeRate } = currency;
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [activeRow, setActiveRow] = useState<number | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const inputRefs = useRef<{ [key: string]: HTMLInputElement }>({});
  const itemListRef = useRef<HTMLDivElement>(null);
  const clearActiveRowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inventoryPickerSearchRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const focusCell = makeFocusCell(inputRefs);

  const { selectItem, updateRow, ensureItemSellable, resolveItemRate } = usePosRowCalculations({
    rows,
    activeRow,
    setRows,
    setSearchTerm,
    setZeroStockItem: outOfStock.setItemName,
    setZeroStockAlert: outOfStock.setOpen,
    lastSoldPrices: inventory.lastSoldPrices,
    activeCurrency,
    exchangeRate,
    authUser: user.authUser,
    posUser: user.posUser,
    focusCell,
  });
  const { makeHandleKeyDown } = usePosKeyboardNavigation({
    rows,
    activeRow,
    highlightedIndex,
    inventory: inventory.inventory,
    canSellNegativeStock: user.canSellNegativeStock,
    setSelectedCell,
    setHighlightedIndex,
    setRows,
    toast,
    focusCell,
    focusInventoryPicker: () => inventoryPickerSearchRef.current?.focus(),
    selectItem,
  });
  const matchingItems = useMemo(
    () => getPosPickerInventory(inventory.inventory, searchTerm),
    [inventory.inventory, searchTerm]
  );
  const formatAmount = (v: number) => formatDisplayAmount(activeCurrency, v);

  const lines: PosLineEditing = {
    inventory: inventory.inventory,
    selectItem,
    ensureItemSellable,
    resolveItemRate,
    updateRow,
    searchTerm,
    setSearchTerm,
  };
  const gridProps: SaleGridProps = {
    rows,
    columns: POS_COLUMNS,
    selectedCell,
    highlightedIndex: getPosKeyboardHighlightedIndex(matchingItems, highlightedIndex, user.canSellNegativeStock),
    matchingItemCount: matchingItems.length,
    pickerListId: POS_PICKER_LIST_ID,
    setSelectedCell,
    updateRow,
    handleDeleteRow: (i) => setRows(rows.filter((_, idx) => idx !== i)),
    handleKeyDown: makeHandleKeyDown(searchTerm),
    setActiveRow,
    setSearchTerm,
    setHighlightedIndex,
    getStockWarning: () => null,
    formatDisplayAmount: formatAmount,
    activeCurrency,
    exchangeRate,
    inputRefs,
    clearActiveRowTimerRef,
    focusCell,
    toast,
    isEditMode: editing,
  };
  const pickerProps: InventoryPickerProps = {
    inventory: inventory.inventory,
    // The item input blurs on the click, clearing activeRow; selectedCell still holds its row.
    selectItem: (item) => selectItem(item, activeRow ?? selectedCell.row),
    onSearchTermChange: setSearchTerm,
    searchInputRef: inventoryPickerSearchRef,
    listId: POS_PICKER_LIST_ID,
    itemListRef,
    highlightedIndex,
    setHighlightedIndex,
    canSellNegativeStock: user.canSellNegativeStock,
    syncTerm: searchTerm,
    priceOf: (item) => startingPrice(resolveItemRate(item).displayRate, formatAmount),
  };
  return {
    lines,
    desktop: { gridProps, pickerProps },
    mobileSearchInputRef,
    formatAmount,
    focusLine: (row: number) => {
      setSelectedCell({ row, col: 0 });
      focusCell(row, 0);
    },
  };
}

/** The price shown on an item to pick; an item without one shows nothing rather than zero. */
const startingPrice = (rate: number, format: (amount: number) => string) => (rate > 0 ? format(rate) : "");
