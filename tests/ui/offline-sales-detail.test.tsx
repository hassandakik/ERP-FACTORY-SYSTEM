import { render, screen } from "@testing-library/react";
import { OfflineSalesDetail } from "@/pages/OfflineSalesDetail";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";

const read = {
  page: "/sales-report/detail?startDate=2026-12-01&endDate=2026-12-11",
  label:
    "/api/reports/stock-in-sales/detail?startDate=2026-12-01&endDate=2026-12-11&stockInPage=2&stockOutPage=1&limit=25",
  cachedAt: 900,
  expiresAt: 2000,
  variants: [],
  body: JSON.stringify({
    stockIn: {
      rows: [{ activityDate: "2026-12-02", locationName: "A", stockItemName: "Cloth", quantity: 2, totalValue: 20 }],
      page: 2,
      totalPages: 3,
    },
    stockOut: {
      rows: [{ activityDate: "2026-12-10", locationName: "B", stockItemName: "Cloth", quantity: 1, totalValue: 15 }],
      page: 1,
      totalPages: 2,
    },
  }),
} satisfies SavedStockQueryRead;

it("renders one exact bounded independent capture without reconciling it", () => {
  render(
    <OfflineSalesDetail companyId={7} reads={[read]} now={1000} query="?startDate=2026-12-01&endDate=2026-12-11" />
  );
  expect(screen.getByText(/Stock in page 2 of 3; sales page 1 of 2/)).toBeInTheDocument();
  expect(screen.getByText(/not reconciled/)).toBeInTheDocument();
  expect(screen.getByText(/independent capture/)).toBeInTheDocument();
});

it("rejects export-all captures", () => {
  render(
    <OfflineSalesDetail
      companyId={7}
      reads={[{ ...read, label: `${read.label}&exportAll=true` }]}
      now={1000}
      query="?startDate=2026-12-01&endDate=2026-12-11"
    />
  );
  expect(screen.getByRole("status")).toHaveTextContent("No exact bounded detail page");
});
