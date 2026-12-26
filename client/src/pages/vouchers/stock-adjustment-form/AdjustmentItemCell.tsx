import type { StockAdjustmentFormModel } from "./useStockAdjustmentFormModel";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { useUnmountSafeTimeout } from "@/hooks/use-unmount-safe-timeout";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function AdjustmentItemCell({
  activeAdjustmentRow,
  index,
  adjustmentSearchTerm,
  currentEntry,
  setAdjustmentSearchTerm,
  setAdjustmentHighlightedIndex,
  stockAdjustmentForm,
  adjustmentFocusIdRef,
  setActiveAdjustmentRow,
  setShowAdjustmentSidebar,
  showAdjustmentSidebar,
  filteredAdjustmentItems,
  adjustmentHighlightedIndex,
  adjustmentFields,
}: {
  activeAdjustmentRow: number | null;
  index: number;
  adjustmentSearchTerm: string;
  currentEntry: {
    type: "CONSUME" | "PRODUCE";
    stockItemId: number;
    stockItemCode: string;
    stockItemName: string;
    quantity: string;
    rate: string;
  };
  setAdjustmentSearchTerm: Dispatch<SetStateAction<string>>;
  setAdjustmentHighlightedIndex: Dispatch<SetStateAction<number>>;
  stockAdjustmentForm: { model: StockAdjustmentFormModel }["model"]["stockAdjustmentForm"];
  adjustmentFocusIdRef: RefObject<number>;
  setActiveAdjustmentRow: Dispatch<SetStateAction<number | null>>;
  setShowAdjustmentSidebar: Dispatch<SetStateAction<boolean>>;
  showAdjustmentSidebar: boolean;
  filteredAdjustmentItems: {
    stockItemId: number;
    stockItemCode: string;
    stockItemName: string;
    quantity: string;
    averageRate: string;
  }[];
  adjustmentHighlightedIndex: number;
  adjustmentFields: { model: StockAdjustmentFormModel }["model"]["adjustmentFields"];
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const later = useUnmountSafeTimeout(); // blur/Enter focus work is dropped if the row unmounts first
  function selectHighlightedItem() {
    if (showAdjustmentSidebar && filteredAdjustmentItems.length > 0) {
      const item = filteredAdjustmentItems[adjustmentHighlightedIndex];
      if (!item) return;
      stockAdjustmentForm.setValue(`entries.${index}.stockItemId`, item.stockItemId);
      stockAdjustmentForm.setValue(`entries.${index}.stockItemCode`, item.stockItemCode || "");
      stockAdjustmentForm.setValue(`entries.${index}.stockItemName`, item.stockItemName);
      stockAdjustmentForm.setValue(`entries.${index}.rate`, item.averageRate || "0");
      setAdjustmentSearchTerm("");
      setShowAdjustmentSidebar(false);
      later(() => {
        const qty = document.querySelector<HTMLInputElement>(`[data-testid="input-adjustment-qty-${index}"]`);
        qty?.focus();
        qty?.select();
      }, 50);
    }
  }
  return (
    <div className="flex-1 min-w-[120px] border-e h-9 sm:h-10">
      <input
        type="text"
        value={activeAdjustmentRow === index ? adjustmentSearchTerm : currentEntry?.stockItemName || ""}
        onChange={(e) => {
          setAdjustmentSearchTerm(e.target.value);
          setAdjustmentHighlightedIndex(0);
          if (!e.target.value) {
            stockAdjustmentForm.setValue(`entries.${index}.stockItemId`, 0);
            stockAdjustmentForm.setValue(`entries.${index}.stockItemCode`, "");
            stockAdjustmentForm.setValue(`entries.${index}.stockItemName`, "");
          }
        }}
        onFocus={() => {
          adjustmentFocusIdRef.current += 1;
          setActiveAdjustmentRow(index);
          setAdjustmentSearchTerm(currentEntry?.stockItemName || "");
          setAdjustmentHighlightedIndex(0);
          setShowAdjustmentSidebar(true);
        }}
        onBlur={() => {
          const focusIdAtBlur = adjustmentFocusIdRef.current;
          later(() => {
            if (adjustmentFocusIdRef.current === focusIdAtBlur) {
              setActiveAdjustmentRow(null);
              setAdjustmentSearchTerm("");
              setShowAdjustmentSidebar(false);
            }
          }, 200);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" && !e.shiftKey) {
            e.preventDefault();
            applySidebarAdjustment(
              showAdjustmentSidebar,
              filteredAdjustmentItems,
              setAdjustmentHighlightedIndex,
              adjustmentHighlightedIndex,
              index
            );
          } else if (e.key === "ArrowDown" && !e.shiftKey) {
            e.preventDefault();
            moveAdjustmentDown(setAdjustmentHighlightedIndex, {
              sidebarOpen: showAdjustmentSidebar,
              itemCount: filteredAdjustmentItems.length,
              highlighted: adjustmentHighlightedIndex,
              index,
              rowCount: adjustmentFields.length,
            });
            return;
          }
          if (e.key === "Enter") {
            e.preventDefault();
            selectHighlightedItem();
          } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            setShowAdjustmentSidebar(false);
            const qty = document.querySelector(`[data-testid="input-adjustment-qty-${index}"]`) as HTMLInputElement;
            qty?.focus();
            qty?.select();
          }
        }}
        placeholder={t("vouchers.typeToSearch")}
        className="w-full h-full px-3 bg-transparent outline-hidden focus:bg-accent/20"
        data-testid={`input-adjustment-item-${index}`}
      />
    </div>
  );
}

function applySidebarAdjustment(
  showAdjustmentSidebar: boolean,
  filteredAdjustmentItems: {
    stockItemId: number;
    stockItemCode: string;
    stockItemName: string;
    quantity: string;
    averageRate: string;
  }[],
  setAdjustmentHighlightedIndex: Dispatch<SetStateAction<number>>,
  adjustmentHighlightedIndex: number,
  index: number
) {
  if (showAdjustmentSidebar && filteredAdjustmentItems.length > 0)
    setAdjustmentHighlightedIndex(Math.max(0, adjustmentHighlightedIndex - 1));
  else if (index > 0) {
    const prev = document.querySelector(`[data-testid="input-adjustment-item-${index - 1}"]`) as HTMLInputElement;
    if (prev) prev.focus();
  }
}

function moveAdjustmentDown(
  setHighlighted: Dispatch<SetStateAction<number>>,
  at: { sidebarOpen: boolean; itemCount: number; highlighted: number; index: number; rowCount: number }
) {
  const { sidebarOpen, itemCount, highlighted, index, rowCount } = at;
  if (sidebarOpen && itemCount > 0) setHighlighted(Math.min(itemCount - 1, highlighted + 1));
  else if (index < rowCount - 1) {
    const next = document.querySelector(`[data-testid="input-adjustment-item-${index + 1}"]`) as HTMLInputElement;
    next?.focus();
  }
}
