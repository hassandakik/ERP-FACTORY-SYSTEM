import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineClosingStockSummary } from "@/pages/OfflineClosingStockSummary";
describe("offline closing stock report", () => {
  it("uses one capture without rates, values, or a grand total", () => {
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
              locationName: "A",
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
    render(<OfflineClosingStockSummary companyId={7} reads={reads} now={20} />);
    expect(screen.getByText("Cloth")).toBeTruthy();
    expect(screen.getByText(/No other snapshot is combined/)).toBeTruthy();
    expect(screen.queryByRole("cell", { name: /grand total/i })).toBeNull();
  });
});
