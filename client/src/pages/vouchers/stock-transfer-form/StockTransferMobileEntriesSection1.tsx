// Extracted from ./StockTransferMobileEntries.tsx
import { formatNumber } from "@/lib/formatNumber";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { RefObject } from "react";
import type { TransferInventoryItem } from "@/pages/vouchers/stock-transfer-form/useTransferFormDerived";
import type { Location } from "@/pages/vouchers/stocktransferform/types";

export function StockTransferMobileEntriesSection1({
  activeTransferRow,
  index,
  activeFieldType,
  transferSearchTerm,
  entry,
  setTransferSearchTerm,
  setTransferHighlightedIndex,
  stockTransferForm,
  transferFocusIdRef,
  setActiveTransferRow,
  setActiveFieldType,
  setShowItemSidebar,
  setShowSourceSidebar,
  setTransferInventorySource,
  isPOS,
  posSelectedSourceId,
  mobileFilteredItems,
  transferInventorySource,
  locations,
}: {
  activeTransferRow: number | null;
  index: number;
  activeFieldType: "source" | "item" | null;
  transferSearchTerm: string;
  entry: {
    sourceLocationId: number;
    sourceLocationName: string;
    stockItemId: number;
    stockItemCode: string;
    stockItemName: string;
    quantity: string;
    rate: string;
  };
  setTransferSearchTerm: Dispatch<SetStateAction<string>>;
  setTransferHighlightedIndex: Dispatch<SetStateAction<number>>;
  stockTransferForm: { model: StockTransferFormModel }["model"]["stockTransferForm"];
  transferFocusIdRef: RefObject<number>;
  setActiveTransferRow: Dispatch<SetStateAction<number | null>>;
  setActiveFieldType: Dispatch<SetStateAction<"source" | "item" | null>>;
  setShowItemSidebar: Dispatch<SetStateAction<boolean>>;
  setShowSourceSidebar: Dispatch<SetStateAction<boolean>>;
  setTransferInventorySource: Dispatch<SetStateAction<number | null>>;
  isPOS: boolean;
  posSelectedSourceId: number | null;
  mobileFilteredItems: TransferInventoryItem[];
  transferInventorySource: number | null;
  locations: Location[];
}) {
  return (
    <div className="space-y-1">
      <label className="text-xs text-muted-foreground">Item</label>
      <input
        type="text"
        value={
          activeTransferRow === index && activeFieldType === "item" ? transferSearchTerm : entry?.stockItemName || ""
        }
        onChange={(e) => {
          setTransferSearchTerm(e.target.value);
          setTransferHighlightedIndex(0);
          if (!e.target.value) {
            stockTransferForm.setValue(`entries.${index}.stockItemId`, 0);
            stockTransferForm.setValue(`entries.${index}.stockItemCode`, "");
            stockTransferForm.setValue(`entries.${index}.stockItemName`, "");
          }
        }}
        onFocus={() => {
          transferFocusIdRef.current += 1;
          setActiveTransferRow(index);
          setActiveFieldType("item");
          setTransferHighlightedIndex(0);
          setTransferSearchTerm(entry?.stockItemName || "");
          setShowItemSidebar(true);
          setShowSourceSidebar(false);
          if (entry?.sourceLocationId > 0) setTransferInventorySource(entry.sourceLocationId);
          else if (isPOS && posSelectedSourceId) setTransferInventorySource(posSelectedSourceId);
        }}
        onBlur={() => {
          const focusId = transferFocusIdRef.current;
          setTimeout(() => {
            if (transferFocusIdRef.current === focusId) {
              setActiveTransferRow(null);
              setActiveFieldType(null);
              setTransferSearchTerm("");
              setShowItemSidebar(false);
            }
          }, 200);
        }}
        placeholder="Type to search item..."
        data-testid={`input-item-name-mobile-${index}`}
        className="w-full px-3 py-2 text-sm border rounded-md bg-background outline-hidden focus:ring-1 focus:ring-ring"
      />
      {mobileFilteredItems.length > 0 && (
        <div className="border rounded-md bg-popover shadow-md max-h-40 overflow-y-auto z-20 relative">
          {mobileFilteredItems.map((item) => (
            <button
              key={item.stockItemId}
              type="button"
              className="w-full text-left px-3 py-2 text-sm hover-elevate border-b last:border-b-0"
              onMouseDown={(e) => {
                e.preventDefault();
                const sourceId = Number(transferInventorySource);
                if (!(sourceId > 0)) return;
                const sourceLocation = locations.find((l) => l.id === sourceId);
                stockTransferForm.setValue(`entries.${index}.sourceLocationId`, sourceId, {
                  shouldValidate: true,
                });
                stockTransferForm.setValue(`entries.${index}.sourceLocationName`, sourceLocation?.name || "");
                stockTransferForm.setValue(`entries.${index}.stockItemId`, item.stockItemId, {
                  shouldValidate: true,
                });
                stockTransferForm.setValue(`entries.${index}.stockItemCode`, item.stockItemCode || "");
                stockTransferForm.setValue(`entries.${index}.stockItemName`, item.stockItemName);
                stockTransferForm.setValue(`entries.${index}.rate`, item.averageRate || "0");
                setTransferSearchTerm("");
                setShowItemSidebar(false);
              }}
            >
              <div className="font-medium truncate">{item.stockItemName}</div>
              <div className="text-xs text-muted-foreground">
                Qty: {formatNumber(typeof item.quantity === "number" ? item.quantity : undefined, 0)}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
