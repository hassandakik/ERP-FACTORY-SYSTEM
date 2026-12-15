/**
 * Rental accounting, monthly rent / accrual / arrears: column rules over the
 * complete contract schedule. Expected, Paid and Outstanding are never filter
 * options, and a new contract or as-of date starts with no rules.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { UnifiedRentalPeriodsCard } from "@/pages/unified-rental/UnifiedRentalPeriodsCard";
import { renderPage } from "../pageHarness";

function period(month: number, status: string, accrualVoucherId: number | null) {
  return {
    ledgerRowId: month,
    year: 2026,
    month,
    dueDate: `2026-0${month}-05`,
    expected: "500.00",
    paid: status === "PAID" ? "500.00" : "0.00",
    outstanding: status === "PAID" ? "0.00" : "500.00",
    overpayment: "0.00",
    scheduled: "0.00",
    accrualVoucherId,
    accrualStale: false,
    usedPrepaidAccount: false,
    usedAdvanceAccount: false,
    cachedPaid: null,
    cacheDifference: null,
    status,
    postedPaymentIds: [],
  };
}

const PERIODS = [period(1, "PAID", 71), period(2, "UNPAID", null), period(3, "UNPAID", 73)];

function card(scope: string) {
  return <UnifiedRentalPeriodsCard periods={PERIODS} scope={scope} voucherLink={(id) => "/vouchers/" + id} />;
}

describe("rental accounting monthly rent column filters", () => {
  it("filters months by accrual evidence without offering amounts and resets on a new contract", async () => {
    const page = renderPage(card("PROPERTIES|12|2026-03-31"), {
      role: "Developer",
      route: "/properties/accounting/rentals",
    });

    expect(screen.getByTestId("row-rental-period-2026-1")).toBeInTheDocument();
    for (const amount of ["expected", "paid", "outstanding"]) {
      expect(screen.queryByTestId(`rental-accounting-periods-desktop-${amount}`)).toBeNull();
    }

    await page.user.click(screen.getByTestId("rental-accounting-periods-desktop-accrual"));
    const picker = await screen.findByRole("dialog", { name: "Accrual evidence column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Not accrued" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("row-rental-period-2026-1")).toBeNull();
    expect(screen.queryByTestId("row-rental-period-2026-3")).toBeNull();
    expect(screen.getByTestId("row-rental-period-2026-2")).toBeInTheDocument();
    expect(screen.getByTestId("rental-accounting-periods-filtered")).toHaveTextContent("Showing 1 of 3");

    page.rerender(card("PROPERTIES|13|2026-03-31"));
    expect(await screen.findByTestId("row-rental-period-2026-1")).toBeInTheDocument();
    expect(screen.queryByTestId("rental-accounting-periods-filtered")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
