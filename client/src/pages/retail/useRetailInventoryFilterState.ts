// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { readInventoryPreferences, saveInventoryPreferences, inventorySnapshot } from "./inventoryPreferences";
import { useEffect, useRef, useState } from "react";
import { useDebouncedState } from "@/hooks/use-debounce";
import { linkedId, useLinkParams } from "@/hooks/use-link-params";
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
export function useRetailInventoryFilterState(storageKey?: string) {
  // The Low stock and Out of stock dashboard cards open this list already narrowed.
  const link = useLinkParams(["stock", "location"]);
  const [saved] = useState(() => initialPreferences(link, storageKey));
  const [editorOpen, setEditorOpen] = useState(false);
  const [supplierImportOpen, setSupplierImportOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<RetailProduct | null>(null);
  const [viewAll, setViewAll] = useState(true);
  const [sort, setSort] = useState<RetailCatalogSort>(saved.sort);
  const [photoStatus, setPhotoStatus] = useState<RetailPhotoStatus>(saved.photoStatus);
  const [priceStatus, setPriceStatus] = useState<RetailPriceStatus>(saved.priceStatus);
  const [receiptFilters, setReceiptFilters] = useState(saved.receiptFilters);
  const [search, setSearch] = useState<string>(saved.search);
  const [color, setColor] = useState<string>(saved.color);
  const [size, setSize] = useState<string>(saved.size);
  const [locationId, setLocationId] = useState(saved.locationId);
  const [categoryKey, setCategoryKey] = useState<string | null>(saved.categoryKey);
  const [expandedBrandKey, setExpandedBrandKey] = useState<string | null>(saved.expandedBrandKey);
  const [stockStatus, setStockStatus] = useState<string>(
    link.stock === "low" || link.stock === "out" ? link.stock : saved.stockStatus
  );
  const [page, setPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useDebouncedState(search.trim(), 250);
  const [showArchived, setShowArchived] = useState<boolean>(saved.showArchived);
  const [headerFilters, setHeaderFilters] = useState<string>(saved.headerFilters);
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
  const snapshot = inventorySnapshot(filters);
  useEffect(() => saveInventoryPreferences(storageKey, snapshot), [storageKey, snapshot]);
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

function initialPreferences(link: { stock: string | null; location: string | null }, key?: string) {
  const saved = readInventoryPreferences(link.stock !== null || link.location !== null ? undefined : key);
  return {
    sort: "newest",
    photoStatus: "all",
    priceStatus: "all",
    receiptFilters: EMPTY_RECEIPT_FILTERS,
    search: "",
    color: "",
    size: "",
    locationId: linkedId(link.location),
    categoryKey: null,
    expandedBrandKey: null,
    stockStatus: DEFAULT_RETAIL_STOCK_STATUS,
    showArchived: false,
    headerFilters: "",
    ...saved,
  } as const;
}
