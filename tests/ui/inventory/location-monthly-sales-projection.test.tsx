import { screen, within } from "@testing-library/react";
import LocationMonthlySummary from "@/pages/location-monthly-summary/LocationMonthlySummary";
import { renderPage } from "../pageHarness";

const URL = "/api/locations/:locationId/stock-items/:stockItemId/monthly-summary";

const month = {
  month: 11,
  monthName: "November",
  openingQty: 10,
  openingValue: 700,
  openingRate: 70,
  inwardQty: 0,
  inwardValue: 0,
  inwardRate: 0,
  // Inventory valuation includes a 1-bale, $35 transfer plus two sales at $55 cost.
  outwardQty: 3,
  outwardValue: 145,
  outwardRate: 145 / 3,
  // The displayed sales projection is two bales sold for $280.
  soldQty: 2,
  soldValue: 280,
  soldRate: 140,
  closingQty: 7,
  closingValue: 555,
  closingRate: 555 / 7,
};

function openPage() {
  return renderPage(<LocationMonthlySummary />, {
    route: "/locations/7/stock-items/9/monthly-summary",
    path: "/locations/:locationId/stock-items/:stockItemId/monthly-summary",
    api: (api) =>
      api.get(URL, {
        stockItem: { id: 9, code: "BALE", name: "Bales", uom: "Bales" },
        location: { id: 7, code: "WH", name: "Warehouse" },
        year: 2026,
        monthlyData: [month],
        grandTotal: month,
      }),
  });
}

describe("Location monthly sales projection", () => {
  it("renders and filters true sold quantity, selling price and sales value", async () => {
    const page = openPage();
    const row = await screen.findByTestId("row-month-11");
    expect(row).toHaveTextContent("2");
    expect(row).toHaveTextContent("140.00");
    expect(row).toHaveTextContent("$ 280");
    expect(row).not.toHaveTextContent("48.33");
    expect(screen.getByRole("columnheader", { name: "Sold Qty" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Selling Price" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Sales Value" })).toBeInTheDocument();

    await page.user.click(screen.getByTestId("location-monthly-outwardRate"));
    const picker = await screen.findByRole("dialog", { name: "Stock Out Selling Price column filter" });
    expect(within(picker).getByRole("checkbox", { name: "140" })).toBeInTheDocument();
    expect(within(picker).queryByRole("checkbox", { name: "48.333333333333336" })).toBeNull();
  });
});
