// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import { EMPTY_RECEIPT_FILTERS } from "./RetailReceiptFilterFields";
import { DEFAULT_RETAIL_STOCK_STATUS } from "./retailInventoryTypes";
import type { RetailInventoryFilters, RetailInventorySelection } from "./useRetailInventoryFilterState";

/** Reset every filter, editor and label selection when the active company changes. */
export function useRetailCompanyReset(
  companyKey: number,
  f: RetailInventoryFilters,
  { setLabelOpen, setLabelItems, setSelected }: RetailInventorySelection,
  setDebouncedSearch: (value: string) => void
) {
  const {
    setLocationId,
    setViewAll,
    setSort,
    setSearch,
    setColor,
    setSize,
    setStockStatus,
    setShowArchived,
    setPage,
    setEditorOpen,
    setEditingProduct,
    setSupplierImportOpen,
    setPhotoStatus,
    setPriceStatus,
    setReceiptFilters,
    setCategoryKey,
    setExpandedBrandKey,
    setHeaderFilters,
  } = f;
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
    setHeaderFilters("");
  }, [
    companyKey,
    setLocationId,
    setViewAll,
    setSort,
    setSearch,
    setDebouncedSearch,
    setColor,
    setSize,
    setStockStatus,
    setShowArchived,
    setPage,
    setEditorOpen,
    setEditingProduct,
    setSupplierImportOpen,
    setPhotoStatus,
    setPriceStatus,
    setReceiptFilters,
    setLabelOpen,
    setLabelItems,
    setCategoryKey,
    setExpandedBrandKey,
    setSelected,
    setHeaderFilters,
  ]);
}
