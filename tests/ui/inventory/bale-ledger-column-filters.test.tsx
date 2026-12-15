/**
 * Bale Production Ledger sections: Category, Product, Bales and Weight rules
 * hide product rows only. Category and section subtotals and the workbook keep
 * every row, and Factory sell values have no value picker.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import BaleLedger from "@/pages/bale-ledger/BaleLedger";
import * as operationalExcelExport from "@/lib/operationalExcelExport";
import { renderPage } from "../pageHarness";

// Spy on the workbook writer (no module mock): the export still builds its sheets.
const excel = { exportOperationalWorkbook: vi.spyOn(operationalExcelExport, "exportOperationalWorkbook") };
beforeEach(() => excel.exportOperationalWorkbook.mockImplementation(async () => []));

const row = (
  productId: number,
  productName: string,
  categoryName: string,
  baleCount: number,
  totalWeightKg: number
) => ({
  productId,
  productName,
  articleCode: `A${productId}`,
  categoryName,
  baleCount,
  totalWeightKg,
  totalCost: baleCount * 10,
});
const total = (baleCount: number, totalWeightKg: number) => ({ baleCount, totalWeightKg, totalCost: baleCount * 10 });
const LEDGER = {
  currentStock: [row(1, "Shirts", "Cream", 4, 200), row(2, "Jeans", "Cream", 9, 450), row(3, "Shoes", "Mixed", 2, 80)],
  wasteStock: [],
  sold: [],
  wasteDispatched: [],
  pendingLoading: [],
  totals: {
    currentStock: total(15, 730),
    wasteStock: total(0, 0),
    sold: total(0, 0),
    wasteDispatched: total(0, 0),
    pendingLoading: total(0, 0),
    grand: total(15, 730),
  },
};

function openLedger() {
  return renderPage(<BaleLedger />, {
    route: "/bale-ledger",
    api: (api) => api.get("/api/factory/bale-ledger", LEDGER),
  });
}
type Page = ReturnType<typeof openLedger>;

async function showCurrentStock(page: Page) {
  const toggle = await screen.findByTestId("section-toggle-current-stock-—-in-hand");
  if (!screen.queryByTestId("bale-ledger-currentStock-filters")) await page.user.click(toggle);
  await screen.findByTestId("bale-ledger-currentStock-filters");
}
async function picker(page: Page, field: string, label: string) {
  await page.user.click(screen.getByTestId(`bale-ledger-currentStock-desktop-${field}`));
  return screen.findByRole("dialog", { name: `${label} column filter` });
}
const productRows = () => screen.queryAllByTestId(/^row-product-/).map((element) => element.dataset.testid);

describe("Bale ledger column filters", () => {
  it("hides product rows while category and section subtotals keep every bale", async () => {
    const page = openLedger();
    await showCurrentStock(page);
    expect(screen.queryByTestId("bale-ledger-currentStock-desktop-totalCost")).toBeNull();

    const dialog = await picker(page, "product", "Product");
    await page.user.click(within(dialog).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(dialog).findByRole("checkbox", { name: "Shirts" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(productRows()).toEqual(["row-product-1"]));
    expect(screen.getByTestId("bale-ledger-currentStock-filtered")).toHaveTextContent("Showing 1 of 3");
    // The Cream category still totals both of its products; Mixed has no visible product.
    expect(screen.getByText("Cream").parentElement).toHaveTextContent("13 bales");
    expect(screen.queryByText("Mixed")).toBeNull();
    expect(screen.getByText("Subtotal").closest("tr")).toHaveTextContent("15");

    excel.exportOperationalWorkbook.mockClear();
    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalled());
    const [workbook] = defined(
      excel.exportOperationalWorkbook.mock.lastCall,
      "...portOperationalWorkbook.mock.lastCall"
    );
    expect(workbook.sheets[0].rows).toHaveLength(3);
  });

  it("sorts products by bale count within each category", async () => {
    const page = openLedger();
    await showCurrentStock(page);
    const dialog = await picker(page, "bales", "Bales");
    await page.user.click(within(dialog).getByRole("button", { name: "Largest first" }));
    await waitFor(() => expect(productRows()).toEqual(["row-product-2", "row-product-1", "row-product-3"]));
  });
});
