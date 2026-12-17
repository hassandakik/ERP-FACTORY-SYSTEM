import { defined } from "@shared/defined";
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
const preparedScope = {
  basisVersion: "opening-stock-atomic-v1",
  companyId: 7,
  locationIds: [61, 62],
  capturedAt: "2026-12-11T12:00:00.000Z",
  revision: "901:901:",
  complete: true,
};
const preparedSummary = {
  ...summary,
  cachedAt: 12,
  body: JSON.stringify({ ...JSON.parse(summary.body), offlineScope: preparedScope }),
};
const preparedDetail = {
  ...detail,
  cachedAt: 12,
  body: JSON.stringify({ ...JSON.parse(detail.body), offlineScope: preparedScope }),
};

describe("offline Opening Stock", () => {
  it("renders one complete all-location quantity summary", () => {
    render(<OfflineOpeningStockSummary companyId={7} reads={[summary]} now={20} />);
    expect(screen.getByRole("heading", { name: "Opening Stock Summary" })).toBeTruthy();
    expect(screen.getByText(/Cloth \(CLOTH\)/)).toBeTruthy();
    expect(screen.getByText(/No groups, filters, or snapshots are combined/i)).toBeTruthy();
  });

  it("renders only the exact saved group detail", () => {
    const route = defined(
      parseOfflineOpeningStockDetailRoute("/opening-stock/91", "name=Cloth"),
      "parseOfflineOpeningStockDetailRoute"
    );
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

  it("labels the exact prepared locations and requires the detail to share the summary revision", () => {
    const route = defined(
      parseOfflineOpeningStockDetailRoute("/opening-stock/91", "name=Cloth"),
      "parseOfflineOpeningStockDetailRoute"
    );
    const { rerender } = render(<OfflineOpeningStockSummary companyId={7} reads={[preparedSummary]} now={20} />);
    expect(screen.getByText(/Locations 61, 62/)).toBeTruthy();

    rerender(
      <OfflineOpeningStockDetail companyId={7} reads={[preparedSummary, preparedDetail]} now={20} route={route} />
    );
    expect(screen.getByText(/Synthetic cloth \(S-41\)/)).toBeTruthy();

    const mismatched = { ...preparedDetail, body: preparedDetail.body.replace("901:901:", "902:902:") };
    rerender(<OfflineOpeningStockDetail companyId={7} reads={[preparedSummary, mismatched]} now={20} route={route} />);
    expect(screen.getByRole("status")).toHaveTextContent(/wasn’t saved/);
  });
});
