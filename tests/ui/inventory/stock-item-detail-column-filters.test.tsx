/**
 * Stock Query item detail header filters: Purchases, Sales and Current
 * Inventory Locations filter their complete loaded rows after the period and
 * location toolbar. Toolbar totals and the Excel export keep the full scope,
 * and cost columns (purchase Rate, location Avg Rate/Total Value) have no
 * value picker.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import StockItemDetail from "@/pages/StockItemDetail";
import * as operationalExcelExport from "@/lib/operationalExcelExport";
import { renderPage } from "../pageHarness";

const purchase = (
  poNumber: string,
  containerNumber: string | null,
  supplierName: string,
  quantity: string,
  rate: string
) => ({
  poNumber,
  poDate: "2026-10-01",
  supplierName,
  containerNumber,
  quantity,
  rate,
  amount: String(Number(quantity) * Number(rate)),
});
const sale = (
  voucherNumber: string,
  saleDate: string,
  locationName: string,
  quantity: string,
  sellingPrice: string
) => ({
  voucherNumber,
  saleDate,
  locationName,
  quantity,
  sellingPrice,
  totalSales: String(Number(quantity) * Number(sellingPrice)),
  voucherId: undefined,
  posStation: null,
});

const DETAILS = {
  purchases: [
    purchase("PO-1", "CONT-1", "Atlas", "10", "2.5"),
    purchase("PO-2", null, "Beta", "5.5", "3"),
    purchase("PO-3", "CONT-3", "Atlas", "1.25", "4"),
  ],
  sales: [
    sale("S-1", "2026-11-04", "Warehouse", "3", "5"),
    sale("S-2", "2026-11-05", "Shop", "2", "6"),
    sale("S-3", "2026-11-06", "Shop", "-1", "6"),
  ],
  inventoryLocations: [
    {
      locationId: 1,
      locationName: "Warehouse",
      locationCode: "WH",
      quantity: "7",
      averageRate: "2.5",
      totalValue: "17.5",
    },
    { locationId: 2, locationName: "Shop", locationCode: "SH", quantity: "4", averageRate: "3", totalValue: "12" },
  ],
};

// Spy on the workbook writer (no module mock): the export still builds its sheets.
const excel = { exportOperationalWorkbook: vi.spyOn(operationalExcelExport, "exportOperationalWorkbook") };
beforeEach(() => excel.exportOperationalWorkbook.mockImplementation(async () => []));

function openDetail(route = "/stock-query/11") {
  return renderPage(<StockItemDetail />, {
    route,
    api: (api) => {
      api.get("/api/stock-items/light", [
        { id: 11, code: "A1", name: "Apple", uom: "BL", stockGroupId: 1, active: true },
      ]);
      api.get("/api/stock-items/:id/details", DETAILS);
    },
  });
}
type Page = ReturnType<typeof openDetail>;

async function keepOnly(page: Page, testId: string, label: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: `${label} column filter` });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

async function condition(page: Page, testId: string, label: string, operator: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: `${label} column filter` });
  await page.user.click(within(picker).getByText("Filter by condition"));
  await page.user.selectOptions(within(picker).getByLabelText("Condition operator"), operator);
  await page.user.type(within(picker).getByLabelText("Condition value"), value);
  await page.user.click(within(picker).getByRole("button", { name: "Apply condition" }));
}

const rows = (testId: string) => screen.queryAllByTestId(testId).map((row) => row.textContent);

describe("Stock item detail column filters", () => {
  it("filters Sales by location while the toolbar total and export keep every sale", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");
    expect(screen.getByTestId("stock-detail-sales-mobile-filters")).toBeInTheDocument();

    await keepOnly(page, "stock-detail-sales-desktop-location", "Location", "Shop");
    await waitFor(() => expect(rows("row-stock-detail-sale")).toHaveLength(2));
    expect(screen.getByTestId("stock-detail-sales-filtered")).toHaveTextContent("Showing 2 of 3");
    // Shown subtotal (signed quantities) is labelled separately from the unchanged total.
    expect(screen.getByTestId("stock-detail-sales-shown-total")).toHaveTextContent("Shown1$ 6");
    const salesTable = screen.getByTestId("stock-detail-sales-shown-total").closest("table") as HTMLElement;
    expect(within(salesTable).getAllByRole("row").at(-1)?.textContent).toBe("Total4$ 21");

    await page.user.click(screen.getByTestId("button-export-menu"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalled());
    const [workbook] = defined(
      excel.exportOperationalWorkbook.mock.lastCall,
      "...portOperationalWorkbook.mock.lastCall"
    );
    expect(workbook.sheets.find((sheet) => sheet.name === "Sales")?.rows).toHaveLength(3);

    await page.user.click(within(screen.getByTestId("stock-detail-sales-filtered")).getByRole("button"));
    await waitFor(() => expect(rows("row-stock-detail-sale")).toHaveLength(3));
  });

  it("applies numeric and date conditions and sorts by exact values", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");

    await condition(page, "stock-detail-purchases-desktop-quantity", "Qty", "gte", "5");
    await waitFor(() => expect(rows("row-stock-detail-purchase")).toHaveLength(2));
    expect(rows("row-stock-detail-purchase").join()).not.toContain("CONT-3");
    expect(screen.getByTestId("stock-detail-purchases-shown-total")).toHaveTextContent("Shown15.5$ 41.50");

    await condition(page, "stock-detail-sales-desktop-date", "Date", "gte", "2026-11-05");
    await waitFor(() => expect(rows("row-stock-detail-sale")).toHaveLength(2));

    await page.user.click(screen.getByTestId("stock-detail-locations-desktop-quantity"));
    const picker = await screen.findByRole("dialog", { name: "Quantity column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Smallest first" }));
    await waitFor(() => expect(rows("row-stock-detail-location")[0]).toContain("Shop"));
  });

  it("offers no picker on cost columns and resets header rules when the toolbar scope changes", async () => {
    const page = openDetail();
    await screen.findByText("CONT-1");
    expect(screen.queryByTestId("stock-detail-purchases-desktop-rate")).toBeNull();
    expect(screen.queryByTestId("stock-detail-locations-desktop-averageRate")).toBeNull();
    expect(screen.queryByTestId("stock-detail-locations-desktop-totalValue")).toBeNull();

    await keepOnly(page, "stock-detail-locations-desktop-location", "Location", "Warehouse");
    await waitFor(() => expect(rows("row-stock-detail-location")).toHaveLength(1));

    await page.user.click(screen.getByTestId("button-location-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Shop" }));
    await waitFor(() => expect(rows("row-stock-detail-location")).toEqual([expect.stringContaining("Shop")]));
    expect(screen.queryByTestId("stock-detail-locations-filtered")).toBeNull();
  });
});

it.each(["/stock-query/11", "/properties/stock-query/11"])("shows each filter heading once on %s", async (route) => {
  openDetail(route);
  for (const [section, field, label] of [
    ["purchases", "container", "Container"],
    ["purchases", "quantity", "Qty"],
    ["sales", "date", "Date"],
    ["sales", "location", "Location"],
    ["sales", "quantity", "Qty"],
    ["sales", "rate", "Rate"],
    ["locations", "location", "Location"],
    ["locations", "quantity", "Quantity"],
  ]) {
    const button = await screen.findByTestId(`stock-detail-${section}-desktop-${field}`);
    expect(button.closest("th")?.textContent?.trim()).toBe(label);
    expect(button).toHaveAccessibleName(`Filter ${label}`);
    expect(screen.getByTestId(`stock-detail-${section}-mobile-${field}`)).toHaveTextContent(label);
  }
});
