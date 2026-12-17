/**
 * One product row of Factory Location Inventory, rendered from the row
 * renderer with a fixed inventory model: in stock view it shows available,
 * lost and loading bales with links to the product history and the print and
 * remove actions the user may use; in proforma mode it shows a selection
 * checkbox with quantity and price inputs and no stock actions.
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  createFactoryLocationProductRowRenderer,
  openRemoveBalesDialog,
  type FactoryLocationInventoryModel,
} from "@/pages/factory/factorylocationinventory/createFactoryLocationProductRowRenderer";
import type { FactoryBaleProduct, ProformaSelection } from "@/pages/factory/factorylocationinventory/types";

type UsedFields =
  | "canChangeExistingRecords"
  | "canReprint"
  | "fmt"
  | "formatAmount"
  | "handleReprintProduct"
  | "hideSellingPrice"
  | "hiddenColumns"
  | "myAccess"
  | "navigate"
  | "proformaMode"
  | "selectedLocation"
  | "selections"
  | "setDeleteDialogOpen"
  | "setDeleteProduct"
  | "setDeleteQty"
  | "toggleSelection"
  | "updateSelectionPrice"
  | "updateSelectionQty";

function product(overrides: Partial<FactoryBaleProduct> = {}): FactoryBaleProduct {
  return {
    productId: 7,
    articleCode: "SH-1",
    productName: "Shirts",
    category: "Tops",
    categoryId: 10,
    quantity: 10,
    totalWeight: 500,
    totalCost: 80,
    baleCount: 10,
    sellingPrice: "12",
    productionPrice: 8,
    ...overrides,
  };
}

function model(overrides: Partial<Pick<FactoryLocationInventoryModel, UsedFields>> = {}) {
  const fields: Pick<FactoryLocationInventoryModel, UsedFields> = {
    canChangeExistingRecords: true,
    canReprint: true,
    fmt: (n: number | null | undefined) => (n ?? 0).toFixed(1),
    formatAmount: (n) => `$${Number(n ?? 0).toFixed(2)}`,
    handleReprintProduct: vi.fn(async () => undefined),
    hideSellingPrice: false,
    hiddenColumns: new Set<string>(),
    myAccess: {
      fullAccess: true,
      pageKeys: [],
      hasErpAccess: true,
      hasFactoryAccess: true,
      hiddenCostFields: [],
      hideAllCosts: false,
      companyId: 1,
      companyName: "Factory",
    },
    navigate: vi.fn(),
    proformaMode: false,
    selectedLocation: { id: 11, name: "Main", code: "MAIN", city: null, state: null, country: null },
    selections: new Map<number, ProformaSelection>(),
    setDeleteDialogOpen: vi.fn(),
    setDeleteProduct: vi.fn(),
    setDeleteQty: vi.fn(),
    toggleSelection: vi.fn(),
    updateSelectionPrice: vi.fn(),
    updateSelectionQty: vi.fn(),
    ...overrides,
  };
  return fields as FactoryLocationInventoryModel;
}

function renderRows(inventory: FactoryLocationInventoryModel, rows: FactoryBaleProduct[], suffix = "") {
  const renderer = createFactoryLocationProductRowRenderer(inventory, (code, name) => `${name} (${code ?? "-"})`);
  render(
    <table>
      <tbody>{rows.map((row) => renderer.renderProductRow(row, suffix))}</tbody>
    </table>
  );
  return renderer;
}

describe("Location inventory product row", () => {
  it("shows stock, lost bales and values, and links to the product history", async () => {
    const inventory = model();
    renderRows(inventory, [product({ loadingCount: 2, lostCount: 1, lostWeight: 50, isInactive: true })]);
    const row = screen.getByTestId("row-product-7");

    expect(within(row).getByText("Inactive")).toBeInTheDocument();
    expect(within(row).getByText("Tops")).toBeInTheDocument();
    expect(within(row).getByText(/1 lost/)).toHaveTextContent("1 lost8 available");
    expect(within(row).getByTitle("Lost weight: 50.0 KG")).toBeInTheDocument();
    expect(within(row).getByText("50.0")).toBeInTheDocument();
    expect(within(row).getByText("$12.00")).toBeInTheDocument();
    expect(within(row).getByText("$96.00")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("link-product-7"));
    expect(inventory.navigate).toHaveBeenCalledWith("/factory/bale-product-history/7/11");
    await userEvent.click(screen.getByTestId("button-view-details-7"));
    expect(inventory.navigate).toHaveBeenCalledTimes(2);
  });

  it("prints barcodes and opens the remove dialog for the available bales", async () => {
    const inventory = model();
    const prod = product({ availableBaleCount: 6, lostWeight: 100 });
    renderRows(inventory, [prod], "-cat");

    await userEvent.click(screen.getByTestId("button-print-barcodes-cat-7"));
    expect(inventory.handleReprintProduct).toHaveBeenCalledWith(prod);

    await userEvent.click(screen.getByTestId("button-delete-product-cat-7"));
    expect(inventory.setDeleteProduct).toHaveBeenCalledWith({
      ...prod,
      baleCount: 6,
      quantity: 6,
      loadingCount: 0,
      totalWeight: 400,
    });
    expect(inventory.setDeleteQty).toHaveBeenCalledWith(1);
    expect(inventory.setDeleteDialogOpen).toHaveBeenCalledWith(true);
  });

  it("keeps the full weight when no bales were lost", () => {
    const setters = { setDeleteDialogOpen: vi.fn(), setDeleteProduct: vi.fn(), setDeleteQty: vi.fn() };
    openRemoveBalesDialog(setters, product(), 10);
    expect(setters.setDeleteProduct).toHaveBeenCalledWith(expect.objectContaining({ totalWeight: 500 }));
  });

  it("hides stock actions without access, prices when hidden, and handles an empty product", () => {
    renderRows(
      model({
        canChangeExistingRecords: false,
        canReprint: false,
        hideSellingPrice: true,
        hiddenColumns: new Set(["category"]),
        selectedLocation: null,
      }),
      [product({ productId: 9, baleCount: 0, totalWeight: 0, articleCode: "", category: null, sellingPrice: "" })]
    );
    const row = screen.getByTestId("row-product-9");
    expect(within(row).queryByText("Uncategorized")).toBeNull();
    expect(within(row).queryByText(/\$/)).toBeNull();
    expect(screen.queryByTestId("button-print-barcodes-9")).toBeNull();
    expect(screen.queryByTestId("button-delete-product-9")).toBeNull();
    expect(screen.getByTestId("button-view-details-9")).toBeInTheDocument();
  });

  it("labels a product without a category or price", () => {
    renderRows(model({ myAccess: undefined }), [product({ category: null, sellingPrice: "" })]);
    const row = screen.getByTestId("row-product-7");
    expect(within(row).getByText("Uncategorized")).toBeInTheDocument();
    expect(within(row).getAllByText("$0.00")).toHaveLength(2);
    expect(screen.queryByTestId("button-print-barcodes-7")).toBeNull();
  });

  it("selects products and edits quantity and price in proforma mode", async () => {
    const selection: ProformaSelection = {
      productId: 7,
      articleCode: "SH-1",
      productName: "Shirts",
      availableBales: 10,
      totalWeight: 500,
      selectedQty: 3,
      pricePerBale: "12",
    };
    const inventory = model({ proformaMode: true, selections: new Map([[7, selection]]) });
    renderRows(inventory, [product({ lostCount: 2 }), product({ productId: 8, productName: "Pants" })]);

    const selected = screen.getByTestId("row-product-7");
    expect(selected).toHaveClass("bg-primary/5");
    expect(within(selected).queryByText(/lost/)).toBeNull();
    expect(screen.queryByTestId("button-view-details-7")).toBeNull();
    expect(screen.getByTestId("input-qty-7")).toHaveValue("3");
    expect(screen.getByTestId("input-price-7")).toHaveValue("12");
    expect(within(screen.getByTestId("row-product-8")).getAllByText("-")).toHaveLength(2);

    await userEvent.type(screen.getByTestId("input-qty-7"), "5");
    expect(inventory.updateSelectionQty).toHaveBeenCalledWith(7, "35");
    await userEvent.type(screen.getByTestId("input-price-7"), "5");
    expect(inventory.updateSelectionPrice).toHaveBeenCalledWith(7, "125");

    await userEvent.click(screen.getByRole("checkbox", { name: "Pants (SH-1)" }));
    expect(inventory.toggleSelection).toHaveBeenCalledWith(expect.objectContaining({ productId: 8 }));
    await userEvent.click(screen.getByTestId("link-product-8"));
    expect(inventory.navigate).not.toHaveBeenCalled();
  });
});
