import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  OfflineOpeningStockDetail,
  OfflineOpeningStockSummary,
  parseOfflineOpeningStockDetailRoute,
} from "@/pages/OfflineOpeningStock";

const summary = {
  page: "/opening-stock",
  label: "/api/reports/opening-stock-summary",
  variants: [],
  body: JSON.stringify({
    stockGroups: [
      { id: 91, code: "CLOTH", name: "Cloth", itemCount: 2, opening: { quantity: 10 }, closing: { quantity: 8 } },
    ],
    filters: { locationId: null },
  }),
  cachedAt: 10,
  expiresAt: 30,
};
const detail = {
  page: "/opening-stock/91",
  label: "/api/reports/opening-stock-summary/91/items",
  variants: [],
  body: JSON.stringify({
    stockGroup: { id: 91, code: "CLOTH", name: "Cloth" },
    items: [
      { id: 41, code: "S-41", name: "Synthetic cloth", uom: "BL", opening: { quantity: 10 }, closing: { quantity: 8 } },
    ],
  }),
  cachedAt: 11,
  expiresAt: 30,
};

describe("offline Opening Stock", () => {
  it("renders one complete all-location quantity summary", () => {
    render(<OfflineOpeningStockSummary companyId={7} reads={[summary]} now={20} />);
    expect(screen.getByRole("heading", { name: "Opening Stock Summary" })).toBeTruthy();
    expect(screen.getByText(/Cloth \(CLOTH\)/)).toBeTruthy();
    expect(screen.getByText(/No groups, filters, or snapshots are combined/i)).toBeTruthy();
  });

  it("renders only the exact saved group detail", () => {
    const route = parseOfflineOpeningStockDetailRoute("/opening-stock/91", "name=Cloth")!;
    render(<OfflineOpeningStockDetail companyId={7} reads={[detail]} now={20} route={route} />);
    expect(screen.getByText(/Synthetic cloth \(S-41\)/)).toBeTruthy();
    expect(screen.getByText(/Quantity-only/)).toBeTruthy();
  });

  it("rejects another group and unsupported query parameters", () => {
    expect(parseOfflineOpeningStockDetailRoute("/opening-stock/91", "locationId=5")).toBeNull();
    render(
      <OfflineOpeningStockDetail
        companyId={7}
        reads={[detail]}
        now={20}
        route={{ groupId: 92, requestedName: "Other" }}
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent(/wasn’t saved/);
  });
});
