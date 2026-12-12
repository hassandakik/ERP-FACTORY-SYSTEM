import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflinePosPriceList } from "@/pages/OfflinePosPriceList";

const read = {
  page: "/sales-tools?tab=pricelist",
  label: "/api/pos/price-list?locationId=7&fromDate=2026-12-01&toDate=2026-12-11",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify([
    { stockItemId: 1, code: "A1", name: "Alpha", stockGroupName: "Group", sellingPrice: "12.50", quantity: "4" },
  ]),
};

describe("OfflinePosPriceList", () => {
  it("renders an exact saved location without combining captures", () => {
    render(<OfflinePosPriceList companyId={3} reads={[read]} now={20} />);
    expect(screen.getByText("Location 7")).toBeInTheDocument();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText(/Captures are not combined/)).toBeInTheDocument();
  });
  it("rejects an all-location capture", () => {
    render(
      <OfflinePosPriceList companyId={3} reads={[{ ...read, label: "/api/pos/price-list?locationId=all" }]} now={20} />
    );
    expect(screen.getByRole("status")).toHaveTextContent("No authorized location price list");
  });
});
