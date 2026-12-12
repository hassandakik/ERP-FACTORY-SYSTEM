import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineItemMarketAnalysis } from "@/pages/OfflineItemMarketAnalysis";

const row = {
  companyId: 7,
  code: "A",
  name: "Alpha",
  stockGroupName: "G",
  importedQty: 10,
  soldQty: 4,
  revenue: 80,
  profit: 20,
  marginPct: 25,
  marketStatus: "strong",
};
const read = {
  page: "/item-market-analysis",
  label: "/api/reports/item-market-analysis?companyIds=7",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify({ rows: [row], companySummaries: [{ companyId: 7 }] }),
};

describe("OfflineItemMarketAnalysis", () => {
  it("renders the exact active-company capture", () => {
    render(<OfflineItemMarketAnalysis companyId={7} reads={[read]} now={20} />);
    expect(screen.getByText(/Alpha/)).toBeInTheDocument();
    expect(screen.getByText(/Companies, filters, and captures are not combined/)).toBeInTheDocument();
  });
  it("rejects a capture scoped to another company", () => {
    render(
      <OfflineItemMarketAnalysis
        companyId={7}
        reads={[{ ...read, label: "/api/reports/item-market-analysis?companyIds=8" }]}
        now={20}
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent("No exact active-company");
  });
});
