/**
 * Stock Items bulk and manage actions: delete, assign a category, adjust stock,
 * manage categories and grades, and the Excel exports (only the workbook writer
 * is replaced; the rows it receives are the ones the page built).
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import type { OperationalExcelExportInput } from "@/lib/operationalExcelExport";
import { respond } from "../pageHarness";
import { choose, manage, openStockItems, waitForItems } from "./stockItemsPage";

const excel = vi.hoisted(() => ({
  exportOperationalWorkbook: vi.fn<(input: OperationalExcelExportInput) => Promise<undefined>>(async () => undefined),
}));
vi.mock("@/lib/operationalExcelExport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/operationalExcelExport")>()),
  exportOperationalWorkbook: excel.exportOperationalWorkbook,
}));

beforeEach(() => excel.exportOperationalWorkbook.mockClear());

function lastWorkbook(): OperationalExcelExportInput {
  return defined(excel.exportOperationalWorkbook.mock.lastCall, "...portOperationalWorkbook.mock.lastCall")[0];
}

describe("Stock Items – actions", () => {
  it("deletes the selected items after confirmation", async () => {
    const page = openStockItems({ api: (api) => api.post("/api/stock-items/bulk-delete", { deleted: 2 }) });
    await waitForItems();
    await page.user.click(screen.getByTestId("checkbox-select-all"));
    await page.user.click(screen.getByTestId("button-delete-selected"));
    await page.user.click(await screen.findByTestId("button-confirm-delete"));
    await waitFor(() => expect(page.sent("POST", "/api/stock-items/bulk-delete")).toEqual([{ ids: [1, 2] }]));
    expect(await screen.findAllByText("Stock items deleted successfully")).not.toHaveLength(0);
  });

  it("assigns a category to the selected items", async () => {
    const page = openStockItems({ api: (api) => api.post("/api/stock-items/bulk-assign-category", { updated: 1 }) });
    await waitForItems();
    await page.user.click(screen.getByTestId("checkbox-2"));
    await page.user.click(screen.getByTestId("button-assign-category"));
    const dialog = await screen.findByTestId("dialog-assign-category");
    expect(within(dialog).getByTestId("button-confirm-assign-category")).toBeDisabled();
    await choose(page, "Category", "Winter");
    await page.user.click(within(dialog).getByTestId("button-confirm-assign-category"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/stock-items/bulk-assign-category")).toEqual([{ ids: [2], categoryId: 4 }])
    );
  });

  it("adjusts stock at a location with the exact request", async () => {
    const page = openStockItems({
      api: (api) => {
        api.post("/api/inventory/quick-adjust", { ok: true });
      },
    });
    await waitForItems();
    await manage(page, "menu-adjust-stock");
    await screen.findByTestId("dialog-adjust-stock");
    await choose(page, "Stock Item", "B1 - Banana");
    await choose(page, "Location", "WH - Warehouse");
    await page.user.click(screen.getByTestId("button-adjust-subtract"));
    await page.user.type(screen.getByTestId("input-adjust-quantity"), "2.5");
    await page.user.click(screen.getByTestId("button-adjust-confirm"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/inventory/quick-adjust")).toEqual([
        { stockItemId: 2, locationId: 5, quantity: 2.5, type: "subtract" },
      ])
    );
    expect(await screen.findAllByText("Stock adjusted successfully")).not.toHaveLength(0);
  });

  it("refuses an adjustment with missing fields", async () => {
    const page = openStockItems();
    await waitForItems();
    await manage(page, "menu-adjust-stock");
    await page.user.click(await screen.findByTestId("button-adjust-confirm"));
    expect(await screen.findAllByText("Please fill in all fields")).not.toHaveLength(0);
    expect(page.writes()).toEqual([]);
  });

  it("adds, renames and deletes categories", async () => {
    const page = openStockItems({
      confirmHost: true,
      api: (api) => {
        api.post("/api/stock-categories", { id: 7, name: "Autumn", active: true });
        api.patch("/api/stock-categories/:id", { id: 3, name: "Hot", active: true });
        api.delete("/api/stock-categories/:id", respond(204));
      },
    });
    await waitForItems();
    await manage(page, "menu-manage-categories");
    await page.user.type(await screen.findByTestId("input-new-category"), "  Autumn {Enter}");
    await waitFor(() => expect(page.sent("POST", "/api/stock-categories")).toEqual([{ name: "Autumn" }]));

    await page.user.click(screen.getByTestId("button-edit-category-3"));
    const edit = screen.getByTestId("input-edit-category-3");
    await page.user.clear(edit);
    await page.user.type(edit, "Hot");
    await page.user.click(screen.getByTestId("button-save-category-3"));
    await waitFor(() => expect(page.sent("PATCH", "/api/stock-categories/3")).toEqual([{ name: "Hot" }]));

    await page.user.click(screen.getByTestId("button-delete-category-4"));
    expect(page.api.callsTo("DELETE", "/api/stock-categories/4")).toHaveLength(0);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    await waitFor(() => expect(page.api.callsTo("DELETE", "/api/stock-categories/4")).toHaveLength(1));
  });

  it("adds, renames and deletes grades", async () => {
    const page = openStockItems({
      confirmHost: true,
      api: (api) => {
        api.post("/api/stock-grades", { id: 8, name: "Grade B", active: true });
        api.patch("/api/stock-grades/:id", { id: 2, name: "Premium", active: true });
        api.delete("/api/stock-grades/:id", respond(409, { message: "Grade is in use" }));
      },
    });
    await waitForItems();
    await manage(page, "menu-manage-grades");
    expect(await screen.findByTestId("button-add-grade")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-new-grade"), "Grade B");
    await page.user.click(screen.getByTestId("button-add-grade"));
    await waitFor(() => expect(page.sent("POST", "/api/stock-grades")).toEqual([{ name: "Grade B" }]));

    await page.user.click(screen.getByTestId("button-edit-grade-2"));
    const edit = screen.getByTestId("input-edit-grade-2");
    await page.user.clear(edit);
    await page.user.type(edit, "Premium{Enter}");
    await waitFor(() => expect(page.sent("PATCH", "/api/stock-grades/2")).toEqual([{ name: "Premium" }]));

    await page.user.click(screen.getByTestId("button-delete-grade-2"));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findAllByText(/Grade is in use/)).not.toHaveLength(0);
  });

  it("exports every matching item with prices, costs and aliases", async () => {
    const page = openStockItems({
      api: (api) => {
        api.get("/api/stock-item-location-prices/all", [
          { stockItemId: 1, locationId: 5, locationName: "Warehouse", sellingPrice: "14" },
        ]);
        api.get("/api/stock-items/cost-dubai", [{ stockItemId: 1, costDubai: "9.5", costDubaiCurrency: "USD" }]);
      },
    });
    await waitForItems();
    await manage(page, "menu-export");

    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    const workbook = lastWorkbook();
    expect(workbook.title).toBe("Stock Items");
    expect(
      workbook.sheets[0].rows.map((row) => [row.code, row.stockGroup, row.grade, row.category, row.active])
    ).toEqual([
      ["A1", "Fruit", "Grade A", "Summer", "Yes"],
      ["B1", "— No Group —", "", "", "No"],
    ]);
    expect(workbook.sheets[0].rows[0]).toMatchObject({
      aliasCodes: "OLD-A",
      defaultSellingPrice: "12.5",
      pricesByLocation: { 5: "14" },
    });
    const exportRequest = page.api.callsTo("GET", "/api/stock-items").at(-1);
    expect(exportRequest?.query.get("pageSize")).toBe("250");
  });

  it("explains a failed export", async () => {
    const page = openStockItems({
      api: (api) => api.get("/api/stock-item-location-prices/all", respond(500, { message: "down" })),
    });
    await waitForItems();
    await manage(page, "menu-export");
    expect(await screen.findAllByText("Failed to fetch stock item pricing or aliases")).not.toHaveLength(0);
    expect(excel.exportOperationalWorkbook).not.toHaveBeenCalled();
  });

  it("exports each item's last sales with a blank row between items", async () => {
    const page = openStockItems({
      api: (api) =>
        api.get("/api/stock-items/last-sales-export", [
          {
            stockItemId: 1,
            itemCode: "A1",
            itemName: "Apple",
            voucherNumber: "S-1",
            voucherDate: "",
            locationName: "WH",
            quantity: "1500",
            rate: "2",
            amount: "3000",
            rn: 1,
          },
          {
            stockItemId: 2,
            itemCode: "B1",
            itemName: "Banana",
            voucherNumber: "",
            voucherDate: "",
            locationName: "",
            quantity: "",
            rate: "",
            amount: "",
            rn: 1,
          },
        ]),
    });
    await waitForItems();
    await manage(page, "menu-export-sales-history");
    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    expect(lastWorkbook().sheets[0].rows).toEqual([
      {
        "Item Code": "A1",
        "Item Name": "Apple",
        "Sale #": "1",
        "Voucher No.": "S-1",
        Date: "",
        Location: "WH",
        Qty: "1,500",
        Rate: "2.00",
        Amount: "3,000.00",
      },
      {},
      {
        "Item Code": "B1",
        "Item Name": "Banana",
        "Sale #": "1",
        "Voucher No.": "",
        Date: "",
        Location: "",
        Qty: "",
        Rate: "",
        Amount: "",
      },
    ]);
  });

  it("says when there is no sales history to export", async () => {
    const page = openStockItems({ api: (api) => api.get("/api/stock-items/last-sales-export", []) });
    await waitForItems();
    await manage(page, "menu-export-sales-history");
    expect(await screen.findAllByText("No sales history found for any item.")).not.toHaveLength(0);
    expect(excel.exportOperationalWorkbook).not.toHaveBeenCalled();
  });
});
