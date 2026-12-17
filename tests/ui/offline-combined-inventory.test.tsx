import { render, screen } from "@testing-library/react";
import { OfflineCombinedInventory } from "@/pages/OfflineCombinedInventory";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";

const read = {
  page: "/inventory",
  label: "/api/offline-reports/combined-inventory",
  cachedAt: 900,
  expiresAt: 2000,
  variants: [],
  body: JSON.stringify({
    basisVersion: "combined-inventory-atomic-v1",
    companyId: 7,
    locationIds: [61],
    capturedAt: "2026-12-11T00:00:00Z",
    complete: true,
    rows: [
      {
        stockItemId: 4,
        stockItemCode: "A",
        stockItemName: "Alpha",
        stockGroupName: "Group",
        inHandQty: 7,
        otwQty: 5,
        totalQty: 12,
      },
    ],
  }),
} satisfies SavedStockQueryRead;

it("renders one complete atomic quantity capture", () => {
  render(<OfflineCombinedInventory companyId={7} reads={[read]} now={1000} />);
  expect(screen.getByText("Alpha")).toBeInTheDocument();
  expect(screen.getByText(/No financial totals or independently saved pages/)).toBeInTheDocument();
});

it("rejects another company or incomplete response", () => {
  render(<OfflineCombinedInventory companyId={8} reads={[read]} now={1000} />);
  expect(screen.getByRole("status")).toHaveTextContent("No complete Combined Inventory");
});
