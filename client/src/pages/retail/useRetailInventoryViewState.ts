// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { useEffect, useRef, useState } from "react";
import type { RetailLabelRequestItem } from "./retailLabels";
import { EMPTY_RECEIPT_FILTERS } from "./RetailReceiptFilterFields";
import {
  DEFAULT_RETAIL_STOCK_STATUS,
  type RetailCatalogSort,
  type RetailPhotoStatus,
  type RetailPriceStatus,
  type RetailProduct,
} from "./retailInventoryTypes";

/** Filter, editor and label-selection state for the retail inventory workspace; reset per company. */
export function useRetailInventoryViewState(companyKey: number) {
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
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  // One stable key for "any catalog filter changed"; JSON keeps null and "" distinct.
  const filterKey = JSON.stringify([
    debouncedSearch,
    color,
    size,
    categoryKey,
    expandedBrandKey,
    locationId,
    stockStatus,
    showArchived,
    viewAll,
    photoStatus,
    priceStatus,
    sort,
    receiptFilters,
  ]);
  useEffect(() => {
    setPage(1);
  }, [filterKey]);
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
  }, [companyKey, search, filterKey]);
  return {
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

export type RetailInventoryViewState = ReturnType<typeof useRetailInventoryViewState>;
