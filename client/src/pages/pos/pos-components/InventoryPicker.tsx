import { useState, useLayoutEffect, useId, useRef } from "react";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { InventoryItemCard } from "./InventoryItemCard";
import type { InventoryItem } from "./posTypes";
import {
  getPosPickerInventory,
  getPosKeyboardHighlightedIndex,
  stepPosKeyboardHighlight,
} from "../utils/posCalculations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface InventoryPickerProps {
  inventory: InventoryItem[];
  selectItem: (item: InventoryItem) => boolean | void;
  onSearchTermChange?: (term: string) => void;
  searchInputRef?: React.Ref<HTMLInputElement>;
  listId?: string;
  itemListRef: React.RefObject<HTMLDivElement | null>;
  highlightedIndex: number;
  setHighlightedIndex: React.Dispatch<React.SetStateAction<number>>;
  syncTerm?: string;
  canSellNegativeStock?: boolean;
  /** The formatted price a new line of this item starts with. */
  priceOf?: (item: InventoryItem) => string;
}

export function InventoryPicker({
  inventory,
  selectItem,
  onSearchTermChange,
  searchInputRef,
  listId,
  itemListRef,
  highlightedIndex,
  setHighlightedIndex,
  syncTerm,
  priceOf,
  canSellNegativeStock = false,
}: InventoryPickerProps) {
  const { t } = useModuleTranslation(posCatalog);

  const [localSearch, setLocalSearch] = useState("");
  const pickerId = useId();
  // A stationary pointer must not steal the highlight when keyboard navigation
  // scrolls an option beneath it (Chrome can re-fire mouse enter on scrolling).
  const lastMousePosition = useRef<{ x: number; y: number } | null>(null);
  const listboxId = listId ?? `${pickerId}-items`;
  // When the sale row supplies a term, use it directly rather than syncing a
  // second state after render. Arrows/Enter must always match the visible list.
  const effectiveSearch = syncTerm !== undefined ? syncTerm : localSearch;
  const changeSearch = (term: string) => {
    if (syncTerm !== undefined) onSearchTermChange?.(term);
    else setLocalSearch(term);
    setHighlightedIndex(0);
  };
  const clearSearch = () => changeSearch("");
  const chooseItem = (item: InventoryItem) => {
    // A zero-stock rejection must not erase the query while the cashier is
    // still choosing from the results.
    if (selectItem(item) !== false) clearSearch();
  };

  // Use the exact same filtered/sorted list as keyboard navigation. The
  // highlighted index must point to one canonical item regardless of whether
  // the cashier clicks it or confirms it with Enter/Tab.
  const filteredInventory = getPosPickerInventory(inventory, effectiveSearch);
  const selectedIndex = getPosKeyboardHighlightedIndex(filteredInventory, highlightedIndex, canSellNegativeStock);

  // Scroll only the inventory list, before the browser paints the new
  // highlighted option. This also handles arrows from the sale-row Item input.
  // The min-h-0 list can shrink inside the flex card and owns its scrollTop.
  useLayoutEffect(() => {
    const list = itemListRef.current;
    if (!list || selectedIndex < 0) return;
    const option = list.children.item(selectedIndex) as HTMLElement | null;
    if (!option) return;
    const listRect = list.getBoundingClientRect();
    const optionRect = option.getBoundingClientRect();
    if (optionRect.top < listRect.top) list.scrollTop -= listRect.top - optionRect.top;
    else if (optionRect.bottom > listRect.bottom) {
      list.scrollTop += optionRect.bottom - listRect.bottom;
    }
  }, [selectedIndex, effectiveSearch, inventory, itemListRef, filteredInventory.length]);

  const selectHighlighted = () => {
    // An all-out-of-stock search still opens the existing stock warning.
    const item = filteredInventory[selectedIndex] ?? (selectedIndex === -1 ? filteredInventory[0] : undefined);
    if (!item) return;
    chooseItem(item);
  };

  return (
    <Card data-pos-inventory-picker="true" className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 border-b p-4">
        <div
          data-pos-product-search="true"
          className="flex h-10 items-center gap-2 rounded-md border bg-background px-3 transition-all focus-within:ring-2 focus-within:ring-primary/40"
        >
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={searchInputRef}
            className="flex-1 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
            placeholder={t("pos.inventoryPicker.scanBarcodeOrSearch")}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={filteredInventory.length > 0}
            aria-controls={listboxId}
            aria-activedescendant={selectedIndex >= 0 ? `${listboxId}-item-${selectedIndex}` : undefined}
            autoComplete="off"
            value={effectiveSearch}
            onChange={(e) => changeSearch(e.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && filteredInventory.length > 0) {
                event.preventDefault();
                setHighlightedIndex((index) =>
                  stepPosKeyboardHighlight(filteredInventory, index, 1, canSellNegativeStock)
                );
              } else if (event.key === "ArrowUp" && filteredInventory.length > 0) {
                event.preventDefault();
                setHighlightedIndex((index) =>
                  stepPosKeyboardHighlight(filteredInventory, index, -1, canSellNegativeStock)
                );
              } else if (event.key === "Enter" && filteredInventory.length > 0) {
                event.preventDefault();
                selectHighlighted();
              } else if (event.key === "Escape") {
                clearSearch();
              }
            }}
            data-testid="input-product-search"
          />
          <MobileBarcodeScanner
            onScan={(code) => {
              const match = inventory.find((item) => item.code?.trim().toUpperCase() === code.trim().toUpperCase());
              if (match) chooseItem(match);
              else changeSearch(code);
            }}
          />
          {effectiveSearch && <ClearInventorySearch clearSearch={clearSearch} />}
        </div>
      </div>
      {/* List */}
      <div
        data-pos-product-list="true"
        id={listboxId}
        role="listbox"
        aria-label={t("pos.inventoryPicker.matchingInventoryItems")}
        className="grid max-h-none! min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3 overflow-y-auto overscroll-contain p-4"
        ref={itemListRef as React.RefObject<HTMLDivElement>}
      >
        {filteredInventory.map((item, index) => (
          <InventoryItemCard
            key={item.stockItemId ?? item.code}
            id={`${listboxId}-item-${index}`}
            item={item}
            price={priceOf?.(item) ?? ""}
            selected={index === selectedIndex}
            onPointerMove={(x, y) => {
              const last = lastMousePosition.current;
              if (!last || last.x !== x || last.y !== y) {
                lastMousePosition.current = { x, y };
                setHighlightedIndex(index);
              }
            }}
            onChoose={() => chooseItem(item)}
          />
        ))}
      </div>
    </Card>
  );
}

function ClearInventorySearch({ clearSearch }: { clearSearch: () => void }) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <button
      type="button"
      className="text-muted-foreground"
      onClick={clearSearch}
      aria-label={t("pos.inventoryPicker.clearSearch")}
    >
      ×
    </button>
  );
}
