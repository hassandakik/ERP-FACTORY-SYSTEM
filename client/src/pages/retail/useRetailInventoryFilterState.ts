// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { useRef, useState } from "react";
import { useDebouncedState } from "@/hooks/use-debounce";
import { useLinkParams } from "@/hooks/use-link-params";
import type { RetailLabelRequestItem } from "./retailLabels";
import { EMPTY_RECEIPT_FILTERS } from "./RetailReceiptFilterFields";
import {
  DEFAULT_RETAIL_STOCK_STATUS,
  type RetailCatalogSort,
  type RetailPhotoStatus,
  type RetailPriceStatus,
  type RetailProduct,
} from "./retailInventoryTypes";

/** Editor, filter and paging state of the retail inventory workspace. */
export function useRetailInventoryFilterState() {
  // The Low stock and Out of stock dashboard cards open this list already narrowed.
  const link = useLinkParams(["stock", "location"]);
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
  const [locationId, setLocationId] = useState(/^\d+$/.test(link.location ?? "") ? (link.location ?? "") : "");
  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [expandedBrandKey, setExpandedBrandKey] = useState<string | null>(null);
  const [stockStatus, setStockStatus] = useState<string>(
    link.stock === "low" || link.stock === "out" ? link.stock : DEFAULT_RETAIL_STOCK_STATUS
  );
  const [page, setPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useDebouncedState(search.trim(), 250);
  const [showArchived, setShowArchived] = useState(false);
  const [headerFilters, setHeaderFilters] = useState("");
  const filters = {
    editorOpen,
    setEditorOpen,
    supplierImportOpen,
    setSupplierImportOpen,
    editingProduct,
    setEditingProduct,
    viewAll,
    setViewAll,
    sort,
    setSort,
    photoStatus,
    setPhotoStatus,
    priceStatus,
    setPriceStatus,
    receiptFilters,
    setReceiptFilters,
    search,
    setSearch,
    color,
    setColor,
    size,
    setSize,
    locationId,
    setLocationId,
    categoryKey,
    setCategoryKey,
    expandedBrandKey,
    setExpandedBrandKey,
    stockStatus,
    setStockStatus,
    page,
    setPage,
    debouncedSearch,
    showArchived,
    setShowArchived,
    headerFilters,
    setHeaderFilters,
  };
  return { filters, setDebouncedSearch };
}

/** Barcode label selection state of the retail inventory workspace. */
export function useRetailInventorySelectionState() {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [labelItems, setLabelItems] = useState<RetailLabelRequestItem[]>([]);
  const [labelOpen, setLabelOpen] = useState(false);
  const deletingVariants = useRef(new Set<number>());
  const selectionCache = useRef(new Map<number, RetailLabelRequestItem>());
  const selectionLoad = useRef<AbortController | null>(null);
  const [bulkSelecting, setBulkSelecting] = useState(false);
  return {
    selected,
    setSelected,
    labelItems,
    setLabelItems,
    labelOpen,
    setLabelOpen,
    deletingVariants,
    selectionCache,
    selectionLoad,
    bulkSelecting,
    setBulkSelecting,
  };
}

export type RetailInventoryFilters = ReturnType<typeof useRetailInventoryFilterState>["filters"];
export type RetailInventorySelection = ReturnType<typeof useRetailInventorySelectionState>;
