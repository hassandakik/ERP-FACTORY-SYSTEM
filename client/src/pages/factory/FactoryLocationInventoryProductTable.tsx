// Extracted from ./FactoryLocationInventoryProductView.tsx
import { Skeleton } from "@/components/ui/skeleton";
import { Layers } from "lucide-react";
import { InventoryTableColumns } from "./factorylocationinventory/components/InventoryTableColumns";
import type { FactoryLocationInventoryModel } from "./FactoryLocationInventoryProductView";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import type { createFactoryLocationProductRenderers } from "./FactoryLocationInventoryProductRenderers";
import type { createFactoryLocationProductMetrics } from "./factorylocationinventory/productMetrics";
import { FactoryLocationInventoryProductTableSection1 } from "./FactoryLocationInventoryProductTableSection1";

export function FactoryLocationInventoryProductTable({
  inventory,
  metrics,
  renderers,
  mhd,
  categorySearch,
  setCategorySearch,
  matchingCategoryNames,
}: {
  inventory: FactoryLocationInventoryModel;
  metrics: ReturnType<typeof createFactoryLocationProductMetrics>;
  renderers: ReturnType<typeof createFactoryLocationProductRenderers>;
  mhd: ReturnType<typeof useFactoryMhdView>;
  categorySearch: string;
  setCategorySearch: (value: string) => void;
  matchingCategoryNames: string[];
}) {
  return (
    <div className="inventory-table-shell rounded-xl border overflow-hidden w-full" ref={inventory.printRef}>
      {/* Toolbar strip */}
      <FactoryLocationInventoryProductTableSection1
        inventory={inventory}
        setCategorySearch={setCategorySearch}
        categorySearch={categorySearch}
        matchingCategoryNames={matchingCategoryNames}
        metrics={metrics}
      />

      {/* Loading skeleton */}
      {(inventory.inventoryLoading || (inventory.proformaMode && inventory.availableLoading)) && (
        <div className="p-4 space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {/* Mobile cards */}
      {!inventory.inventoryLoading && !(inventory.proformaMode && inventory.availableLoading) && (
        <div className="md:hidden p-4 space-y-3">
          {inventory.regularProducts.length === 0 && inventory.specialProducts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground" data-testid="text-no-products">
              No products found
              {inventory.productSearch || inventory.categoryFilter.length > 0
                ? " matching your filters"
                : " at this location"}
            </div>
          ) : (
            <>
              {mhd
                .sortRows(inventory.regularProducts, (prod) => prod.articleCode)
                .map((prod) => renderers.renderMobileCard(prod))}
              {inventory.regularProducts.length > 0 && (
                <div
                  className="inventory-mobile-total rounded-xl border p-3 bg-muted/30"
                  data-testid="text-product-totals"
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-sm">
                    <span>
                      Total ({inventory.regularProducts.length} products, {metrics.totalBales.toLocaleString()} bales)
                    </span>
                    <span className="font-mono">{inventory.fmt(metrics.totalKg)} KG</span>
                  </div>
                  {!inventory.hideSellingPrice && (
                    <div className="flex justify-between text-sm font-mono font-bold">
                      <span>{inventory.formatAmount(metrics.totalSellValue)} sell</span>
                      <span>{inventory.formatAmount(metrics.totalProdValue)} prod</span>
                    </div>
                  )}
                </div>
              )}
              {inventory.specialProducts.length > 0 && (
                <>
                  <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide pt-2">
                    Wipers &amp; Garbage
                  </p>
                  {mhd
                    .sortRows(inventory.specialProducts, (prod) => prod.articleCode)
                    .map((prod) => renderers.renderMobileCard(prod, "-sp"))}
                  <div
                    className="inventory-mobile-total rounded-xl border p-3 bg-muted/30"
                    data-testid="text-special-product-totals"
                  >
                    <div className="flex items-center justify-between gap-2 font-bold text-sm">
                      <span>
                        Total ({inventory.specialProducts.length} products, {metrics.spTotalBales.toLocaleString()}{" "}
                        bales)
                      </span>
                      <span className="font-mono">{inventory.fmt(metrics.spTotalKg)} KG</span>
                    </div>
                    {!inventory.hideSellingPrice && (
                      <div className="text-right text-sm font-mono font-bold">
                        {inventory.formatAmount(metrics.spTotalSellValue)} sell
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Desktop table */}
      {!inventory.inventoryLoading && !(inventory.proformaMode && inventory.availableLoading) && (
        <div className="hidden md:block space-y-0 w-full">
          <div
            data-horizontal-scroll="true"
            className="inventory-table-frame inventory-scroll-frame rounded-md border w-full overflow-auto"
            role="region"
            aria-label="Regular location inventory items"
            tabIndex={0}
            data-testid="location-inventory-regular-scroll"
          >
            <table className="inventory-stock-table table-fixed text-sm" style={{ minWidth: "820px", width: "100%" }}>
              <InventoryTableColumns
                proformaMode={inventory.proformaMode}
                hideSellingPrice={inventory.hideSellingPrice}
                col={metrics.col}
              />
              <tbody>
                {inventory.regularProducts.length === 0 && inventory.specialProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={metrics.colSpan}
                      className="text-center py-8 text-muted-foreground"
                      data-testid="text-no-products-desktop"
                    >
                      No products found
                      {inventory.productSearch || inventory.categoryFilter.length > 0
                        ? " matching your filters"
                        : " at this location"}
                    </td>
                  </tr>
                ) : (
                  <>
                    {mhd
                      .sortRows(inventory.regularProducts, (prod) => prod.articleCode)
                      .map((prod) => renderers.renderProductRow(prod))}
                  </>
                )}
              </tbody>
              <tfoot>
                {inventory.regularProducts.length > 0 && (
                  <tr className="inventory-section-total border-t bg-muted/50 h-12 font-bold">
                    {inventory.proformaMode && <td></td>}
                    <td className="px-3" colSpan={metrics.col("category") ? 2 : 1}>
                      Total ({inventory.regularProducts.length} products)
                    </td>
                    <td className="text-right px-3 font-mono">{metrics.totalBales.toLocaleString()}</td>
                    {inventory.proformaMode && <td></td>}
                    {inventory.proformaMode && <td></td>}
                    {metrics.col("avg_kg") && (
                      <td className="text-right px-3 font-mono">
                        {inventory.proformaMode ? inventory.fmt(metrics.totalKg) : ""}
                      </td>
                    )}
                    {!inventory.hideSellingPrice && metrics.col("sell_price") && <td></td>}
                    {!inventory.hideSellingPrice && metrics.col("sell_value") && (
                      <td className="text-right px-3 font-mono">{inventory.formatAmount(metrics.totalSellValue)}</td>
                    )}
                    {!inventory.hideSellingPrice && metrics.col("cost_price") && <td></td>}
                    {!inventory.hideSellingPrice && metrics.col("cost_value") && (
                      <td className="text-right px-3 font-mono">{inventory.formatAmount(metrics.totalProdValue)}</td>
                    )}
                    {metrics.col("total_kg") && (
                      <td className="text-right px-3 font-mono">{inventory.fmt(metrics.totalKg)}</td>
                    )}
                    {!inventory.proformaMode && metrics.col("actions") && <td></td>}
                  </tr>
                )}
              </tfoot>
            </table>
          </div>

          {inventory.specialProducts.length > 0 && (
            <div className="mt-6">
              <p className="inventory-special-heading text-sm font-semibold text-muted-foreground mb-2 uppercase tracking-wide">
                <Layers className="inventory-special-icon h-4 w-4" /> Wipers &amp; Garbage
              </p>
              <div
                className="inventory-table-frame inventory-scroll-frame rounded-md border w-full overflow-auto"
                role="region"
                aria-label="Wipers and garbage inventory items"
                tabIndex={0}
                data-testid="location-inventory-special-scroll"
              >
                <table
                  className="inventory-stock-table table-fixed text-sm"
                  style={{ minWidth: "820px", width: "100%" }}
                >
                  <InventoryTableColumns
                    proformaMode={inventory.proformaMode}
                    hideSellingPrice={inventory.hideSellingPrice}
                    col={metrics.col}
                  />
                  <tbody>
                    {mhd
                      .sortRows(inventory.specialProducts, (prod) => prod.articleCode)
                      .map((prod) => renderers.renderProductRow(prod, "-sp"))}
                  </tbody>
                  <tfoot>
                    <tr className="inventory-section-total border-t bg-muted/50 h-12 font-bold">
                      {inventory.proformaMode && <td></td>}
                      <td className="px-3" colSpan={metrics.col("category") ? 2 : 1}>
                        Total ({inventory.specialProducts.length} products)
                      </td>
                      <td className="text-right px-3 font-mono">{metrics.spTotalBales.toLocaleString()}</td>
                      {inventory.proformaMode && <td></td>}
                      {inventory.proformaMode && <td></td>}
                      {metrics.col("avg_kg") && (
                        <td className="text-right px-3 font-mono">
                          {inventory.proformaMode ? inventory.fmt(metrics.spTotalKg) : ""}
                        </td>
                      )}
                      {!inventory.hideSellingPrice && metrics.col("sell_price") && <td></td>}
                      {!inventory.hideSellingPrice && metrics.col("sell_value") && (
                        <td className="text-right px-3 font-mono">
                          {inventory.formatAmount(metrics.spTotalSellValue)}
                        </td>
                      )}
                      {!inventory.hideSellingPrice && metrics.col("cost_price") && <td></td>}
                      {!inventory.hideSellingPrice && metrics.col("cost_value") && (
                        <td className="text-right px-3 font-mono">
                          {inventory.formatAmount(metrics.spTotalProdValue)}
                        </td>
                      )}
                      {metrics.col("total_kg") && (
                        <td className="text-right px-3 font-mono">{inventory.fmt(metrics.spTotalKg)}</td>
                      )}
                      {!inventory.proformaMode && metrics.col("actions") && <td></td>}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {!inventory.inventoryLoading && inventory.filteredProducts.length > 0 && (
        <div className="inventory-table-footer px-4 py-3 border-t text-xs text-muted-foreground">
          Showing {inventory.filteredProducts.length} of {inventory.activeInventoryData.length} products
        </div>
      )}
    </div>
  );
}
