import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineLedgerMonthlySummary, parseOfflineLedgerMonthlyRoute } from "@/pages/OfflineLedgerMonthlySummary";

const months = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1,
  monthName: new Date(2026, index, 1).toLocaleString("en", { month: "long" }),
  debit: index + 1,
  credit: index,
  closingBalance: -10 - index,
}));
const read = {
  page: "/ledger-monthly/12",
  label: "/api/reports/ledger-monthly-summary/12?startDate=2026-01-01&endDate=2026-12-31",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify({
    account: { id: 12, code: "CASH", name: "Cash Account" }, openingBalance: -10, months,
    grandTotal: { debit: 78, credit: 66, closingBalance: -22 },
    dateRange: { startDate: "2026-01-01", endDate: "2026-12-31" },
  }),
};

describe("offline ledger monthly summary", () => {
  it("accepts only an exact positive ERP route", () => {
    expect(parseOfflineLedgerMonthlyRoute("/ledger-monthly/12")).toBe(12);
    expect(parseOfflineLedgerMonthlyRoute("/ledger-monthly/0")).toBeNull();
    expect(parseOfflineLedgerMonthlyRoute("/factory/ledger-monthly/12")).toBeNull();
    expect(parseOfflineLedgerMonthlyRoute("/ledger-monthly/12", "year=2026")).toBeNull();
  });
  it("renders one complete saved year", () => {
    render(<OfflineLedgerMonthlySummary companyId={7} reads={[read]} now={20} accountId={12} />);
    expect(screen.getByRole("heading", { name: "Ledger Monthly Summary" })).toBeTruthy();
    expect(screen.getByText(/Cash Account/)).toBeTruthy();
    expect(screen.getByRole("cell", { name: "January" })).toBeTruthy();
    expect(screen.getByText(/no months or other snapshots are combined/i)).toBeTruthy();
  });
  it("fails closed for a partial-year request or incomplete response", () => {
    const partial = { ...read, label: read.label.replace("2026-12-31", "2026-06-30") };
    const incomplete = { ...read, body: JSON.stringify({ ...JSON.parse(read.body), months: months.slice(0, 11) }) };
    const { rerender } = render(<OfflineLedgerMonthlySummary companyId={7} reads={[partial]} now={20} accountId={12} />);
    expect(screen.getByRole("status")).toHaveTextContent("complete full-year summary");
    rerender(<OfflineLedgerMonthlySummary companyId={7} reads={[incomplete]} now={20} accountId={12} />);
    expect(screen.getByRole("status")).toHaveTextContent("complete full-year summary");
  });
});
