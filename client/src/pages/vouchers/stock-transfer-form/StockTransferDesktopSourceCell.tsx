import { searchAny } from "@shared/searchNormalization";
import { focusScopedTestId } from "@/lib/scopedFocus";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { useCloseLookupOnBlur } from "./useCloseLookupOnBlur";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

function focusAndSelect(testId: string, anchor?: Element | null) {
  focusScopedTestId(testId, { select: true, delay: 50, anchor });
}

export function StockTransferDesktopSourceCell({ model, index }: { model: StockTransferFormModel; index: number }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { locations } = model;
  const { transferEntries, stockTransferForm, transferFields } = model.lines;
  const {
    activeTransferRow,
    activeFieldType,
    transferSourceSearchTerm,
    setTransferSourceSearchTerm,
    setTransferSourceHighlightedIndex,
    transferFocusIdRef,
    setActiveTransferRow,
    setActiveFieldType,
    setShowSourceSidebar,
    setShowItemSidebar,
    showSourceSidebar,
    transferSourceHighlightedIndex,
    setTransferInventorySource,
  } = model.lookup;
  const closeOnBlur = useCloseLookupOnBlur(model.lookup, 250, () => {
    setActiveTransferRow(null);
    setActiveFieldType(null);
    setTransferSourceSearchTerm("");
    setShowSourceSidebar(false);
  });

  return (
    <div className="w-28 sm:w-40 border-e h-9 sm:h-10">
      <input
        type="text"
        value={
          activeTransferRow === index && activeFieldType === "source"
            ? transferSourceSearchTerm
            : transferEntries[index]?.sourceLocationName || ""
        }
        onChange={(event) => {
          setTransferSourceSearchTerm(event.target.value);
          setTransferSourceHighlightedIndex(0);
        }}
        onFocus={() => {
          transferFocusIdRef.current += 1;
          setActiveTransferRow(index);
          setActiveFieldType("source");
          setTransferSourceSearchTerm(transferEntries[index]?.sourceLocationName || "");
          setTransferSourceHighlightedIndex(0);
          setShowSourceSidebar(true);
          setShowItemSidebar(false);
        }}
        onBlur={closeOnBlur}
        onKeyDown={(event) => {
          const filteredLocations = locations
            .filter((location) => {
              if (!transferSourceSearchTerm.trim()) return true;
              return searchAny(transferSourceSearchTerm, location.name, location.code);
            })
            .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

          if (event.key === "Enter" && filteredLocations.length > 0) {
            event.preventDefault();
            const location = filteredLocations[transferSourceHighlightedIndex] || filteredLocations[0];
            stockTransferForm.setValue(`entries.${index}.sourceLocationId`, location.id);
            stockTransferForm.setValue(`entries.${index}.sourceLocationName`, location.name);
            setTransferInventorySource(location.id);
            setTransferSourceSearchTerm("");
            setShowSourceSidebar(false);
            focusAndSelect(`input-item-name-${index}`, event.currentTarget);
            return;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();

            moveSourceHighlight();

            function moveSourceHighlight() {
              if (showSourceSidebar && filteredLocations.length > 0) {
                setTransferSourceHighlightedIndex(Math.max(0, transferSourceHighlightedIndex - 1));
              } else if (index > 0) {
                focusAndSelect(`input-source-${index - 1}`, event.currentTarget);
              }
            }
          } else if (event.key === "ArrowDown") {
            event.preventDefault();

            selectSourceLocation();

            function selectSourceLocation() {
              if (showSourceSidebar && filteredLocations.length > 0) {
                setTransferSourceHighlightedIndex(
                  Math.min(filteredLocations.length - 1, transferSourceHighlightedIndex + 1)
                );
              } else if (index < transferFields.length - 1) {
                focusAndSelect(`input-source-${index + 1}`, event.currentTarget);
              }
            }
          } else if (event.key === "ArrowRight" || (event.key === "Tab" && !event.shiftKey)) {
            event.preventDefault();
            focusAndSelect(`input-item-name-${index}`, event.currentTarget);
          }
        }}
        placeholder={t("vouchers.typeLocation")}
        className="w-full h-full px-3 text-sm bg-transparent outline-hidden focus:bg-accent/20 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        data-testid={`input-source-${index}`}
      />
    </div>
  );
}
