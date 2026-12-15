/**
 * Cost-center summary reports: column rules over the complete summary rows.
 * Expense, budget, variance and inventory USD are never filter options, and a
 * new period starts with no rules.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CostCenterReportsTables } from "@/components/financial/CostCenterReportsTables";
import type { Summary } from "@/components/financial/useCostCenterReportsStateHelpers";
import { renderPage } from "./pageHarness";

function center(costCenterId: number, name: string, active: boolean) {
  return {
    companyId: 2,
    companyName: "Factory Co",
    costCenterId,
    code: "CC" + costCenterId,
    name,
    active,
    utilization: null,
    expense: "100.00",
    inventoryCost: "0.00",
    budget: "150.00",
    variance: "50.00",
    entries: costCenterId,
  };
}

function summary(to: string): Summary {
  return {
    currency: "USD",
    scope: "company",
    companyIds: [2],
    period: { from: "2026-01-01", to, budgetBasis: "monthly" },
    totals: {
      expense: "300.00",
      inventoryCost: "0.00",
      budget: "450.00",
      variance: "150.00",
      unallocated: "0.00",
      recognizedExpense: "300.00",
      unallocatedApplicable: false,
    },
    centers: [center(1, "Pressing", true), center(2, "Sorting", false), center(3, "Transport", true)],
    departments: [],
    accounts: [],
    months: [],
  };
}

function tables(to: string) {
  return (
    <CostCenterReportsTables
      view="centers"
      summary={summary(to)}
      consolidated={false}
      activity={undefined}
      activityError={null}
      activityLoading={false}
      navigateTo={() => undefined}
    />
  );
}

describe("cost-center summary report column filters", () => {
  it("filters centers by status without offering USD columns and resets on a new period", async () => {
    const page = renderPage(tables("2026-06-30"), { role: "Admin", route: "/cost-centers" });

    expect(screen.getByText("CC2 — Sorting")).toBeInTheDocument();
    for (const amount of ["expense", "budget", "variance", "inventory"]) {
      expect(screen.queryByTestId(`cost-center-centers-desktop-${amount}`)).toBeNull();
    }

    await page.user.click(screen.getByTestId("cost-center-centers-desktop-status"));
    const picker = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Archived" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByText("CC1 — Pressing")).toBeNull();
    expect(screen.getByText("CC2 — Sorting")).toBeInTheDocument();
    expect(screen.getByTestId("cost-center-centers-filtered")).toHaveTextContent("Showing 1 of 3");

    page.rerender(tables("2026-07-31"));
    expect(await screen.findByText("CC1 — Pressing")).toBeInTheDocument();
    expect(screen.queryByTestId("cost-center-centers-filtered")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
