// Extracted from ./PurchaseOrderEdit.tsx
import { CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { EmptyState } from "@/components/ui/page-state";

export function OrderItemSearchResults({
  filteredStockItems,
  highlightedIndex,
  handleSelectItem,
}: Pick<ReturnType<typeof usePurchaseOrderEditState>, "filteredStockItems" | "highlightedIndex" | "handleSelectItem">) {
  return (
    <CardContent className="p-0">
      <ScrollArea className="h-[400px]">
        <div className="p-2 space-y-1">
          {filteredStockItems.length === 0 ? (
            <EmptyState title="No items found" className="py-8" />
          ) : (
            filteredStockItems.map((item, itemIndex) => {
              const isHighlighted = itemIndex === highlightedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`w-full text-start px-3 py-2 rounded-md hover-elevate active-elevate-2 ${isHighlighted ? "bg-accent" : ""}`}
                  data-testid={`button-suggest-item-${item.id}`}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    handleSelectItem(item);
                  }}
                >
                  <div className="text-sm font-medium">{item.name}</div>
                </button>
              );
            })
          )}
        </div>
      </ScrollArea>
    </CardContent>
  );
}
