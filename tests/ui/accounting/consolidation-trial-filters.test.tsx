/**
 * Group consolidation, member trial balance: column rules over the complete
 * report rows. USD amount columns are never filter options, and a new company
 * or period scope starts with no rules.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GroupConsolidationMemberTrialBalanceCard } from "@/pages/group-consolidation/GroupConsolidationMemberTrialBalanceCard";
import { renderPage } from "../pageHarness";

function row(companyId: number, companyName: string, accountId: number, name: string, financialClass: string) {
  return {
    companyId,
    companyName,
    companyCode: "C" + companyId,
    accountKind: "ledger",
    accountId,
    code: String(1000 + accountId),
    name,
    accountType: null,
    financialClass,
    openingSideAssumed: false,
    bookedUsd: "100.00",
    periodMovementUsd: "10.00",
    eliminationUsd: "0.00",
    adjustedUsd: "100.00",
  };
}

const ROWS = [
  row(1, "Alpha", 1, "Cash", "ASSET"),
  row(1, "Alpha", 2, "Payables", "LIABILITY"),
  row(2, "Beta", 3, "Bank", "ASSET"),
];

function card(scope: string) {
  return (
    <GroupConsolidationMemberTrialBalanceCard
      filter=""
      financialRows={ROWS}
      includeZero={false}
      setFilter={() => undefined}
      setIncludeZero={() => undefined}
      scope={scope}
    />
  );
}

describe("consolidation member trial balance column filters", () => {
  it("filters by class without offering amount columns and resets on a new scope", async () => {
    const page = renderPage(card("1,2||"), { role: "Developer", route: "/accounting/consolidation?tab=trial" });

    expect(screen.getByTestId("row-consolidation-trial-1-ledger-1")).toBeInTheDocument();
    for (const amount of ["bookedUsd", "periodMovementUsd", "eliminationUsd", "adjustedUsd"]) {
      expect(screen.queryByTestId(`consolidation-trial-desktop-${amount}`)).toBeNull();
    }

    await page.user.click(screen.getByTestId("consolidation-trial-desktop-financialClass"));
    const picker = await screen.findByRole("dialog", { name: "Class column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "LIABILITY" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("row-consolidation-trial-1-ledger-1")).toBeNull();
    expect(screen.queryByTestId("row-consolidation-trial-2-ledger-3")).toBeNull();
    expect(screen.getByTestId("row-consolidation-trial-1-ledger-2")).toHaveTextContent("Payables");
    expect(screen.getByTestId("consolidation-trial-filtered")).toHaveTextContent("Showing 1 of 3");

    page.rerender(card("1,2|2026-01-01|"));
    expect(await screen.findByTestId("row-consolidation-trial-1-ledger-1")).toBeInTheDocument();
    expect(screen.queryByTestId("consolidation-trial-filtered")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
