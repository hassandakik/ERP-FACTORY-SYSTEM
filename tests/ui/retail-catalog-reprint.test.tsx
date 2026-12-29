import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RetailInventoryCatalog } from "@/pages/retail/RetailInventoryCatalog";
import type { RetailCatalogPage, RetailProduct, RetailVariant } from "@/pages/retail/retailInventoryTypes";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { useRetailInventoryState } from "@/pages/retail/useRetailInventoryState";
import { renderPage } from "./pageHarness";

const variant = (id: number, color: string, size: string, quantity: number): RetailVariant => ({
  id,
  color,
  size,
  quantity,
  imageUrls: [],
  barcode: String(1000 + id),
  sku: null,
  cost: 1,
  sellingPrice: 10,
  lowStockThreshold: 0,
  active: true,
  stocks: [{ locationId: 1, locationName: "Main", quantity }],
});
const product: RetailProduct = {
  id: 1,
  name: "ZAVETTI CANADA MEN JACKET BLACK M",
  code: "RTL-zavetti-canada-men-jacket-black-m",
  category: "MEN JACKET",
  active: true,
  brand: { id: 1, name: "ZAVETTI CANADA" },
  imageUrls: [],
  variants: [variant(1, "BLACK", "M", 1), variant(2, "RED", "L", 0)],
  availableColors: ["BLACK", "RED"],
  availableSizes: ["M", "L"],
  totalQuantity: 1,
  minSellingPrice: 10,
  maxSellingPrice: 10,
};
type CatalogState = ReturnType<typeof useRetailInventoryState>;
/** The catalog's state with spies, and only the page and access fields it reads. */
type CatalogStateDouble = Partial<Omit<CatalogState, "catalogPage" | "recordChanges">> & {
  catalogPage: Pick<RetailCatalogPage, "page" | "pageSize" | "total" | "totalPages"> | undefined;
  recordChanges: Pick<ExistingRecordChangeAccess, "allowed">;
};
function makeState(): CatalogState {
  const double: CatalogStateDouble = {
    products: [product],
    page: 1,
    catalogPage: { page: 1, pageSize: 24, total: 1, totalPages: 1 },
    catalogPager: { page: 1, onPageChange: vi.fn() },
    catalogPending: false,
    catalogFailed: false,
    bulkSelecting: false,
    catalogFilters: { color: "", size: "", locationId: "", stockStatus: "in", showArchived: false },
    locationId: "",
    selected: new Set<number>(),
    recordChanges: { allowed: true },
    reprintProductLabels: vi.fn(),
    navigate: vi.fn(),
    toggleVariants: vi.fn(),
    selectAllMatching: vi.fn(),
    setPage: vi.fn(),
    openEditor: vi.fn(),
    setProductActive: vi.fn(),
  };
  return double as CatalogState;
}
describe("compact retail inventory catalog", () => {
  it("shows the exact structured identity once and opens the original product label job", () => {
    const state = makeState();
    renderPage(<RetailInventoryCatalog state={state} view="grid" />);
    const card = within(screen.getByTestId("retail-catalog-item"));
    const camera = card.getByTestId("retail-photo-action");
    expect(camera.getAttribute("data-placement")).toBe("overlay");
    expect(camera.parentElement?.parentElement?.classList.contains("relative")).toBe(true);
    expect(camera.classList.contains("absolute")).toBe(true);
    expect(card.getByRole("button", { name: "ZAVETTI CANADA" })).toBeTruthy();
    expect(card.getByText("MEN JACKET")).toBeTruthy();
    expect(card.getByText("BLACK")).toBeTruthy();
    expect(card.getByText("M")).toBeTruthy();
    expect(card.getByText(product.name)).toBeVisible();
    expect(card.getByText(product.code, { exact: false })).toBeVisible();
    fireEvent.click(card.getByLabelText("Actions"));
    expect(card.queryByText("RED")).toBeNull();
    expect(card.queryByText("L")).toBeNull();
    fireEvent.click(card.getByRole("button", { name: "Reprint label" }));
    expect(state.reprintProductLabels).toHaveBeenCalledWith(product);
    expect(state.toggleVariants).not.toHaveBeenCalled();
    fireEvent.click(card.getByRole("button", { name: "ZAVETTI CANADA" }));
    expect(state.navigate).toHaveBeenCalledWith("/retail/products/1");
  });
  it("offers reprinting in the desktop table and mobile compact rows", () => {
    const state = makeState();
    renderPage(<RetailInventoryCatalog state={state} view="table" />);
    const table = within(screen.getByRole("table"));
    const desktopCamera = table.getByTestId("retail-photo-action");
    const mobileCamera = within(screen.getByTestId("retail-catalog-item")).getByTestId("retail-photo-action");
    expect(desktopCamera.getAttribute("data-placement")).toBe("inline");
    expect(mobileCamera.getAttribute("data-placement")).toBe("inline");
    expect(desktopCamera.parentElement?.classList.contains("items-center")).toBe(true);
    expect(table.getByText("MEN JACKET")).toBeTruthy();
    expect(table.getByText("M")).toBeTruthy();
    expect(table.queryByText(product.name)).toBeNull();
    fireEvent.click(table.getByRole("button", { name: "Reprint label" }));
    fireEvent.click(within(screen.getByTestId("retail-catalog-item")).getByRole("button", { name: "Reprint label" }));
    expect(state.reprintProductLabels).toHaveBeenCalledTimes(2);
  });
  it("disables reprint when no variants match the current stock filter", () => {
    const state = makeState();
    state.catalogFilters = { ...state.catalogFilters, color: "GREEN" };
    renderPage(<RetailInventoryCatalog state={state} view="grid" />);
    expect((screen.getByRole("button", { name: "Reprint label" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
