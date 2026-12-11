/**
 * Switching company resets every Retail inventory filter, editor and label
 * selection (useRetailCompanyReset), so nothing chosen for one company leaks
 * into the next one's workspace. Driven through the real filter/selection hooks.
 */
import { act, renderHook } from "@testing-library/react";
import { EMPTY_RECEIPT_FILTERS } from "@/pages/retail/RetailReceiptFilterFields";
import { useRetailCompanyReset } from "@/pages/retail/useRetailCompanyReset";
import {
  useRetailInventoryFilterState,
  useRetailInventorySelectionState,
} from "@/pages/retail/useRetailInventoryFilterState";

function useWorkspace(companyKey: number) {
  const { filters, setDebouncedSearch } = useRetailInventoryFilterState();
  const selection = useRetailInventorySelectionState();
  useRetailCompanyReset(companyKey, filters, selection, setDebouncedSearch);
  return { filters, selection };
}

describe("Retail company reset", () => {
  it("clears filters, editors and the label selection when the company changes", () => {
    const { result, rerender } = renderHook(({ companyKey }) => useWorkspace(companyKey), {
      initialProps: { companyKey: 1 },
    });
    act(() => {
      const f = result.current.filters;
      f.setSearch("linen");
      f.setColor("Blue");
      f.setSize("M");
      f.setLocationId("4");
      f.setViewAll(false);
      f.setSort("brand");
      f.setStockStatus("out");
      f.setShowArchived(true);
      f.setPage(3);
      f.setEditorOpen(true);
      f.setSupplierImportOpen(true);
      f.setPhotoStatus("without");
      f.setPriceStatus("unpriced");
      f.setReceiptFilters({ receivedFrom: "2026-11-01", receivedTo: "", sack: "S-1" });
      f.setCategoryKey("shirts");
      f.setExpandedBrandKey("zara");
      result.current.selection.setSelected(new Set([50, 51]));
      result.current.selection.setLabelOpen(true);
      result.current.selection.setLabelItems([{ variantId: 50, barcode: "ZR-0001", title: "Shirt" }]);
    });
    expect(result.current.filters.search).toBe("linen");

    rerender({ companyKey: 2 });
    const f = result.current.filters;
    expect({
      search: f.search,
      color: f.color,
      size: f.size,
      locationId: f.locationId,
      viewAll: f.viewAll,
      sort: f.sort,
      stockStatus: f.stockStatus,
      showArchived: f.showArchived,
      page: f.page,
      editorOpen: f.editorOpen,
      supplierImportOpen: f.supplierImportOpen,
      photoStatus: f.photoStatus,
      priceStatus: f.priceStatus,
      receiptFilters: f.receiptFilters,
      categoryKey: f.categoryKey,
      expandedBrandKey: f.expandedBrandKey,
    }).toEqual({
      search: "",
      color: "",
      size: "",
      locationId: "",
      viewAll: true,
      sort: "newest",
      stockStatus: "in",
      showArchived: false,
      page: 1,
      editorOpen: false,
      supplierImportOpen: false,
      photoStatus: "all",
      priceStatus: "all",
      receiptFilters: EMPTY_RECEIPT_FILTERS,
      categoryKey: null,
      expandedBrandKey: null,
    });
    expect(result.current.selection.selected.size).toBe(0);
    expect(result.current.selection.labelOpen).toBe(false);
    expect(result.current.selection.labelItems).toEqual([]);
  });
});
