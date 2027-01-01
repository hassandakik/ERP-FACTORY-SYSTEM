import type { KeyboardEvent } from "react";
import { focusScopedTestId } from "@/lib/scopedFocus";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { useCloseLookupOnBlur } from "./useCloseLookupOnBlur";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

/** Arrow keys move one item up or down. */
const ITEM_STEPS: Record<string, 1 | -1 | undefined> = { ArrowUp: -1, ArrowDown: 1 };

const focusInput = (id: string, anchor?: Element | null) => focusScopedTestId(id, { select: true, delay: 50, anchor });

export function StockTransferDesktopItemCell({ model, index }: { model: StockTransferFormModel; index: number }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const m = model;
  const closeOnBlur = useCloseLookupOnBlur(m.lookup, 200, () => {
    m.lookup.setActiveTransferRow(null);
    m.lookup.setActiveFieldType(null);
    m.lookup.setTransferSearchTerm("");
    m.lookup.setShowItemSidebar(false);
  });
  const entry = m.lines.transferEntries[index];

  const chooseHighlightedItem = () => {
    const items = m.lookup.filteredTransferInventory;
    if (items.length === 0) return;
    const item = items[m.lookup.transferHighlightedIndex] || items[0];
    const stockItem = m.stockItems.find((candidate) => candidate.id === item.stockItemId);
    if (!stockItem) return;
    const sourceId = Number(m.lookup.transferInventorySource);
    if (!(sourceId > 0)) {
      m.toast({
        title: t("vouchers.selectASourceLocation2"),
        description: t("vouchers.pleaseSelectASource"),
        variant: "destructive",
      });
      return;
    }
    const location = m.locations.find((candidate) => candidate.id === sourceId);
    m.lines.stockTransferForm.setValue(`entries.${index}.sourceLocationId`, sourceId, {
      shouldValidate: true,
      shouldDirty: true,
      shouldTouch: true,
    });
    m.lines.stockTransferForm.setValue(`entries.${index}.sourceLocationName`, location?.name || "");
    m.lines.stockTransferForm.setValue(`entries.${index}.stockItemId`, item.stockItemId, {
      shouldValidate: true,
      shouldDirty: true,
      shouldTouch: true,
    });
    m.lines.stockTransferForm.setValue(`entries.${index}.stockItemCode`, stockItem.code || "");
    m.lines.stockTransferForm.setValue(`entries.${index}.stockItemName`, stockItem.name);
    m.lines.stockTransferForm.setValue(`entries.${index}.rate`, item.averageRate || "0");
    m.lookup.setTransferSearchTerm("");
    focusInput(`input-transfer-quantity-${index}`);
  };

  const moveBetweenItems = (event: KeyboardEvent<HTMLInputElement>, step: 1 | -1) => {
    event.preventDefault();
    const lastItem = m.lookup.filteredTransferInventory.length - 1;
    const row = index + step;
    if (m.lookup.showItemSidebar && lastItem >= 0) {
      m.lookup.setTransferHighlightedIndex(Math.min(lastItem, Math.max(0, m.lookup.transferHighlightedIndex + step)));
    } else if (row >= 0 && row < m.lines.transferFields.length) {
      focusInput(`input-item-name-${row}`, event.currentTarget);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = event.shiftKey ? undefined : ITEM_STEPS[event.key];
    if (step) {
      moveBetweenItems(event, step);
    } else if (event.key === "ArrowLeft" && !m.isPOS) {
      event.preventDefault();
      m.lookup.setShowItemSidebar(false);
      m.lookup.setTransferSearchTerm("");
      focusInput(`input-source-${index}`, event.currentTarget);
    } else if (event.key === "ArrowRight" || (event.key === "Tab" && !event.shiftKey)) {
      event.preventDefault();
      focusInput(`input-transfer-quantity-${index}`, event.currentTarget);
    } else if (event.key === "Enter") {
      event.preventDefault();
      chooseHighlightedItem();
    }
  };

  return (
    <div className="flex-1 min-w-[120px] border-e h-9 sm:h-10">
      <input
        type="text"
        value={
          m.lookup.activeTransferRow === index && m.lookup.activeFieldType === "item"
            ? m.lookup.transferSearchTerm
            : entry?.stockItemName || ""
        }
        onChange={(event) => {
          m.lookup.setTransferSearchTerm(event.target.value);
          m.lookup.setTransferHighlightedIndex(0);
          if (!event.target.value) {
            m.lines.stockTransferForm.setValue(`entries.${index}.stockItemId`, 0);
            m.lines.stockTransferForm.setValue(`entries.${index}.stockItemCode`, "");
            m.lines.stockTransferForm.setValue(`entries.${index}.stockItemName`, "");
          }
        }}
        onFocus={() => {
          m.lookup.transferFocusIdRef.current += 1;
          m.lookup.setActiveTransferRow(index);
          m.lookup.setActiveFieldType("item");
          m.lookup.setTransferHighlightedIndex(0);
          m.lookup.setTransferSearchTerm(entry?.stockItemName || "");
          m.lookup.setShowItemSidebar(true);
          m.lookup.setShowSourceSidebar(false);
          if (entry?.sourceLocationId > 0) m.lookup.setTransferInventorySource(entry.sourceLocationId);
          else if (m.isPOS && m.lines.posSelectedSourceId)
            m.lookup.setTransferInventorySource(m.lines.posSelectedSourceId);
          else m.lookup.setTransferInventorySource(0);
        }}
        onBlur={closeOnBlur}
        onKeyDown={handleKeyDown}
        placeholder={t("vouchers.typeToSearch")}
        className="w-full h-full px-3 text-sm bg-transparent outline-hidden focus:bg-accent/20 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        data-testid={`input-item-name-${index}`}
      />
    </div>
  );
}
