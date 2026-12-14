/**
 * Open-item reconciliation, rental due schedule: column rules over the
 * complete contract schedule. Amounts are never filter options and the
 * contract totals keep the full schedule.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import AccountingOpenItems from "@/pages/accounting-open-items/AccountingOpenItems";
import { renderPage } from "../pageHarness";

const SCHEDULE = {
  currency: "USD",
  items: [
    {
      year: 2026,
      month: 1,
      dueDate: "2026-01-05",
      expectedAmount: "500.00",
      paidAmount: "500.00",
      outstandingAmount: "0.00",
      status: "PAID",
      paymentIds: [1],
    },
    {
      year: 2026,
      month: 2,
      dueDate: "2026-02-05",
      expectedAmount: "500.00",
      paidAmount: "200.00",
      outstandingAmount: "300.00",
      status: "PARTIAL",
      paymentIds: [2],
    },
    {
      year: 2026,
      month: 3,
      dueDate: "2026-03-05",
      expectedAmount: "500.00",
      paidAmount: "0.00",
      outstandingAmount: "500.00",
      status: "UNPAID",
      paymentIds: [],
    },
  ],
  totals: { expected: "1500.00", paidAgainstDue: "700.00", outstanding: "800.00", advanceForOtherMonths: "0.00" },
};

describe("open-item rental schedule column filters", () => {
  it("filters due months by status without changing contract totals or offering amounts", async () => {
    const page = renderPage(<AccountingOpenItems />, {
      role: "Developer",
      route: "/properties/accounting/open-items",
      api: (fake) => fake.get("/api/accounting/open-items/rentals", SCHEDULE),
    });

    await page.user.type(screen.getByLabelText("Rental contract ID"), "12");
    expect(await screen.findByTestId("row-rent-due-2026-01")).toBeInTheDocument();
    expect(screen.queryByTestId("open-items-rental-desktop-expectedAmount")).toBeNull();
    expect(screen.queryByTestId("open-items-rental-desktop-outstandingAmount")).toBeNull();

    await page.user.click(screen.getByTestId("open-items-rental-desktop-status"));
    const picker = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "UNPAID" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply", exact: true }));

    expect(screen.queryByTestId("row-rent-due-2026-01")).toBeNull();
    expect(screen.queryByTestId("row-rent-due-2026-02")).toBeNull();
    expect(screen.getByTestId("row-rent-due-2026-03")).toHaveTextContent("2026-03-05");
    expect(screen.getByTestId("open-items-rental-filtered")).toHaveTextContent("Showing 1 of 3");
    // Contract totals still describe the whole schedule.
    expect(screen.getByText("1500.00 USD")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
