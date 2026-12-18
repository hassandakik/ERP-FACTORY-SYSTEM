import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  OfflineLocationStockMovements,
  parseOfflineLocationStockMovementRoute,
} from "@/pages/OfflineLocationStockMovements";

const route = { locationId: 61, stockItemId: 41, year: 2026, month: 12 };
const read = {
  page: "/locations/61/stock-items/41/vouchers/2026/12",
  label: "/api/locations/61/stock-items/41/vouchers/2026/12?startDate=2026-12-01&endDate=2026-12-31",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify({
    stockItem: { id: 41, code: "S-41", name: "Cloth", uom: "kg" },
    location: { id: 61, code: "WH", name: "Warehouse" },
    year: 2026,
    month: 12,
    monthName: "December",
    transactions: [{ date: "2026-12-11", vchType: "Sale", inwardQty: 0, outwardQty: 2, closingQty: 8 }],
    totals: { inwardQty: 0, outwardQty: 2, closingQty: 8 },
  }),
};

describe("offline location stock movements", () => {
  it("accepts only exact positive route dimensions", () => {
    expect(parseOfflineLocationStockMovementRoute(read.page)).toEqual(route);
    expect(parseOfflineLocationStockMovementRoute("/locations/0/stock-items/41/vouchers/2026/12")).toBeNull();
    expect(parseOfflineLocationStockMovementRoute("/locations/61/stock-items/41/vouchers/2026/13")).toBeNull();
    expect(parseOfflineLocationStockMovementRoute(read.page, "extra=1")).toBeNull();
  });

  it("renders the exact saved month without financial fields", () => {
    render(<OfflineLocationStockMovements companyId={7} reads={[read]} now={20} route={route} />);
    expect(screen.getByRole("heading", { name: "Location Stock Movements" })).toBeTruthy();
    expect(screen.getByText(/December 2026/)).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Sale" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "8" })).toBeTruthy();
    expect(screen.getByText(/Rates, values, references/)).toBeTruthy();
  });

  it("fails closed when the saved filter is not the route's full month", () => {
    const mismatched = { ...read, label: read.label.replace("2026-12-31", "2026-12-30") };
    render(<OfflineLocationStockMovements companyId={7} reads={[mismatched]} now={20} route={route} />);
    expect(screen.getByRole("status")).toHaveTextContent("exact item, location, and month wasn’t saved");
  });
});
