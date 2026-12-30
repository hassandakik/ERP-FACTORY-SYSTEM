import type { LineItem, StockItem } from "../types";
import { focusScopedTestId } from "@/lib/scopedFocus";
import type { usePurchaseOrderEditState } from "../usePurchaseOrderEditState";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

type ItemSearchModel = Pick<
  ReturnType<typeof usePurchaseOrderEditState>,
  | "activeRow"
  | "containerRef"
  | "filteredStockItems"
  | "itemDisplayName"
  | "focusIdRef"
  | "handleSelectItem"
  | "highlightedIndex"
  | "items"
  | "searchTerm"
  | "setActiveRow"
  | "setHighlightedIndex"
  | "setSearchTerm"
  | "setShowItemSidebar"
  | "setSidebarTop"
  | "showItemSidebar"
>;

export function OrderItemInput({
  model,
  index,
  item,
  disabled,
}: {
  model: ItemSearchModel;
  index: number;
  item: LineItem;
  disabled: boolean;
}) {
  const {
    activeRow,
    itemDisplayName,
    searchTerm,
    setSearchTerm,
    setHighlightedIndex,
    focusIdRef,
    setActiveRow,
    setShowItemSidebar,
  } = model;
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <input
      type="text"
      disabled={disabled}
      value={activeRow === index ? searchTerm : itemDisplayName(item)}
      onChange={(event) => {
        setSearchTerm(event.target.value);
        setHighlightedIndex(0);
      }}
      onFocus={(event) => beginItemSearch(model, item, index, event.currentTarget)}
      onBlur={() => {
        const focusIdAtBlur = focusIdRef.current;
        setTimeout(() => {
          if (focusIdRef.current === focusIdAtBlur) {
            setActiveRow(null);
            setSearchTerm("");
            setShowItemSidebar(false);
          }
        }, 200);
      }}
      onKeyDown={(event) => handleItemKey(model, index, event)}
      placeholder={t("purchaseorderedit.typeToSearch")}
      aria-label={t("purchaseorderedit.item")}
      className="w-full h-8 px-2 rounded-md border border-transparent bg-transparent hover:border-input focus:bg-background outline-hidden focus:ring-2 focus:ring-ring"
      data-testid={`input-item-name-${index}`}
    />
  );
}

function moveItemHighlight(
  setHighlightedIndex: React.Dispatch<React.SetStateAction<number>>,
  event: React.KeyboardEvent<HTMLInputElement>,
  filteredStockItems: StockItem[],
  highlightedIndex: number
) {
  setHighlightedIndex(
    event.key === "ArrowDown"
      ? Math.min(filteredStockItems.length - 1, highlightedIndex + 1)
      : Math.max(0, highlightedIndex - 1)
  );
}

function navigatePurchaseItems({
  index,
  items,
  event,
  setShowItemSidebar,
  setSearchTerm,
}: {
  index: number;
  items: LineItem[];
  event: React.KeyboardEvent<HTMLInputElement>;
  setShowItemSidebar: React.Dispatch<React.SetStateAction<boolean>>;
  setSearchTerm: React.Dispatch<React.SetStateAction<string>>;
}) {
  const nextRow = items.findIndex(
    (_, rowIndex) =>
      rowIndex > index &&
      !!event.currentTarget.closest("table")?.querySelector(`[data-testid="input-item-name-${rowIndex}"]`)
  );
  if (nextRow >= 0) {
    event.preventDefault();
    focusScopedTestId(`input-item-name-${nextRow}`, {
      anchor: event.currentTarget,
    });
  } else {
    setShowItemSidebar(false);
    setSearchTerm("");
  }
}

function beginItemSearch(model: ItemSearchModel, item: LineItem, index: number, input: HTMLInputElement) {
  const {
    focusIdRef,
    setActiveRow,
    setSearchTerm,
    itemDisplayName,
    setHighlightedIndex,
    setShowItemSidebar,
    containerRef,
    setSidebarTop,
  } = model;

  focusIdRef.current += 1;
  setActiveRow(index);
  setSearchTerm(itemDisplayName(item));
  setHighlightedIndex(0);
  setShowItemSidebar(true);
  const row = input.closest("tr");
  const container = containerRef.current;
  if (row && container) {
    const rowRect = row.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    setSidebarTop(rowRect.top - containerRect.top);
  }
}
function handleItemKey(model: ItemSearchModel, index: number, event: React.KeyboardEvent<HTMLInputElement>) {
  const {
    showItemSidebar,
    filteredStockItems,
    setHighlightedIndex,
    highlightedIndex,
    handleSelectItem,
    items,
    setShowItemSidebar,
    setSearchTerm,
  } = model;

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (!showItemSidebar || !filteredStockItems.length) return;
    event.preventDefault();

    moveItemHighlight(setHighlightedIndex, event, filteredStockItems, highlightedIndex);
  } else if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    if (showItemSidebar && filteredStockItems.length > 0) {
      handleSelectItem(filteredStockItems[highlightedIndex]);
    }
  } else if (event.key === "Tab" && !event.shiftKey) {
    navigatePurchaseItems({ index, items, event, setShowItemSidebar, setSearchTerm });
  }
}
