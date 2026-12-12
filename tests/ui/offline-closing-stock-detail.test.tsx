import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineClosingStockDetail, parseOfflineClosingStockDetailRoute } from "@/pages/OfflineClosingStockDetail";

const read = {
  page: "/inventory",
  label: "/api/inventory",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify({
    total: 2,
    data: [
      {
        inventoryId: 1,
        locationId: 1,
        locationName: "A",
        stockItemId: 3,
        stockItemCode: "S-3",
        stockItemName: "Cloth",
        stockItemUom: "kg",
        quantity: "2.5",
        stockGroupId: 4,
        stockGroupName: "Textiles",
        categoryName: "Bales",
      },
      {
        inventoryId: 2,
        locationId: 2,
        locationName: "B",
        stockItemId: 3,
        stockItemCode: "S-3",
        stockItemName: "Cloth",
        stockItemUom: "kg",
        quantity: "1.5",
        stockGroupId: 4,
        stockGroupName: "Textiles",
        categoryName: "Bales",
      },
    ],
  }),
};

describe("offline closing stock detail", () => {
  it("accepts only one exact positive group route", () => {
    expect(parseOfflineClosingStockDetailRoute("/closing-stock/4", "name=Textiles")).toEqual({
      groupId: 4,
      requestedName: "Textiles",
    });
    expect(parseOfflineClosingStockDetailRoute("/closing-stock/0", "")).toBeNull();
    expect(parseOfflineClosingStockDetailRoute("/closing-stock/4", "name=Textiles&extra=1")).toBeNull();
  });

  it("aggregates the exact group from one capture without values", () => {
    render(<OfflineClosingStockDetail companyId={7} reads={[read]} now={20} groupId={4} requestedName="Textiles" />);
    expect(screen.getByRole("heading", { name: "Textiles" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "S-3" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "4" })).toBeTruthy();
    expect(screen.getByText(/Rates, values/)).toBeTruthy();
  });

  it("fails closed when the route name conflicts with the captured group", () => {
    render(<OfflineClosingStockDetail companyId={7} reads={[read]} now={20} groupId={4} requestedName="Other" />);
    expect(screen.getByRole("status")).toHaveTextContent("wasn’t saved with an exact group identifier");
  });
});
