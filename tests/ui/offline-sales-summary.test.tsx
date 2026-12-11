import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";

const read = { page: "/sales-report", label: "/api/sales-report/summary?startDate=2026-12-01&endDate=2026-12-31&grouping=daily&mergeView=false&profitFilter=all", variants: [], cachedAt: 10, expiresAt: 100, body: JSON.stringify({ groups: [{ dateKey: "2026-12-11", displayDate: "2026-12-11", totalSales: 100, totalCost: 70, costProfit: 30, itemCount: 2, totalQty: 3, isCreditSale: false, hasMixedSales: false }], totals: { itemCount: 2, totalQty: 3, totalSales: 100, totalCost: 70, totalConfiguredCost: 75, costProfit: 30, configuredProfit: 25 } }) };

describe("offline sales summary", () => {
  it("renders one exact aggregate response", () => {
    render(<OfflineSalesSummary companyId={7} reads={[read]} now={20} />);
    expect(screen.getByRole("heading", { name: "Sales Report" })).toBeTruthy();
    expect(screen.getByText(/2026-12-01 to 2026-12-31/)).toBeTruthy();
    expect(screen.getByRole("cell", { name: "100.00" })).toBeTruthy();
    expect(screen.getByText(/no dates, filters, pages, or snapshots are combined/i)).toBeTruthy();
  });
  it("fails closed for a changed or unbounded representation", () => {
    const invalid = { ...read, label: "/api/sales-report/summary?grouping=daily&mergeView=false&profitFilter=all" };
    render(<OfflineSalesSummary companyId={7} reads={[invalid]} now={20} />);
    expect(screen.getByRole("status")).toHaveTextContent("exact aggregate Sales Report");
  });
});
