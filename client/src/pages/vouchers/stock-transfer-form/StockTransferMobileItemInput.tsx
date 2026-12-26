// Extracted from ./StockTransferMobileEntries.tsx
import { useUnmountSafeTimeout } from "@/hooks/use-unmount-safe-timeout";
import { formatNumber } from "@/lib/formatNumber";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import type { Dispatch, SetStateAction, RefObject } from "react";
import type { TransferInventoryItem } from "@/pages/vouchers/stock-transfer-form/useTransferFormDerived";
import type { Location } from "@/pages/vouchers/stocktransferform/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function StockTransferMobileItemInput({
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
  stockTransferForm: { model: StockTransferFormModel }["model"]["lines"]["stockTransferForm"];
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
  const { t } = useModuleTranslation(vouchersCatalog);
  const later = useUnmountSafeTimeout();
  return (
    <div className="space-y-1">
      <label className="text-xs text-muted-foreground">{t("vouchers.item")}</label>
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
          later(() => {
            if (transferFocusIdRef.current === focusId) {
              setActiveTransferRow(null);
              setActiveFieldType(null);
              setTransferSearchTerm("");
              setShowItemSidebar(false);
            }
          }, 200);
        }}
        placeholder={t("vouchers.typeToSearchItem")}
        data-testid={`input-item-name-mobile-${index}`}
        className="w-full px-3 py-2 text-sm border rounded-md bg-background outline-hidden focus:ring-1 focus:ring-ring"
      />
      {mobileFilteredItems.length > 0 && (
        <div className="border rounded-md bg-popover shadow-md max-h-40 overflow-y-auto z-20 relative">
          {mobileFilteredItems.map((item) => (
            <MobileItemOption
              key={item.stockItemId}
              index={index}
              item={item}
              locations={locations}
              setShowItemSidebar={setShowItemSidebar}
              setTransferSearchTerm={setTransferSearchTerm}
              stockTransferForm={stockTransferForm}
              transferInventorySource={transferInventorySource}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function MobileItemOption({
  index,
  item,
  locations,
  setShowItemSidebar,
  setTransferSearchTerm,
  stockTransferForm,
  transferInventorySource,
}: {
  index: number;
  item: TransferInventoryItem;
  locations: Location[];
  setShowItemSidebar: Dispatch<SetStateAction<boolean>>;
  setTransferSearchTerm: Dispatch<SetStateAction<string>>;
  stockTransferForm: { model: StockTransferFormModel }["model"]["lines"]["stockTransferForm"];
  transferInventorySource: number | null;
}) {
  const { tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <button
      type="button"
      className="w-full text-start px-3 py-2 text-sm hover-elevate border-b last:border-b-0"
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
        {tNode("vouchers.qty3", { quantity: formatNumber(parseFloat(item.quantity || "0"), 0) })}
      </div>
    </button>
  );
}
