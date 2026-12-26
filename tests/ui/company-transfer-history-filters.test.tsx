/**
 * Company Transfer History: header rules over the company's complete transfer
 * list. Amount is money and is never a filter option.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CompanyTransfer from "@/pages/company-transfer/CompanyTransfer";
import { renderPage } from "./pageHarness";

function transfer(id: number, toCompanyName: string, description: string | null) {
  return {
    id,
    fromCompanyId: 1,
    toCompanyId: 10 + id,
    fromCompanyName: "Head Office",
    toCompanyName,
    fromAccountName: "Cash USD",
    toAccountName: "Bank USD",
    amount: "100.00",
    transferDate: "2026-12-0" + id,
    description,
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("Company transfer history column filters", () => {
  it("filters by destination company without offering the amount", async () => {
    const page = renderPage(<CompanyTransfer />, {
      api: (api) =>
        api.get("/api/simple-company-transfers", [
          transfer(1, "Factory", null),
          transfer(2, "Properties", "Rent"),
          transfer(3, "Factory", "Wages"),
        ]),
    });
    await screen.findByTestId("row-transfer-1");
    expect(screen.queryByTestId("company-transfer-history-desktop-amount")).toBeNull();

    await page.user.click(screen.getByTestId("company-transfer-history-desktop-to"));
    const picker = await screen.findByRole("dialog", { name: "To column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Factory" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("row-transfer-2")).toBeNull();
    expect(screen.getByTestId("row-transfer-1")).toBeInTheDocument();
    expect(screen.getByTestId("row-transfer-3")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
