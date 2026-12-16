// Extracted from ./CustomerLoadingProductToolbar.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { useCustomerLoadingState } from "./useCustomerLoadingState";

export function CustomerLoadingSection({
  allVisibleSelected,
  isColumnVisible,
  setDraftQuantities,
  setSelectedProductIds,
  visibleProducts,
}: Pick<
  ReturnType<typeof useCustomerLoadingState>,
  "allVisibleSelected" | "isColumnVisible" | "setDraftQuantities" | "setSelectedProductIds" | "visibleProducts"
>) {
  return (
    <thead className="sticky top-0 z-30 bg-muted shadow-[0_1px_0_hsl(var(--border))] dark:bg-[hsl(var(--factory-hue)_39%_24%)]">
      <tr className="text-start text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <th className="sticky start-0 z-40 w-12 bg-muted px-3 py-3 dark:bg-[hsl(var(--factory-hue)_39%_24%)]">
          <Checkbox
            checked={allVisibleSelected}
            onCheckedChange={(checked) => {
              setSelectedProductIds((current) => {
                const next = new Set(current);
                for (const p of visibleProducts) checked ? next.add(p.id) : next.delete(p.id);
                return next;
              });
              if (checked)
                setDraftQuantities((current) => {
                  const next = { ...current };
                  visibleProducts.forEach((p) => {
                    if (!next[p.id]) next[p.id] = "1";
                  });
                  return next;
                });
            }}
            aria-label="Select visible products"
          />
        </th>
        <ProductHeadings isColumnVisible={isColumnVisible} />
        {isColumnVisible("weight") && <th className="px-4 py-3 text-end font-medium">Wt/Bale</th>}
        {isColumnVisible("sellPrice") && <th className="px-4 py-3 text-end font-medium">Sell Price</th>}
        {isColumnVisible("availableStock") && <th className="px-4 py-3 text-end font-medium">Available Stock</th>}
        {isColumnVisible("status") && <th className="px-4 py-3 font-medium">Status</th>}
        {isColumnVisible("totalLoaded") && <th className="px-4 py-3 text-end font-medium">Total Loaded</th>}
        {isColumnVisible("totalKg") && <th className="px-4 py-3 text-end font-medium">Total KG</th>}
        {isColumnVisible("lastLoaded") && <th className="px-4 py-3 font-medium">Last Loaded</th>}
        {isColumnVisible("qty") && <th className="px-4 py-3 text-end font-medium">Qty</th>}
      </tr>
    </thead>
  );
}

function ProductHeadings({ isColumnVisible }: Pick<ReturnType<typeof useCustomerLoadingState>, "isColumnVisible">) {
  return (
    <>
      {isColumnVisible("articleCode") && <th className="min-w-[130px] px-4 py-3 font-medium">Article Code</th>}
      {isColumnVisible("product") && <th className="min-w-[220px] px-4 py-3 font-medium">Product</th>}
      {isColumnVisible("arabicName") && <th className="min-w-[180px] px-4 py-3 font-medium">Arabic Name</th>}
      {isColumnVisible("category") && <th className="px-4 py-3 font-medium">Category</th>}
    </>
  );
}
