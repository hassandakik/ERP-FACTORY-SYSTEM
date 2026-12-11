import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineStockInSalesSummary } from "@/pages/OfflineStockInSalesSummary";

const metrics = {
  openingStockQty: 10,
  stockInQty: 4,
  stockOutQty: 3,
  closingStockQty: 11,
  closingStockValue: 110,
  totalSales: 60,
  costProfit: 20,
};
const read = {
  page: "/stock-in-sales-report",
  label:
    "/api/reports/stock-in-sales?startDate=2026-12-01&endDate=2026-12-31&grouping=monthly&profitFilter=all&locationIds=61",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify({
    rows: [{ ...metrics, periodKey: "2026-12", periodStart: "2026-12-01", periodEnd: "2026-12-31" }],
    summary: metrics,
  }),
};

describe("OfflineStockInSalesSummary", () => {
  it("renders one exact complete saved summary", () => {
    render(<OfflineStockInSalesSummary companyId={7} reads={[read]} now={20} />);
    expect(screen.getByText("2026-12")).toBeInTheDocument();
    expect(screen.getByText(/locations 61/)).toBeInTheDocument();
    expect(screen.getByText(/Captures and periods are not combined/)).toBeInTheDocument();
  });
  it("rejects unsupported query fields", () => {
    render(
      <OfflineStockInSalesSummary companyId={7} reads={[{ ...read, label: `${read.label}&exportAll=true` }]} now={20} />
    );
    expect(screen.getByRole("status")).toHaveTextContent("No complete Stock & Sales summary");
  });
});
