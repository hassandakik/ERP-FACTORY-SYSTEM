// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import type { useToast } from "@/hooks/use-toast";
import { visibleVariants, variantQuantity, type RetailCatalogFilters } from "./RetailCatalogList";
import type { RetailLabelRequestItem } from "./retailLabels";
import type { RetailProduct, RetailVariant } from "./retailInventoryTypes";
import { selectAllMatchingLabels } from "./retailInventoryBulkLabelSelection";
import type { RetailInventoryViewState } from "./useRetailInventoryViewState";
import { retailText } from "@/i18n/catalog/retail";

export type RetailInventoryToast = ReturnType<typeof useToast>["toast"];

export interface RetailLabelSelectionContext {
  products: RetailProduct[];
  detailProduct: RetailProduct | undefined;
  detailMatch: boolean;
  locationId: string;
  catalogFilters: RetailCatalogFilters;
  catalogPending: boolean;
  catalogParams: string;
  state: Pick<
    RetailInventoryViewState,
    | "selected"
    | "setSelected"
    | "setLabelItems"
    | "setLabelOpen"
    | "setBulkSelecting"
    | "selectionCache"
    | "selectionLoad"
  >;
  toast: RetailInventoryToast;
}

function indexKnownVariants(products: RetailProduct[], detailProduct: RetailProduct | undefined) {
  const knownVariants = new Map<number, { product: RetailProduct; variant: RetailVariant }>();
  for (const product of [...products, ...(detailProduct ? [detailProduct] : [])]) {
    for (const variant of product.variants) knownVariants.set(variant.id, { product, variant });
  }
  return knownVariants;
}

function createLabelItemFor(stockLocationId: string) {
  return (product: RetailProduct, variant: RetailVariant): RetailLabelRequestItem => ({
    variantId: variant.id,
    title: [product.brand.name, product.category, variant.color, variant.size].filter(Boolean).join(" · "),
    barcode: variant.barcode,
    stockQuantity: variantQuantity(variant, stockLocationId),
  });
}

/** Barcode label selection and printing handlers for the retail inventory workspace. */
export function createRetailLabelSelection(ctx: RetailLabelSelectionContext) {
  const { products, detailProduct, detailMatch, locationId, catalogFilters, catalogPending } = ctx;
  const { selected, setSelected, setLabelItems, setLabelOpen, setBulkSelecting, selectionCache, selectionLoad } =
    ctx.state;
  const { toast } = ctx;
  const knownVariants = indexKnownVariants(products, detailProduct);
  const labelItemFor = createLabelItemFor(detailMatch ? "" : locationId);
  const reprintProductLabels = (product: RetailProduct) => {
    if (catalogPending) return;
    const matches = visibleVariants(product, catalogFilters);
    if (!matches.length || matches.length > 500) {
      const reason = matches.length ? "retail.narrowTheFiltersTo" : "retail.noMatchingBarcodeVariants";
      toast({ title: retailText(reason), variant: "destructive" });
      return;
    }
    setLabelItems(matches.map((variant) => labelItemFor(product, variant)));
    setLabelOpen(true);
  };
  const cancelSelectionLoad = () => {
    selectionLoad.current?.abort();
    selectionLoad.current = null;
    setBulkSelecting(false);
  };
  const toggleVariants = (variantIds: number[], select: boolean) => {
    cancelSelectionLoad();
    const next = new Set(selected);
    for (const id of variantIds) {
      if (select) {
        if (knownVariants.has(id)) next.add(id);
      } else next.delete(id);
    }
    if (next.size > 500) {
      toast({
        title: retailText("retail.retailInventoryLabelSelection.selectUpTo500BarcodeVariants"),
        variant: "destructive",
      });
      return;
    }
    for (const id of variantIds) {
      const entry = knownVariants.get(id);
      if (select && entry) selectionCache.current.set(id, labelItemFor(entry.product, entry.variant));
      else if (!select) selectionCache.current.delete(id);
    }
    setSelected(next);
  };
  const toggleVariant = (variantId: number) => toggleVariants([variantId], !selected.has(variantId));
  const selectAllMatching = () => selectAllMatchingLabels(ctx, labelItemFor);
  const printSelected = () => {
    const items = [...selected].map((id) => {
      const entry = knownVariants.get(id);
      return entry ? labelItemFor(entry.product, entry.variant) : selectionCache.current.get(id);
    });
    if (items.some((item) => !item)) {
      toast({
        title: retailText("retail.retailInventoryLabelSelection.selectionChangedPleaseSelectTheBarcodes"),
        variant: "destructive",
      });
      return;
    }
    setLabelItems(items.filter((item): item is RetailLabelRequestItem => Boolean(item)));
    setLabelOpen(true);
  };
  const clearSelection = () => {
    cancelSelectionLoad();
    selectionCache.current.clear();
    setSelected(new Set());
  };
  return {
    labelItemFor,
    reprintProductLabels,
    toggleVariants,
    toggleVariant,
    selectAllMatching,
    printSelected,
    clearSelection,
  };
}
