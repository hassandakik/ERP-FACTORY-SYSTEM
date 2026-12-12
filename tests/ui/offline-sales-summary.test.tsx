import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";

const read = { page: "/sales-report", label: "/api/sales-report/summary?startDate=2026-12-01&endDate=2026-12-31&grouping=daily&mergeView=false&profitFilter=all", variants: [], cachedAt: 10, expiresAt: 100, body: JSON.stringify({ groups: [{ dateKey: "2026-12-11", displayDate: "2026-12-11", totalSales: 100, totalCost: 70, costProfit: 30, itemCount: 2, totalQty: 3, isCreditSale: false, hasMixedSales: false }], totals: { itemCount: 2, totalQty: 3, totalSales: 100, totalCost: 70, totalConfiguredCost: 75, costProfit: 30, configuredProfit: 25 } }) };
const preparedRead = {
  ...read,
  label: "/api/offline-reports/sales-summary?startDate=2026-12-01&endDate=2026-12-11&grouping=monthly&mergeView=false&profitFilter=positive&search=fabric&locationIds=61&stockGroupIds=4",
  cachedAt: 11,
  body: JSON.stringify({
    basisVersion: "sales-summary-exact-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true,
    scope: { startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", mergeView: false, profitFilter: "positive", search: "fabric", locationIds: [61], stockGroupIds: [4] },
    groups: [{ dateKey: "2026-12", displayDate: "December 2026", totalSales: 144, totalCost: 100, costProfit: 44, itemCount: 3, totalQty: 4, isCreditSale: false, hasMixedSales: false }],
    totals: { itemCount: 3, totalQty: 4, totalSales: 144, totalCost: 100, totalConfiguredCost: 100, costProfit: 44, configuredProfit: 44 },
  }),
};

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
  it("renders the exact prepared endpoint only for its bound company and filters", () => {
    const { rerender } = render(<OfflineSalesSummary companyId={7} reads={[preparedRead]} now={20} />);
    expect(screen.getByText(/2026-12-01 to 2026-12-11/)).toBeTruthy();
    expect(screen.getByRole("cell", { name: "144.00" })).toBeTruthy();

    rerender(<OfflineSalesSummary companyId={8} reads={[preparedRead]} now={20} />);
    expect(screen.getByRole("status")).toHaveTextContent("exact aggregate Sales Report");
  });
  it("rejects a prepared response whose body scope does not match its saved URL", () => {
    const mismatched = { ...preparedRead, body: preparedRead.body.replace('"profitFilter":"positive"', '"profitFilter":"negative"') };
    render(<OfflineSalesSummary companyId={7} reads={[mismatched]} now={20} />);
    expect(screen.getByRole("status")).toHaveTextContent("exact aggregate Sales Report");
  });
});
