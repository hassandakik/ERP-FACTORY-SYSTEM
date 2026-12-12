// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { visibleVariants, type RetailCatalogFilters } from "./RetailCatalogList";
import type { RetailLabelRequestItem } from "./retailLabels";
import { getJson, type RetailCatalogPage, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import type { RetailLabelSelectionContext } from "./retailInventoryLabelSelection";
import { retailText } from "@/i18n/catalog/retail";

type LabelItemFor = (product: RetailProduct, variant: RetailVariant) => RetailLabelRequestItem;

function collectPageMatches(
  items: RetailProduct[],
  catalogFilters: RetailCatalogFilters,
  labelItemFor: LabelItemFor,
  matches: Map<number, RetailLabelRequestItem>
) {
  for (const product of items) {
    for (const variant of visibleVariants(product, catalogFilters)) {
      matches.set(variant.id, labelItemFor(product, variant));
    }
    if (matches.size > 500)
      throw new Error("More than 500 variants match. Narrow the filters or select smaller batches.");
  }
}

/** Walk every catalog page for the current filters; returns null when the load was aborted. */
async function fetchAllMatchingLabelItems(
  ctx: RetailLabelSelectionContext,
  labelItemFor: LabelItemFor,
  signal: AbortSignal
): Promise<Map<number, RetailLabelRequestItem> | null> {
  const params = new URLSearchParams(ctx.catalogParams);
  const matches = new Map<number, RetailLabelRequestItem>();
  let totalPages = 1;
  for (let index = 1; index <= totalPages; index += 1) {
    params.set("page", String(index));
    const result = await getJson<RetailCatalogPage>(`/api/retail/products-page?${params}`, signal);
    if (signal.aborted) return null;
    if (index === 1) totalPages = result.totalPages;
    if (result.page !== index || result.totalPages !== totalPages) {
      throw new Error("Inventory changed during selection. Please try again.");
    }
    collectPageMatches(result.items, ctx.catalogFilters, labelItemFor, matches);
  }
  return matches;
}

/** Select every barcode variant matching the current catalog filters across all pages. */
export async function selectAllMatchingLabels(ctx: RetailLabelSelectionContext, labelItemFor: LabelItemFor) {
  const { setSelected, setBulkSelecting, selectionCache, selectionLoad } = ctx.state;
  const { toast } = ctx;
  if (ctx.catalogPending || selectionLoad.current) return;
  const controller = new AbortController();
  selectionLoad.current = controller;
  setBulkSelecting(true);
  try {
    const matches = await fetchAllMatchingLabelItems(ctx, labelItemFor, controller.signal);
    if (!matches) return;
    if (controller.signal.aborted) return;
    selectionCache.current = matches;
    setSelected(new Set(matches.keys()));
    if (!matches.size)
      toast({ title: retailText("retail.retailInventoryBulkLabelSelection.noMatchingBarcodeVariants") });
  } catch (error) {
    if (!controller.signal.aborted) {
      toast({
        title: retailText("retail.retailInventoryBulkLabelSelection.couldNotSelectAllBarcodes"),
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
}
