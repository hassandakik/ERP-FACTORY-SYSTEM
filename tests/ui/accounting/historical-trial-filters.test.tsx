/**
 * Historical accounting, trial balance: column rules over the complete report
 * rows. Debit/credit columns are never filter options, and a new company or
 * period scope starts with no rules.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HistoricalTrialBalanceTable } from "@/pages/historical/useHistoricalAccountingState";
import { renderPage } from "../pageHarness";

function account(id: number, kind: string, name: string, accountType: string | null) {
  return {
    kind,
    id,
    code: String(4000 + id),
    name,
    accountType,
    openingDebit: "10.00",
    openingCredit: "0.00",
    periodDebit: "5.00",
    periodCredit: "1.00",
    closingDebit: "14.00",
    closingCredit: "0.00",
    deleted: false,
  };
}

const ACCOUNTS = [
  account(1, "ledger", "Cash", "asset"),
  account(2, "supplier", "Acme Supplies", null),
  account(3, "ledger", "Rent expense", "expense"),
];

function table(scope: string) {
  return <HistoricalTrialBalanceTable accounts={ACCOUNTS as never} scope={scope} />;
}

describe("historical trial balance column filters", () => {
  it("filters by kind without offering debit or credit columns and resets on a new scope", async () => {
    const page = renderPage(table("7||2026-06-30"), { role: "Developer", route: "/accounting/history" });

    expect(screen.getByTestId("row-historical-trial-ledger-1")).toBeInTheDocument();
    for (const amount of ["openingDebit", "periodCredit", "closingDebit"]) {
      expect(screen.queryByTestId(`historical-trial-desktop-${amount}`)).toBeNull();
    }

    await page.user.click(screen.getByTestId("historical-trial-desktop-kind"));
    const picker = await screen.findByRole("dialog", { name: "Kind column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "supplier" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("row-historical-trial-ledger-1")).toBeNull();
    expect(screen.getByTestId("row-historical-trial-supplier-2")).toHaveTextContent("Acme Supplies");
    expect(screen.getByTestId("historical-trial-filtered")).toHaveTextContent("Showing 1 of 3");

    page.rerender(table("7||2026-07-31"));
    expect(await screen.findByTestId("row-historical-trial-ledger-1")).toBeInTheDocument();
    expect(screen.queryByTestId("historical-trial-filtered")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
