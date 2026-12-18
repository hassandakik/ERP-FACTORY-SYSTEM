import React from "react";
import { screen, within } from "@testing-library/react";
import LedgerMonthlySummary from "@/pages/ledger-monthly-summary/LedgerMonthlySummary";
import PropertiesLedgerMonthly from "@/pages/properties/PropertiesLedgerMonthly";
import { renderPage } from "./pageHarness";

it.each(["", "/factory", "/properties"])("renders a single filter row at %s/ledger-monthly", async (prefix) => {
  const Page = prefix === "/properties" ? PropertiesLedgerMonthly : LedgerMonthlySummary;
  const totals = { debit: 150, credit: 50, closingBalance: 100 };
  const page = renderPage(<Page />, {
    route: prefix + "/ledger-monthly/42",
    path: prefix + "/ledger-monthly/:accountId",
    api: (api) =>
      api.get("/api/reports/ledger-monthly-summary/:accountId", {
        account: { id: 42, code: "42", name: "Sales" },
        openingBalance: 0,
        months: [{ month: 1, monthName: "January", ...totals }],
        grandTotal: totals,
        dateRange: { startDate: "2026-01-01", endDate: "2026-01-31" },
      }),
  });
  const month = await screen.findByTestId("ledger-monthly-desktop-month");
  const header = month.closest("thead");
  if (!header) throw new Error("Missing ledger header");
  expect(header.rows).toHaveLength(1);
  expect(header.querySelectorAll("th")).toHaveLength(6);
  expect(header).not.toHaveTextContent(/Particulars|Transactions/);
  expect(within(header).getByText("Closing Balance")).toBeInTheDocument();
  for (const [field, label] of Object.entries({
    month: "Month",
    debit: "Debit",
    credit: "Credit",
    net: "Net Movement",
  })) {
    const trigger = within(header).getByTestId("ledger-monthly-desktop-" + field);
    expect(trigger).toHaveAccessibleName("Filter " + label);
    expect(trigger.closest("th")?.textContent).toBe(trigger.textContent);
    expect(screen.getByTestId("ledger-monthly-mobile-" + field)).toHaveTextContent(label);
  }
  await page.user.click(month);
  const menu = await screen.findByRole("dialog", { name: "Month column filter" });
  expect(await within(menu).findByRole("checkbox", { name: "January" })).toBeInTheDocument();
});
