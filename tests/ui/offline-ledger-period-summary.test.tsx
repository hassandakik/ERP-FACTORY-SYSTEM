import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineLedgerPeriodSummary, parseOfflineLedgerPeriodRoute } from "@/pages/OfflineLedgerPeriodSummary";

const route = { accountId: 12, year: 2026, month: 12 };
const read = { page: "/ledger-vouchers/12/2026/12", label: "/api/reports/ledger-vouchers/12/2026/12?startDate=2026-12-01&endDate=2026-12-31", variants: [], cachedAt: 10, expiresAt: 100, body: JSON.stringify({ companyId: 7, account: { id: 12, code: "CASH", name: "Cash" }, startDate: "2026-12-01", endDate: "2026-12-31", year: 2026, month: 12, monthName: "December", openingBalance: -10, totals: { debit: 20, credit: 15 }, closingBalance: -15 }) };
describe("offline ledger period summary", () => {
  it("accepts only exact ERP routes", () => { expect(parseOfflineLedgerPeriodRoute(read.page)).toEqual(route); expect(parseOfflineLedgerPeriodRoute("/properties" + read.page)).toBeNull(); expect(parseOfflineLedgerPeriodRoute(read.page, "x=1")).toBeNull(); });
  it("renders totals without voucher rows", () => { render(<OfflineLedgerPeriodSummary companyId={7} reads={[read]} now={20} route={route} />); expect(screen.getByRole("heading", { name: "Ledger Period Summary" })).toBeTruthy(); expect(screen.getByText(/December 2026/)).toBeTruthy(); expect(screen.getByText(/no voucher pages or snapshots are combined/i)).toBeTruthy(); });
  it("fails closed for another company", () => { render(<OfflineLedgerPeriodSummary companyId={8} reads={[read]} now={20} route={route} />); expect(screen.getByRole("status")).toHaveTextContent("exact complete-month summary"); });
});
