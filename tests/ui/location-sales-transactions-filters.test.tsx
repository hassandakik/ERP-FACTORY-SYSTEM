/**
 * Location sales transactions (ERP sales details dialog): header rules over
 * the complete company-scoped transaction list for the chosen location and
 * period. Amount is never a filter option; the count and totals follow the
 * visible transactions.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LocationSalesTransactions } from "@/pages/analyticslegacy/components/LocationSalesTransactions";
import type { POSTransaction } from "@/pages/analyticslegacy/types";
import { renderPage } from "./pageHarness";

function sale(id: number, customerName: string | null, paymentAccountName: string, quantity: number, amount: number) {
  return {
    id,
    voucherNumber: "S-" + id,
    voucherDate: "2026-12-0" + id,
    createdAt: "2026-12-0" + id + "T10:00:00.000Z",
    description: null,
    customerName,
    cashAccountName: null,
    paymentAccountName,
    totalAmount: amount,
    totalQuantity: quantity,
    itemCount: 1,
    items: [],
  } satisfies POSTransaction;
}

const SALES = [
  sale(1, "Walk-in", "Cash Box", 2, 50),
  sale(2, "Retail Buyer", "Bank Account", 3, 120),
  sale(3, null, "Cash Box", 5, 30),
];

describe("location sales transactions column filters", () => {
  it("filters by payment account without an Amount rule and totals the visible transactions", async () => {
    const page = renderPage(
      <div className="flex flex-col">
        <LocationSalesTransactions
          transactions={SALES}
          scope="test"
          formatAmount={(value) => "$" + value.toFixed(2)}
          formatDisplayDate={(value) => value}
          onOpenDay={() => undefined}
        />
      </div>
    );
    expect(await screen.findByTestId("location-sales-transaction-2")).toBeInTheDocument();
    expect(screen.queryByTestId("location-sales-transactions-desktop-amount")).toBeNull();
    expect(screen.queryByTestId("location-sales-transactions-desktop-totalAmount")).toBeNull();
    const totals = screen.getByTestId("location-sales-transaction-totals");
    expect(within(totals).getByText("$200.00")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("location-sales-transactions-desktop-paymentAccount"));
    const picker = await screen.findByRole("dialog", { name: "Payment Account column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Cash Box" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("location-sales-transaction-2")).toBeNull();
    expect(screen.getByTestId("location-sales-transaction-1")).toBeInTheDocument();
    expect(screen.getByTestId("location-sales-transaction-3")).toBeInTheDocument();
    expect(screen.getByTestId("location-sales-transactions-filtered")).toHaveTextContent(/2.*3/);
    expect(within(totals).getByText("$80.00")).toBeInTheDocument();
    expect(within(totals).getByText("7")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
