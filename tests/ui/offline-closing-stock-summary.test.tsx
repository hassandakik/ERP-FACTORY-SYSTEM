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

  it("opens every page from one complete prepared inventory generation", () => {
    const page = (pageNumber: number, inventoryId: number, revision = "inventory-revision-a") => ({
      page: "/inventory",
      label: `/api/inventory?page=${pageNumber}&pageSize=1`,
      variants: [],
      cachedAt: 10 + pageNumber,
      expiresAt: 100,
      body: JSON.stringify({
        page: pageNumber,
        pageSize: 1,
        total: 2,
        totalPages: 2,
        revision,
        data: [{
          inventoryId,
          locationId: inventoryId,
          locationName: `Warehouse ${inventoryId}`,
          stockItemId: inventoryId,
          stockItemCode: `ITEM-${inventoryId}`,
          stockItemName: `Prepared item ${inventoryId}`,
          stockItemUom: "kg",
          quantity: String(inventoryId),
          stockGroupId: inventoryId,
          stockGroupName: `Prepared group ${inventoryId}`,
          categoryName: null,
        }],
      }),
    });
    render(<OfflineClosingStockSummary companyId={7} reads={[page(1, 1), page(2, 2)]} now={20} />);
    expect(screen.getByText("Prepared group 1")).toBeTruthy();
    expect(screen.getByText("Prepared group 2")).toBeTruthy();
  });

  it("rejects incomplete and mixed-revision prepared inventory generations", () => {
    const read = {
      page: "/inventory",
      label: "/api/inventory?page=1&pageSize=1",
      variants: [],
      cachedAt: 10,
      expiresAt: 100,
      body: JSON.stringify({
        page: 1,
        pageSize: 1,
        total: 2,
        totalPages: 2,
        revision: "inventory-revision-a",
        data: [{ inventoryId: 1, locationId: 1, locationName: "A", stockItemId: 1,
          stockItemCode: "X", stockItemName: "X", stockItemUom: "kg", quantity: "5",
          stockGroupId: 1, stockGroupName: "Incomplete group", categoryName: null }],
      }),
    };
    const incomplete = render(<OfflineClosingStockSummary companyId={7} reads={[read]} now={20} />);
    expect(screen.getByRole("status")).toHaveTextContent(/complete inventory capture wasn.t saved/i);
    expect(screen.queryByText("Incomplete group")).toBeNull();
    incomplete.unmount();

    const secondPage = {
      ...read,
      label: "/api/inventory?page=2&pageSize=1",
      cachedAt: 11,
      body: JSON.stringify({
        page: 2,
        pageSize: 1,
        total: 2,
        totalPages: 2,
        revision: "inventory-revision-b",
        data: [{ inventoryId: 2, locationId: 2, locationName: "B", stockItemId: 2,
          stockItemCode: "Y", stockItemName: "Y", stockItemUom: "kg", quantity: "6",
          stockGroupId: 2, stockGroupName: "Mixed group", categoryName: null }],
      }),
    };
    const mixed = render(<OfflineClosingStockSummary companyId={7} reads={[read, secondPage]} now={20} />);
    expect(mixed.getByRole("status")).toHaveTextContent(/complete inventory capture wasn.t saved/i);
    expect(mixed.queryByText("Mixed group")).toBeNull();
  });
});
