import { compareRetailSizes, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import { retailText } from "@/i18n/catalog/retail";

export type RetailCatalogState = ReturnType<typeof useRetailInventoryState>;
type State = RetailCatalogState;

export function photoDisabledReason(state: State): string | null {
  if (!state.recordChanges.allowed) return state.recordChanges.reason ?? retailText("retail.editingIsNotPermitted");
  return state.catalogPending ? retailText("retail.inventoryIsUpdating") : null;
}

export function catalogPhotos(product: RetailProduct, variants: RetailVariant[]): string[] {
  // A single visible exact variant uses its own cover; generic product photos
  // remain available in the gallery, as do all matching variant photos.
  const exact = variants.flatMap((variant) => variant.imageUrls);
  return variants.length === 1 ? [...exact, ...product.imageUrls] : [...product.imageUrls, ...exact];
}

export function ProductIdentity({
  product,
  variants,
  onOpen,
}: {
  product: RetailProduct;
  variants: RetailVariant[];
  onOpen: () => void;
}) {
  const colors = [...new Set(variants.map((row) => row.color).filter(Boolean))];
  const sizes = [...new Set(variants.map((row) => row.size).filter(Boolean))].sort(compareRetailSizes);
  return (
    <div className="min-w-0 space-y-1">
      <button
        type="button"
        onClick={onOpen}
        title={product.name}
        className="block w-full break-words text-start font-semibold hover:text-primary"
        data-no-translate
      >
        {product.brand.name}
      </button>
      <div className="flex flex-wrap gap-1 text-xs text-muted-foreground" data-no-translate>
        {product.category && <span className="rounded bg-muted px-2 py-1">{product.category}</span>}
        {colors.slice(0, 3).map((color) => (
          <span key={color} className="rounded bg-muted px-2 py-1">
            {color}
          </span>
        ))}
        {colors.length > 3 && <span className="rounded bg-muted px-2 py-1">+{colors.length - 3} colors</span>}
        {sizes.slice(0, 4).map((size) => (
          <span key={size} className="rounded bg-muted px-2 py-1">
            {size}
          </span>
        ))}
        {sizes.length > 4 && <span className="rounded bg-muted px-2 py-1">+{sizes.length - 4} sizes</span>}
      </div>
    </div>
  );
}
