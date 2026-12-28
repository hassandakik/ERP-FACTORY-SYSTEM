/**
 * Open-item reconciliation, rental due schedule: column rules over the
 * complete contract schedule. Amounts are never filter options and the
 * contract totals keep the full schedule.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import AccountingOpenItems from "@/pages/accounting-open-items/AccountingOpenItems";
import { renderPage, respond } from "../pageHarness";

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

const CONTRACT = {
  id: 12,
  locationGroup: "Market",
  unitNumber: "S-04",
  tenantName: "Corner Bakery",
  status: "ACTIVE",
};

describe("open-item rental schedule column filters", () => {
  it("filters due months by status without changing contract totals or offering amounts", async () => {
    const page = renderPage(<AccountingOpenItems />, {
      role: "Developer",
      route: "/properties/accounting/open-items",
      api: (fake) => {
        fake.get("/api/accounting/open-items/rentals", SCHEDULE);
        fake.get("/api/accounting/rentals/contracts", { contracts: [CONTRACT] });
      },
    });

    await waitFor(() => expect(screen.getByLabelText("Rental contract")).toBeEnabled());
    await page.user.click(screen.getByLabelText("Rental contract"));
    await page.user.type(screen.getByPlaceholderText("Search by name…"), "Corner");
    await page.user.click(await screen.findByTestId("option-open-item-party-12"));
    expect(screen.getByLabelText("Rental contract")).toHaveTextContent("Corner Bakery");
    expect(await screen.findByTestId("row-rent-due-2026-01")).toBeInTheDocument();
    expect(screen.queryByTestId("open-items-rental-desktop-expectedAmount")).toBeNull();
    expect(screen.queryByTestId("open-items-rental-desktop-outstandingAmount")).toBeNull();

    await page.user.click(screen.getByTestId("open-items-rental-desktop-status"));
    const picker = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "UNPAID" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("row-rent-due-2026-01")).toBeNull();
    expect(screen.queryByTestId("row-rent-due-2026-02")).toBeNull();
    expect(screen.getByTestId("row-rent-due-2026-03")).toHaveTextContent("2026-03-05");
    expect(screen.getByTestId("open-items-rental-filtered")).toHaveTextContent("Showing 1 of 3");
    // Contract totals still describe the whole schedule.
    expect(screen.getByText("1500.00 USD")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("opens a contract by its ID when the list leaves it out", async () => {
    const page = renderPage(<AccountingOpenItems />, {
      role: "Developer",
      route: "/properties/accounting/open-items",
      api: (fake) => {
        fake.get("/api/accounting/open-items/rentals", SCHEDULE);
        fake.get("/api/accounting/rentals/contracts", { contracts: [CONTRACT] });
      },
    });

    await waitFor(() => expect(screen.getByLabelText("Rental contract")).toBeEnabled());
    await page.user.click(screen.getByLabelText("Rental contract"));
    const search = screen.getByPlaceholderText("Search by name…");
    // A listed contract is offered by name, not a second time by its ID.
    await page.user.type(search, "12");
    expect(await screen.findByTestId("option-open-item-party-12")).toBeInTheDocument();
    expect(screen.queryByTestId("option-open-item-typed-id")).toBeNull();
    await page.user.clear(search);
    await page.user.type(search, "734");
    await page.user.click(await screen.findByText("Open ID 734"));
    expect(screen.getByLabelText("Rental contract")).toHaveTextContent("#734");
    expect(await screen.findByTestId("row-rent-due-2026-01")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/accounting/open-items/rentals")[0].url).toContain("734");
  });

  it("still takes a typed ID when the contract list cannot be loaded", async () => {
    const page = renderPage(<AccountingOpenItems />, {
      role: "Developer",
      route: "/properties/accounting/open-items",
      api: (fake) => {
        fake.get("/api/accounting/open-items/rentals", SCHEDULE);
        fake.get("/api/accounting/rentals/contracts", respond(400, { message: "Not available" }));
      },
    });

    await page.user.type(await screen.findByPlaceholderText("Enter ID"), "12");
    expect(await screen.findByTestId("row-rent-due-2026-01")).toBeInTheDocument();
  });
});
