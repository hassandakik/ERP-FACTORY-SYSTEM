/**
 * Ledger vouchers (client/src/pages/ledger-vouchers/LedgerVouchers.tsx): one account's postings
 * for a month, with the opening balance, a running balance per line and the
 * month's totals.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import LedgerVouchers from "@/pages/ledger-vouchers/LedgerVouchers";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { ledgerEntry, ledgerMonth } from "./voucherListFixtures";

const ROUTE = "/ledger-vouchers/31/2026/11";

function openLedger(options: RenderPageOptions = {}) {
  return renderPage(<LedgerVouchers />, {
    route: ROUTE,
    ...options,
    api: (api) => {
      api.get("/api/reports/ledger-vouchers/:accountId/:year/:month", ledgerMonth());
      options.api?.(api);
    },
  });
}

const cellsOf = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim());

describe("Ledger vouchers", () => {
  it("asks for the month's postings for the account in the URL", async () => {
    const page = openLedger();
    expect(await screen.findByText("Ledger: Shop Cash")).toBeInTheDocument();
    const [call] = page.api.callsTo("GET", "/api/reports/ledger-vouchers/:accountId/:year/:month");
    expect(call.path).toBe("/api/reports/ledger-vouchers/31/2026/11");
    expect(Object.fromEntries(call.query)).toEqual({ startDate: "2026-11-01", endDate: "2026-11-30" });
    expect(screen.getByText(/2\s+voucher\(s\)/)).toBeInTheDocument();
  });

  it("runs the balance from the opening balance through each posting", async () => {
    openLedger();
    const sale = await screen.findByTestId("row-voucher-501");
    // 1,000 Cr opening + 500 credit = 1,500 Cr; then 200 debit = 1,300 Cr.
    expect(cellsOf(sale)[5]).toBe("$ 1,500 Cr");
    expect(cellsOf(sale)[4]).toBe("$ 500");
    const rent = screen.getByTestId("row-voucher-502");
    expect(cellsOf(rent)[3]).toBe("$ 200");
    expect(cellsOf(rent)[5]).toBe("$ 1,300 Cr");
    expect(screen.getByText("Current Balance:").closest("tr")).toHaveTextContent("$ 1,300 Cr");
    expect(screen.getByText("Current Total:").closest("tr")).toHaveTextContent(/\$ 200.*\$ 500/);
  });

  it("shows a debit balance as Dr", async () => {
    openLedger({
      api: (api) =>
        api.get(
          "/api/reports/ledger-vouchers/:accountId/:year/:month",
          ledgerMonth({
            openingBalance: 0,
            vouchers: [ledgerEntry(1, { debit: 75, voucherType: "Payment" })],
            totals: { debit: 75, credit: 0 },
            closingBalance: -75,
          })
        ),
    });
    expect(cellsOf(await screen.findByTestId("row-voucher-501"))[5]).toBe("$ 75 Dr");
  });

  it("says when the month has no postings", async () => {
    openLedger({
      api: (api) =>
        api.get(
          "/api/reports/ledger-vouchers/:accountId/:year/:month",
          ledgerMonth({ vouchers: [], totals: { debit: 0, credit: 0 }, closingBalance: 1000 })
        ),
    });
    expect(await screen.findByText("No vouchers found for this period")).toBeInTheDocument();
    expect(screen.getByText("Current Balance:").closest("tr")).toHaveTextContent("$ 1,000 Cr");
  });

  it("offers a retry when the postings cannot load", async () => {
    const page = openLedger({
      api: (api) => api.get("/api/reports/ledger-vouchers/:accountId/:year/:month", respond(500, { message: "down" })),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get("/api/reports/ledger-vouchers/:accountId/:year/:month", ledgerMonth());
    await page.user.click(retry);
    expect(await screen.findByText("Ledger: Shop Cash")).toBeInTheDocument();
  });

  it("opens a posting's voucher in a new tab", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const page = openLedger();
    await page.user.click(await screen.findByTestId("row-voucher-502"));
    expect(window.open).toHaveBeenCalledWith("/voucher-detail/502", "_blank");
    expect(page.writes()).toEqual([]);
  });

  it("refuses a malformed address without asking the server", async () => {
    const page = openLedger({ route: "/ledger-vouchers/abc/2026/11" });
    expect(await screen.findByText("Invalid parameters")).toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", /ledger-vouchers/)).toHaveLength(0));
  });
});
