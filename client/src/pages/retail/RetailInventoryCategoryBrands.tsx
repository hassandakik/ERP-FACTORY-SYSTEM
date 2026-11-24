// Extracted from ./RetailInventory.tsx
import { ChevronDown, ChevronRight } from "lucide-react";
import { RetailInventorySection } from "./RetailInventorySection";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { RetailCatalogFilters } from "@/pages/retail/RetailCatalogList";
import type { RetailCatalogPage } from "@/pages/retail/retailInventoryTypes";
import type { RetailVariantAction } from "@/pages/retail/RetailCatalogList";
import type { RetailProduct } from "@/pages/retail/retailInventoryTypes";
import type { RetailVariant } from "@/pages/retail/retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

export function RetailInventoryCategoryBrands({
  selectedCategory,
  categoryKey,
  expandedBrandKey,
  setExpandedBrandKey,
  setPage,
  setSelected,
  catalogFailed,
  catalogFilters,
  catalogPage,
  handleVariantAction,
  isLoading,
  navigate,
  openEditor,
  page,
  products,
  recordChanges,
  selected,
  setProductActive,
  toggleVariant,
  toggleVariants,
}: {
  selectedCategory:
    | {
        key: string;
        name: string;
        productCount: number;
        brands: Array<{ key: string; id: number | null; name: string; productCount: number }>;
      }
    | undefined;
  categoryKey: string;
  expandedBrandKey: string | null;
  setExpandedBrandKey: Dispatch<SetStateAction<string | null>>;
  setPage: Dispatch<SetStateAction<number>>;
  setSelected: Dispatch<SetStateAction<Set<number>>>;
  catalogFailed: boolean;
  catalogFilters: RetailCatalogFilters;
  catalogPage: RetailCatalogPage | undefined;
  handleVariantAction: (action: RetailVariantAction, product: RetailProduct, variant: RetailVariant) => Promise<void>;
  isLoading: boolean;
  navigate: ReturnType<typeof useRetailInventoryState>["navigate"];
  openEditor: (product: RetailProduct) => void;
  page: number;
  products: RetailProduct[];
  recordChanges: ExistingRecordChangeAccess;
  selected: Set<number>;
  setProductActive: (product: RetailProduct, active: boolean) => Promise<void>;
  toggleVariant: (variantId: number) => void;
  toggleVariants: (variantIds: number[], select: boolean) => void;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold tracking-tight" data-no-translate>
        Brands in {selectedCategory?.name ?? (categoryKey === "__uncategorized__" ? "Uncategorized" : categoryKey)}
      </h2>
      {!selectedCategory || selectedCategory.brands.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          No brands match this category and the current filters.
        </p>
      ) : (
        <div className="space-y-3">
          {selectedCategory.brands.map((brand) => (
            <div key={brand.key} className="overflow-hidden rounded-2xl border border-border/70 bg-card/70 shadow-sm">
              <button
                type="button"
                className="flex w-full items-center gap-4 bg-gradient-to-r from-primary/10 via-card to-card p-4 text-left transition-colors hover:from-primary/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring sm:p-5"
                aria-expanded={expandedBrandKey === brand.key}
                onClick={() => {
                  setExpandedBrandKey((current) => (current === brand.key ? null : brand.key));
                  setPage(1);
                  setSelected(new Set());
                }}
              >
                {expandedBrandKey === brand.key ? (
                  <ChevronDown className="h-5 w-5 text-primary" />
                ) : (
                  <ChevronRight className="h-5 w-5 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight" data-no-translate>
                  {brand.name}
                </span>
                <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
                  {brand.productCount} products
                </span>
              </button>
              {expandedBrandKey === brand.key && (
                <RetailInventorySection
                  catalogFailed={catalogFailed}
                  catalogFilters={catalogFilters}
                  catalogPage={catalogPage}
                  handleVariantAction={handleVariantAction}
                  isLoading={isLoading}
                  navigate={navigate}
                  openEditor={openEditor}
                  page={page}
                  products={products}
                  recordChanges={recordChanges}
                  selected={selected}
                  setPage={setPage}
                  setProductActive={setProductActive}
                  toggleVariant={toggleVariant}
                  toggleVariants={toggleVariants}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
