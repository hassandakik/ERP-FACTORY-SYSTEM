// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import type { useToast } from "@/hooks/use-toast";
import { visibleVariants, variantQuantity, type RetailCatalogFilters } from "./RetailCatalogList";
import type { RetailLabelRequestItem } from "./retailLabels";
import { getJson, type RetailCatalogPage, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import type { RetailInventoryViewState } from "./useRetailInventoryViewState";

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

/** Barcode label selection and printing handlers for the retail inventory workspace. */
export function createRetailLabelSelection(ctx: RetailLabelSelectionContext) {
  const { products, detailProduct, detailMatch, locationId, catalogFilters, catalogPending, catalogParams } = ctx;
  const { selected, setSelected, setLabelItems, setLabelOpen, setBulkSelecting, selectionCache, selectionLoad } =
    ctx.state;
  const { toast } = ctx;
  const knownVariants = new Map<number, { product: RetailProduct; variant: RetailVariant }>();
  for (const product of [...products, ...(detailProduct ? [detailProduct] : [])]) {
    for (const variant of product.variants) knownVariants.set(variant.id, { product, variant });
  }
  const labelItemFor = (product: RetailProduct, variant: RetailVariant): RetailLabelRequestItem => ({
    variantId: variant.id,
    title: [product.brand.name, product.category, variant.color, variant.size].filter(Boolean).join(" · "),
    barcode: variant.barcode,
    stockQuantity: variantQuantity(variant, detailMatch ? "" : locationId),
  });
  const reprintProductLabels = (product: RetailProduct) => {
    if (catalogPending) return;
    const matches = visibleVariants(product, catalogFilters);
    if (!matches.length || matches.length > 500) {
      toast({
        title: matches.length ? "Narrow the filters to 500 variants or fewer" : "No matching barcode variants",
        variant: "destructive",
      });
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
      toast({ title: "Select up to 500 barcode variants per print job", variant: "destructive" });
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
  const selectAllMatching = async () => {
    if (catalogPending || selectionLoad.current) return;
    const controller = new AbortController();
    selectionLoad.current = controller;
    setBulkSelecting(true);
    try {
      const params = new URLSearchParams(catalogParams);
      const matches = new Map<number, RetailLabelRequestItem>();
      let totalPages = 1;
      for (let index = 1; index <= totalPages; index += 1) {
        params.set("page", String(index));
        const result = await getJson<RetailCatalogPage>(`/api/retail/products-page?${params}`, controller.signal);
        if (controller.signal.aborted) return;
        if (index === 1) totalPages = result.totalPages;
        if (result.page !== index || result.totalPages !== totalPages) {
          throw new Error("Inventory changed during selection. Please try again.");
        }
        for (const product of result.items) {
          for (const variant of visibleVariants(product, catalogFilters)) {
            matches.set(variant.id, labelItemFor(product, variant));
          }
          if (matches.size > 500)
            throw new Error("More than 500 variants match. Narrow the filters or select smaller batches.");
        }
      }
      if (controller.signal.aborted) return;
      selectionCache.current = matches;
      setSelected(new Set(matches.keys()));
      if (!matches.size) toast({ title: "No matching barcode variants" });
    } catch (error) {
      if (!controller.signal.aborted) {
        toast({
          title: "Could not select all barcodes",
          description: (error as Error).message,
          variant: "destructive",
        });
      }
    } finally {
      if (selectionLoad.current === controller) {
        selectionLoad.current = null;
        setBulkSelecting(false);
      }
    }
  };
  const printSelected = () => {
    const items = [...selected].map((id) => {
      const entry = knownVariants.get(id);
      return entry ? labelItemFor(entry.product, entry.variant) : selectionCache.current.get(id);
    });
    if (items.some((item) => !item)) {
      toast({ title: "Selection changed. Please select the barcodes again.", variant: "destructive" });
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
