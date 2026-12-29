import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { useRetailInventoryFilterState } from "@/pages/retail/useRetailInventoryFilterState";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RetailInventoryFilters } from "@/pages/retail/RetailInventoryFilters";
import { visibleVariants } from "@/pages/retail/RetailCatalogList";
import {
  DEFAULT_RETAIL_STOCK_STATUS,
  type RetailCatalogPage,
  type RetailProduct,
  type RetailVariant,
} from "@/pages/retail/retailInventoryTypes";
import type { useRetailInventoryState } from "@/pages/retail/useRetailInventoryState";

type InventoryState = ReturnType<typeof useRetailInventoryState>;

vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ dateFormat: "DD/MM/YYYY", formatDisplayDate: (date: string) => date }),
}));

describe("Retail inventory redesign", () => {
  it("exposes the mobile filters, keeps them independently usable and resets pagination", () => {
    const setPage = vi.fn();
    const setColor = vi.fn();
    const setLocationId = vi.fn();
    const double: Partial<Omit<InventoryState, "catalogPage">> & {
      catalogPage: Pick<RetailCatalogPage, "total"> | undefined;
    } = {
      search: "",
      color: "",
      size: "",
      locationId: "",
      categoryKey: null,
      expandedBrandKey: null,
      stockStatus: DEFAULT_RETAIL_STOCK_STATUS,
      photoStatus: "all",
      priceStatus: "all",
      setPriceStatus: vi.fn(),
      showArchived: false,
      sort: "newest",
      categories: ["Shirts"],
      brands: [
        { id: 1, name: "Test Brand", isNoBrand: false },
        { id: 2, name: "Other Brand", isNoBrand: false },
      ],
      filterFacets: {
        colors: ["Red", "Blue"],
        sizes: ["M", "L"],
        categories: ["Shirts"],
        brandKeys: ["1"],
        hasUncategorized: false,
      },
      colors: ["Red", "Blue"],
      sizes: ["M", "L"],
      locations: [{ id: 12, name: "Main", code: "MAIN" }],
      catalogPage: { total: 2 },
      setPage,
      setColor,
      setLocationId,
      setSearch: vi.fn(),
      setCategoryKey: vi.fn(),
      setExpandedBrandKey: vi.fn(),
      setSize: vi.fn(),
      setStockStatus: vi.fn(),
      setPhotoStatus: vi.fn(),
      setShowArchived: vi.fn(),
      setSort: vi.fn(),
    };
    const state = double as InventoryState;
    const onView = vi.fn();
    const client = new QueryClient();
    const { rerender } = render(<RetailInventoryFilters state={state} view="grid" onView={onView} />, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    const mobileFilters = screen.getByRole("button", { name: "Filters" });
    expect(mobileFilters.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(mobileFilters);
    expect(mobileFilters.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Show zero-stock items" }));
    expect(state.setStockStatus).toHaveBeenLastCalledWith("all");
    expect(setPage).toHaveBeenLastCalledWith(1);
    rerender(<RetailInventoryFilters state={{ ...state, stockStatus: "all" }} view="grid" onView={onView} />);
    fireEvent.click(screen.getByRole("button", { name: "Hide zero-stock items" }));
    expect(state.setStockStatus).toHaveBeenLastCalledWith("in");
    rerender(<RetailInventoryFilters state={{ ...state, stockStatus: "out" }} view="grid" onView={onView} />);
    fireEvent.click(screen.getByRole("button", { name: "Hide zero-stock items" }));
    expect(state.setStockStatus).toHaveBeenLastCalledWith("in");
    rerender(<RetailInventoryFilters state={state} view="grid" onView={onView} />);
    fireEvent.change(screen.getByLabelText("Location"), { target: { value: "12" } });
    expect(setLocationId).toHaveBeenCalledWith("12");
    expect(screen.getByRole("option", { name: "Test Brand" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Other Brand" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Uncategorized" })).toBeNull();
    rerender(
      <RetailInventoryFilters
        state={{
          ...state,
          locationId: "12",
          filterFacets: {
            colors: ["Red"],
            sizes: ["M"],
            categories: ["Shirts"],
            brandKeys: ["1"],
            hasUncategorized: false,
          },
          colors: ["Red"],
          sizes: ["M"],
          categories: ["Shirts"],
        }}
        view="grid"
        onView={onView}
      />
    );
    expect(screen.queryByRole("option", { name: "Blue" })).toBeNull();
    expect(screen.queryByRole("option", { name: "L" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Selling price"), { target: { value: "unpriced" } });
    expect(state.setPriceStatus).toHaveBeenCalledWith("unpriced");
    fireEvent.change(screen.getByLabelText("Color"), { target: { value: "Red" } });
    expect(setColor).toHaveBeenCalledWith("Red");
    expect(setPage).toHaveBeenCalledWith(1);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Clear all" }));
    expect(setLocationId).toHaveBeenLastCalledWith("");
    expect(setColor).toHaveBeenLastCalledWith("");
    expect(state.setStockStatus).toHaveBeenLastCalledWith("in");
    expect(state.setPriceStatus).toHaveBeenLastCalledWith("all");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(onView).toHaveBeenCalledWith("table");
  });

  it("matches the same barcode variant and finds low stock at any location", () => {
    const variant = (id: number, color: string, sku: string, quantities: number[]): RetailVariant => ({
      id,
      color,
      size: "M",
      imageUrls: [],
      barcode: "B" + id,
      sku,
      cost: 8,
      sellingPrice: 20,
      lowStockThreshold: 2,
      active: true,
      quantity: quantities.reduce((sum, value) => sum + value, 0),
      stocks: quantities.map((quantity, index) => ({
        locationId: index + 1,
        locationName: "Location " + index,
        quantity,
      })),
    });
    const product: RetailProduct = {
      id: 1,
      code: "SHIRT",
      name: "Linen Shirt",
      category: "Shirts",
      imageUrls: [],
      active: true,
      brand: { id: 1, name: "Brand" },
      variants: [
        variant(1, "Red", "RED-123", [1, 20]),
        variant(2, "Blue", "BLUE-456", [0, 9]),
        variant(3, "Green", "GREEN-789", [0, 0]),
      ],
      availableColors: ["Red", "Blue", "Green"],
      availableSizes: ["M"],
      totalQuantity: 30,
      minSellingPrice: 20,
      maxSellingPrice: 20,
    };
    const filters = { color: "", size: "", locationId: "", stockStatus: "all", showArchived: false };
    product.variants[1].sellingPrice = 0;
    expect(visibleVariants(product, { ...filters, priceStatus: "priced" }).map((v) => v.id)).toEqual([3, 1]);
    expect(visibleVariants(product, { ...filters, priceStatus: "unpriced" }).map((v) => v.id)).toEqual([2]);
    expect(
      visibleVariants(product, { ...filters, priceStatus: "unpriced", locationId: "1", stockStatus: "in" })
    ).toEqual([]);
    expect(visibleVariants(product, { ...filters, stockStatus: DEFAULT_RETAIL_STOCK_STATUS }).map((v) => v.id)).toEqual(
      [2, 1]
    );
    expect(visibleVariants(product, { ...filters, stockStatus: "all" }).map((v) => v.id)).toEqual([2, 3, 1]);
    expect(visibleVariants(product, { ...filters, stockStatus: "out" }).map((v) => v.id)).toEqual([3]);
    expect(
      visibleVariants(product, { ...filters, stockStatus: DEFAULT_RETAIL_STOCK_STATUS, locationId: "1" }).map(
        (v) => v.id
      )
    ).toEqual([1]);
    expect(visibleVariants(product, { ...filters, stockStatus: "out", locationId: "1" }).map((v) => v.id)).toEqual([
      2, 3,
    ]);
    expect(visibleVariants(product, { ...filters, search: "RED123" }).map((v) => v.id)).toEqual([1]);
    expect(visibleVariants(product, { ...filters, search: "RED123", color: "Blue" })).toEqual([]);
    expect(visibleVariants(product, { ...filters, stockStatus: "low" }).map((v) => v.id)).toEqual([1]);
    expect(visibleVariants(product, { ...filters, locationId: "2", stockStatus: "low" })).toEqual([]);
  });
});

it("restores saved filters only for the same scope and respects dashboard links", () => {
  const key = "inventory-test-user-1-company-2";
  const other = "inventory-test-user-1-company-3";
  try {
    const first = renderHook(() => useRetailInventoryFilterState(key));
    act(() => {
      first.result.current.filters.setColor("Blue");
      first.result.current.filters.setSort("brand");
      first.result.current.filters.setLocationId("2");
    });
    first.unmount();
    const reopened = renderHook(() => useRetailInventoryFilterState(key));
    expect(reopened.result.current.filters).toMatchObject({ color: "Blue", locationId: "2", sort: "brand", page: 1 });
    reopened.unmount();
    localStorage.setItem(other, "broken");
    const separate = renderHook(() => useRetailInventoryFilterState(other));
    expect(separate.result.current.filters).toMatchObject({ color: "", locationId: "", sort: "newest" });
    separate.unmount();
    window.history.replaceState(null, "", "/retail/inventory?stock=low");
    const dashboard = renderHook(() => useRetailInventoryFilterState(key));
    expect(dashboard.result.current.filters).toMatchObject({ color: "", stockStatus: "low", locationId: "" });
    dashboard.unmount();
  } finally {
    localStorage.removeItem(key);
    localStorage.removeItem(other);
  }
});
