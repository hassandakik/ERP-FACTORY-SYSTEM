/**
 * Opened Factory transporter statement: Date, Type and Description rules narrow
 * the rows on screen. Each row keeps its server running balance, the TOTALS row
 * keeps the whole statement, and a hidden row stays in the printed copy.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "./pageHarness";
import { TransporterStatement } from "@/pages/factory/transporters/FactoryTransportersTransporterStatement";

const detail = {
  id: 5,
  companyId: 1,
  name: "Kafue Haulage",
  phone: null,
  totalCharged: 1500,
  totalPaid: 400,
  outstanding: 1100,
  transactions: [
    { id: 1, txType: "charge", amount: "1000", txDate: "2026-10-01", description: "Lusaka run", runningBalance: 1000 },
    { id: 2, txType: "payment", amount: "400", txDate: "2026-10-04", description: "Cash", runningBalance: 600 },
    { id: 3, txType: "charge", amount: "500", txDate: "2026-10-08", description: "Ndola run", runningBalance: 1100 },
  ],
};

it("filters the transporter statement by type and keeps balances, totals and the print copy", async () => {
  const page = renderPage(<TransporterStatement transporterId={5} onBack={() => undefined} />, {
    company: { id: 1, companyType: "factory" },
    appMode: "factory",
    route: "/factory/transporters",
    api: (api) => api.get("/api/factory/transporters/5", detail),
  });
  await screen.findByText("Ndola run");
  await page.user.click(screen.getByTestId("transporter-statement-desktop-type"));
  const filter = await screen.findByRole("dialog", { name: "Type column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Charge" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  const hidden = screen.getByTestId("row-transporter-tx-2");
  expect(hidden).toHaveClass("hidden", "print:table-row");
  expect(screen.getByTestId("row-transporter-tx-3")).not.toHaveClass("hidden");
  expect(screen.getByTestId("row-transporter-tx-3")).toHaveTextContent("$1,100.00");
  expect(screen.getByTestId("transporter-statement-filtered")).toHaveTextContent(/2.*3/);
  const totals = screen.getByText("TOTALS").closest("tr");
  expect(totals).toHaveTextContent("$1,500.00");
  expect(totals).toHaveTextContent("$400.00");
  expect(within(screen.getByTestId("transporter-statement-filters")).queryByText("Balance")).toBeNull();
});
