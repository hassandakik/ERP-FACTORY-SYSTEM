// Extracted from ./RetailInventory.tsx to keep that module under the source-size cap.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute } from "wouter";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { visibleVariants, variantQuantity, type RetailCatalogFilters, type RetailVariantAction } from "./RetailCatalogList";
import { RetailLabelPrintDialog, type RetailLabelRequestItem } from "./retailLabels";
import { confirmAction } from "@/components/ConfirmHost";
import { appendReceiptFilters, EMPTY_RECEIPT_FILTERS } from "./RetailReceiptFilterFields";
import {
  DEFAULT_RETAIL_STOCK_STATUS,
  type Brand,
  getJson,
  type Location,
  type RetailCatalogFacets,
  type RetailInventoryFilterFacets,
  type RetailCatalogNavigation,
  type RetailCatalogPage,
  type RetailCatalogSort,
  type RetailPhotoStatus, type RetailPriceStatus,
  type RetailProduct,
  type RetailVariant,
} from "./retailInventoryTypes";

export function useRetailInventoryState() {
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  // View Only and Create Only roles cannot edit, archive or import into existing products.
  const recordChanges = useExistingRecordChangeAccess();
  const [detailMatch, detailParams] = useRoute("/retail/products/:id");
  const [editorOpen, setEditorOpen] = useState(false);
  const [supplierImportOpen, setSupplierImportOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<RetailProduct | null>(null);
  const [viewAll, setViewAll] = useState(true);
  const [sort, setSort] = useState<RetailCatalogSort>("newest");
  const [photoStatus, setPhotoStatus] = useState<RetailPhotoStatus>("all");
  const [priceStatus, setPriceStatus] = useState<RetailPriceStatus>("all");
  const [receiptFilters, setReceiptFilters] = useState(EMPTY_RECEIPT_FILTERS);
  const [search, setSearch] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [locationId, setLocationId] = useState("");
  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [expandedBrandKey, setExpandedBrandKey] = useState<string | null>(null);
  const [stockStatus, setStockStatus] = useState<string>(DEFAULT_RETAIL_STOCK_STATUS);
  const [page, setPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [labelItems, setLabelItems] = useState<RetailLabelRequestItem[]>([]);
  const [labelOpen, setLabelOpen] = useState(false);
  const deletingVariants = useRef(new Set<number>());
  const selectionCache = useRef(new Map<number, RetailLabelRequestItem>());
  const selectionLoad = useRef<AbortController | null>(null);
  const [bulkSelecting, setBulkSelecting] = useState(false);
  const { toast } = useToast();
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, color, size, categoryKey, expandedBrandKey, locationId, stockStatus, showArchived, viewAll, photoStatus, priceStatus, sort, receiptFilters]);
  const retailEnabled = selectedCompany?.companyType === "retail";
  const companyKey = selectedCompany?.id ?? 0;
  useEffect(() => {
    setLocationId("");
    setViewAll(true);
    setSort("newest");
    setSearch("");
    setDebouncedSearch("");
    setColor("");
    setSize("");
    setStockStatus(DEFAULT_RETAIL_STOCK_STATUS);
    setShowArchived(false);
    setPage(1);
    setEditorOpen(false);
    setEditingProduct(null);
    setSupplierImportOpen(false);
    setPhotoStatus("all");
    setPriceStatus("all");
    setReceiptFilters(EMPTY_RECEIPT_FILTERS);
    setLabelOpen(false);
    setLabelItems([]);
    setCategoryKey(null);
    setExpandedBrandKey(null);
    setSelected(new Set());
  }, [companyKey]);
  // Filters and company changes invalidate selections, but page changes do not.
  useEffect(() => {
    setSelected(new Set());
    selectionCache.current.clear();
    selectionLoad.current?.abort();
    selectionLoad.current = null;
    setBulkSelecting(false);
    return () => selectionLoad.current?.abort();
  }, [companyKey, search, debouncedSearch, color, size, locationId, categoryKey, expandedBrandKey, stockStatus, showArchived, viewAll, photoStatus, priceStatus, sort, receiptFilters]);
  const { data: brands = [] } = useQuery<Brand[]>({
    queryKey: ["retail-brands", companyKey],
    queryFn: () => getJson("/api/retail/brands"),
    enabled: retailEnabled,
  });
  const { data: locations = [], isLoading: locationsLoading } = useQuery<Location[]>({
    queryKey: ["retail-locations", companyKey],
    queryFn: () => getJson("/api/locations"),
    enabled: retailEnabled,
  });
  const { data: catalogFacets, isLoading: overviewLoading, isError: overviewFailed, refetch: refetchOverview } = useQuery<RetailCatalogFacets>({
    queryKey: ["retail-catalog-facets", companyKey, "overview", showArchived],
    queryFn: ({ signal }) => getJson(`/api/retail/catalog-facets?overview=1&archived=${showArchived ? "include" : "exclude"}`, signal),
    enabled: retailEnabled,
    staleTime: 60_000,
  });
  // The overview stays company-wide. Dropdown choices use the complete matching
  // inventory at the selected location, independently of the current catalog page.
  const facetParams = new URLSearchParams({ scope: "inventory", stockStatus, archived: showArchived ? "include" : "exclude" });
  if (locationId) facetParams.set("locationId", locationId);
  appendReceiptFilters(facetParams, receiptFilters);
  const { data: filterFacets, refetch: refetchFilters } = useQuery<RetailInventoryFilterFacets>({
    queryKey: ["retail-catalog-facets", companyKey, facetParams.toString()],
    queryFn: ({ signal }) => getJson(`/api/retail/catalog-facets?${facetParams}`, signal),
    enabled: retailEnabled && !detailMatch,
    staleTime: 15_000,
  });
  // Changing location drops old item attributes; changing stock/archive modes
  // clears any choices that no longer exist in the newly scoped inventory.
  const changeLocation = (id: string) => {
    if (id === locationId) return;
    setLocationId(id);
    setExpandedBrandKey(null);
    setCategoryKey(null);
    setColor("");
    setSize("");
    setPage(1);
  };
  useEffect(() => {
    if (!filterFacets) return;
    if (expandedBrandKey && !filterFacets.brandKeys.includes(expandedBrandKey)) setExpandedBrandKey(null);
    if (categoryKey && !(categoryKey === "__uncategorized__"
      ? filterFacets.hasUncategorized
      : filterFacets.categories.some((category) => category.trim().toLowerCase() === categoryKey))) setCategoryKey(null);
    if (color && !filterFacets.colors.includes(color)) setColor("");
    if (size && !filterFacets.sizes.includes(size)) setSize("");
  }, [filterFacets, expandedBrandKey, categoryKey, color, size]);
  // Legacy grouped browsing remains available to existing consumers; the new
  // inventory workspace always queries the flat, filtered catalog.
  const navigationParams = useMemo(() => {
    const params = new URLSearchParams({ stockStatus });
    if (locationId) params.set("locationId", locationId);
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (color) params.set("color", color);
    if (size) params.set("size", size);
    if (showArchived) params.set("archived", "include");
    return appendReceiptFilters(params, receiptFilters).toString();
  }, [locationId, debouncedSearch, color, size, stockStatus, showArchived, receiptFilters]);
  const {
    data: navigationData,
    isLoading: navigationLoading,
    isError: navigationFailed,
  } = useQuery<RetailCatalogNavigation>({
    queryKey: ["retail-catalog-navigation", companyKey, navigationParams],
    queryFn: () => getJson(`/api/retail/catalog-navigation?${navigationParams}`),
    enabled: retailEnabled && Boolean(locationId) && !viewAll,
  });
  const selectedLocation = locations.find((entry) => String(entry.id) === locationId);
  const selectedCategory = navigationData?.categories.find((entry) => entry.key === categoryKey);
  const catalogParams = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "60", stockStatus, sort });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (color) params.set("color", color);
    if (size) params.set("size", size);
    if (categoryKey) params.set("category", categoryKey);
    if (expandedBrandKey) params.set("brandId", expandedBrandKey);
    if (photoStatus !== "all") params.set("photoStatus", photoStatus);
    if (priceStatus !== "all") params.set("priceStatus", priceStatus);
    if (locationId) params.set("locationId", locationId);
    if (showArchived) params.set("archived", "include");
    return appendReceiptFilters(params, receiptFilters).toString();
  }, [page, debouncedSearch, color, size, categoryKey, expandedBrandKey, locationId, stockStatus, showArchived, viewAll, photoStatus, priceStatus, sort, receiptFilters]);
  const {
    data: catalogPage,
    isLoading,
    isFetching,
    refetch: refetchCatalog,
    isError: catalogFailed,
  } = useQuery<RetailCatalogPage>({
    queryKey: ["retail-products", "page", companyKey, catalogParams],
    queryFn: ({ signal }) => getJson(`/api/retail/products-page?${catalogParams}`, signal),
    enabled: retailEnabled && !detailMatch,
  });
  const catalogPending = isFetching || search.trim() !== debouncedSearch;
  const refreshInventory = () => {
    void refetchCatalog();
    void refetchOverview();
    void refetchFilters();
  };
  const products = catalogPage?.items ?? [];
  const categories = filterFacets?.categories ?? [];
  const colors = filterFacets?.colors ?? [];
  const sizes = filterFacets?.sizes ?? [];
  const productId = detailMatch ? Number(detailParams?.id) : 0;
  const { data: detailProduct, isError: detailFailed } = useQuery<RetailProduct>({
    queryKey: ["retail-product", companyKey, productId],
    queryFn: () => getJson(`/api/retail/products/${productId}`),
    enabled: retailEnabled && productId > 0,
  });
  const catalogFilters: RetailCatalogFilters = { color, size, locationId, stockStatus, showArchived, photoStatus, priceStatus, search: debouncedSearch };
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
      toast({ title: matches.length ? "Narrow the filters to 500 variants or fewer" : "No matching barcode variants", variant: "destructive" });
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
          if (matches.size > 500) throw new Error("More than 500 variants match. Narrow the filters or select smaller batches.");
        }
      }
      if (controller.signal.aborted) return;
      selectionCache.current = matches;
      setSelected(new Set(matches.keys()));
      if (!matches.size) toast({ title: "No matching barcode variants" });
    } catch (error) {
      if (!controller.signal.aborted) {
        toast({ title: "Could not select all barcodes", description: (error as Error).message, variant: "destructive" });
      }
    } finally {
      if (selectionLoad.current === controller) {
        selectionLoad.current = null;
        setBulkSelecting(false);
      }
    }
  };
  const openEditor = (product: RetailProduct) => {
    if (!recordChanges.allowed) return;
    setEditingProduct(product);
    setEditorOpen(true);
  };
  const refreshCatalog = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
      queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
    ]);
  const setProductActive = async (product: RetailProduct, active: boolean) => {
    if (!recordChanges.allowed) return;
    if (!active && !(await confirmAction({ title: `Archive ${product.name}? Its sales and stock history are kept.` })))
      return;
    try {
      await apiRequest("PATCH", `/api/retail/products/${product.id}/active`, { active });
      await refreshCatalog();
      toast({ title: active ? "Style restored" : "Style archived" });
    } catch (error) {
      toast({ title: "Could not update style", description: (error as Error).message, variant: "destructive" });
    }
  };
  const handleVariantAction = async (action: RetailVariantAction, product: RetailProduct, variant: RetailVariant) => {
    if (action === "print") {
      setLabelItems([labelItemFor(product, variant)]);
      setLabelOpen(true);
    } else if (action === "delete") {
      if (!recordChanges.allowed || !["Admin", "Owner", "Developer"].includes(selectedCompany?.role ?? "")) return;
      if (deletingVariants.current.has(variant.id)) return;
      deletingVariants.current.add(variant.id);
      try {
        const url = "/api/retail/variants/" + variant.id + "/supplier-credit-delete";
        const preview = await (await apiRequest("POST", url, { mode: "preview" })).json() as {
          supplierName: string; quantity: number; barcode: string; currency: string;
          amount: string; confirmationHash: string;
        };
        if (preview.barcode !== variant.barcode || preview.quantity !== variant.quantity) {
          await refreshCatalog();
          throw new Error("Stock changed. Review the updated inventory and try again.");
        }
        const credit = preview.currency === "USD" ? "$" + preview.amount : preview.currency + " " + preview.amount;
        if (!(await confirmAction({
          title: "Delete item and reduce supplier balance?",
          description: "The item and its cost are removed from the original supplier invoice. No separate credit voucher is created; the audit history is retained.",
          tone: "destructive",
          confirmText: "Delete item",
          details: [
            { label: "Item", value: product.name + " (" + variant.color + " / " + variant.size + ")" },
            { label: "Quantity to remove", value: preview.quantity },
            { label: "Supplier", value: preview.supplierName },
            { label: "Amount deducted", value: credit },
          ],
        }))) return;
        const result = await (await apiRequest("POST", url, {
          mode: "delete", confirmationHash: preview.confirmationHash,
        })).json() as { voucherId: number };
        selectionCache.current.delete(variant.id);
        setSelected(previous => { const next = new Set(previous); next.delete(variant.id); return next; });
        await refreshCatalog();
        await queryClient.invalidateQueries();
        toast({ title: "Item deleted", description: "Supplier balance reduced by " + credit + " · Original invoice #" + result.voucherId });
      } catch (error) {
        toast({ title: "Could not delete item", description: (error as Error).message, variant: "destructive" });
      } finally {
        deletingVariants.current.delete(variant.id);
      }
    } else {
      if (!recordChanges.allowed) return;
      const active = action === "restore";
      try {
        await apiRequest("PATCH", `/api/retail/variants/${variant.id}/active`, { active });
        await refreshCatalog();
        toast({
          title: active ? "Variant restored" : "Variant archived",
          description: `${variant.color} / ${variant.size}`,
        });
      } catch (error) {
        toast({ title: "Could not update variant", description: (error as Error).message, variant: "destructive" });
      }
    }
  };
  const bulkBar =
    selected.size > 0 ? (
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 text-sm" data-i18n-ui>
            Selected for labels: {selected.size}
          </span>
          <Button variant="ghost" onClick={() => { cancelSelectionLoad(); selectionCache.current.clear(); setSelected(new Set()); }}>
            Clear
          </Button>
          <Button
            disabled={bulkSelecting || search.trim() !== debouncedSearch}
            onClick={() => {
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
            }}
          >
            <Printer className="mr-2 h-4 w-4" /> Print labels
          </Button>
        </div>
      </div>
    ) : null;
  const actionDialogs = (
    <>
      <RetailLabelPrintDialog open={labelOpen} onOpenChange={setLabelOpen} items={labelItems} />
    </>
  );
  return {
    actionDialogs,
    companyKey,
    receiptFilters,
    setReceiptFilters,
    brands,
    bulkBar,
    bulkSelecting,
    catalogFailed,
    catalogFilters,
    catalogPage,
    catalogPending,
    categories,
    filterFacets,
    overview: catalogFacets?.overview,
    overviewLoading,
    overviewFailed,
    refreshInventory,
    reprintProductLabels,
    sort,
    setSort,
    categoryKey,
    color,
    colors,
    detailFailed,
    detailMatch,
    detailProduct,
    editingProduct,
    editorOpen,
    expandedBrandKey,
    handleVariantAction,
    isLoading,
    locationId,
    locations,
    locationsLoading,
    navigate,
    navigationData,
    navigationFailed,
    navigationLoading,
    openEditor,
    page,
    photoStatus, priceStatus, setPriceStatus,
    products,
    recordChanges,
    retailEnabled,
    search,
    selectAllMatching,
    selected,
    selectedCategory,
    selectedLocation,
    setCategoryKey,
    setColor,
    setEditingProduct,
    setEditorOpen,
    setExpandedBrandKey,
    setLocationId: changeLocation,
    setPage,
    setPhotoStatus,
    setProductActive,
    setSearch,
    setSelected,
    setShowArchived,
    setSize,
    setStockStatus,
    setSupplierImportOpen,
    setViewAll,
    showArchived,
    size,
    sizes,
    stockStatus,
    supplierImportOpen,
    toggleVariant,
    toggleVariants,
    viewAll,
  };
}
