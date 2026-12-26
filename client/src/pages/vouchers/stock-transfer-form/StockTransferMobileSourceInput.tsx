import { useUnmountSafeTimeout } from "@/hooks/use-unmount-safe-timeout";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

import { type Dispatch, type SetStateAction, type RefObject } from "react";

export function StockTransferMobileSourceInput({
  model,
  entry,
  index,
  mobileFilteredLocs,
}: {
  model: StockTransferFormModel;
  entry: StockTransferFormModel["lines"]["transferEntries"][number];
  index: number;
  mobileFilteredLocs: StockTransferFormModel["locations"];
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { isPOS } = model;
  const { stockTransferForm } = model.lines;
  const {
    activeFieldType,
    activeTransferRow,
    setActiveFieldType,
    setActiveTransferRow,
    setShowItemSidebar,
    setShowSourceSidebar,
    setTransferInventorySource,
    setTransferSourceHighlightedIndex,
    setTransferSourceSearchTerm,
    transferFocusIdRef,
    transferSourceSearchTerm,
  } = model.lookup;

  return (
    !isPOS && (
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">{t("vouchers.source")}</label>
        <SourceLocationInput
          activeTransferRow={activeTransferRow}
          index={index}
          activeFieldType={activeFieldType}
          transferSourceSearchTerm={transferSourceSearchTerm}
          entry={entry}
          setTransferSourceSearchTerm={setTransferSourceSearchTerm}
          setTransferSourceHighlightedIndex={setTransferSourceHighlightedIndex}
          transferFocusIdRef={transferFocusIdRef}
          setActiveTransferRow={setActiveTransferRow}
          setActiveFieldType={setActiveFieldType}
          setShowSourceSidebar={setShowSourceSidebar}
          setShowItemSidebar={setShowItemSidebar}
        />
        {mobileFilteredLocs.length > 0 && (
          <div className="border rounded-md bg-popover shadow-md max-h-36 overflow-y-auto z-20 relative">
            {mobileFilteredLocs.map((loc) => (
              <button
                key={loc.id}
                type="button"
                className="w-full text-start px-3 py-2 text-sm hover-elevate border-b last:border-b-0"
                onMouseDown={(e) => {
                  e.preventDefault();
                  stockTransferForm.setValue(`entries.${index}.sourceLocationId`, loc.id);
                  stockTransferForm.setValue(`entries.${index}.sourceLocationName`, loc.name);
                  setTransferInventorySource(loc.id);
                  setTransferSourceSearchTerm("");
                  setShowSourceSidebar(false);
                }}
              >
                {loc.name}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  );
}

function SourceLocationInput({
  activeTransferRow,
  index,
  activeFieldType,
  transferSourceSearchTerm,
  entry,
  setTransferSourceSearchTerm,
  setTransferSourceHighlightedIndex,
  transferFocusIdRef,
  setActiveTransferRow,
  setActiveFieldType,
  setShowSourceSidebar,
  setShowItemSidebar,
}: {
  activeTransferRow: number | null;
  index: number;
  activeFieldType: string | null;
  transferSourceSearchTerm: string;
  entry: {
    sourceLocationId: number;
    sourceLocationName: string;
    stockItemId: number;
    stockItemCode: string;
    stockItemName: string;
    quantity: string;
    rate: string;
  };
  setTransferSourceSearchTerm: Dispatch<SetStateAction<string>>;
  setTransferSourceHighlightedIndex: Dispatch<SetStateAction<number>>;
  transferFocusIdRef: RefObject<number>;
  setActiveTransferRow: Dispatch<SetStateAction<number | null>>;
  setActiveFieldType: Dispatch<SetStateAction<"source" | "item" | null>>;
  setShowSourceSidebar: Dispatch<SetStateAction<boolean>>;
  setShowItemSidebar: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const later = useUnmountSafeTimeout();
  return (
    <input
      type="text"
      value={
        activeTransferRow === index && activeFieldType === "source"
          ? transferSourceSearchTerm
          : entry?.sourceLocationName || ""
      }
      onChange={(e) => {
        setTransferSourceSearchTerm(e.target.value);
        setTransferSourceHighlightedIndex(0);
      }}
      onFocus={() => {
        transferFocusIdRef.current += 1;
        setActiveTransferRow(index);
        setActiveFieldType("source");
        setTransferSourceSearchTerm(entry?.sourceLocationName || "");
        setTransferSourceHighlightedIndex(0);
        setShowSourceSidebar(true);
        setShowItemSidebar(false);
      }}
      onBlur={() => {
        const focusId = transferFocusIdRef.current;
        later(() => {
          if (transferFocusIdRef.current === focusId) {
            setActiveTransferRow(null);
            setActiveFieldType(null);
            setTransferSourceSearchTerm("");
            setShowSourceSidebar(false);
          }
        }, 250);
      }}
      placeholder={t("vouchers.typeLocation")}
      data-testid={`input-source-mobile-${index}`}
      className="w-full px-3 py-2 text-sm border rounded-md bg-background outline-hidden focus:ring-1 focus:ring-ring"
    />
  );
}
