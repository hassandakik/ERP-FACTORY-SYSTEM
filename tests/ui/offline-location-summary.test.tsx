import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineLocationStockSummary } from "@/pages/OfflineLocationStockSummary";
describe("offline location summary", () => {
  it("uses one inventory capture without monetary fields", () => {
    const reads = [
      {
        page: "/inventory",
        label: "/api/inventory",
        variants: [],
        cachedAt: 10,
        expiresAt: 100,
        body: JSON.stringify({
          total: 1,
          data: [
            {
              inventoryId: 1,
              locationId: 1,
              locationName: "Lusaka Warehouse",
              stockItemId: 1,
              stockItemCode: "X",
              stockItemName: "X",
              stockItemUom: "kg",
              quantity: "5",
              stockGroupName: "Cloth",
              categoryName: null,
            },
          ],
        }),
      },
    ];
    render(<OfflineLocationStockSummary companyId={7} reads={reads} now={20} />);
    expect(screen.getByText("Lusaka Warehouse")).toBeTruthy();
    expect(screen.getByText(/No other snapshot is combined/)).toBeTruthy();
    expect(screen.queryByText(/value/i)).not.toBeNull();
  });
});
