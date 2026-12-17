/**
 * Sales Report comparison: Item and Group rules run after the toolbar controls.
 * The company cards and the export read the same visible rows; per-company
 * quantity, price and profit columns have no picker.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { useSalesReportComparisonModel } from "@/pages/sales-report-comparison/useSalesReportComparisonState";
import { renderPage } from "../pageHarness";

/** Drives the real model inside the app providers and shows its visible rows. */
function ComparisonProbe() {
  const model = useSalesReportComparisonModel();
  return (
    <div>
      <button type="button" onClick={() => ["A", "B"].forEach((code) => model.toggleCompany(code))}>
        Compare A and B
      </button>
      {model.columnRules.controls}
      <ul aria-label="Comparison rows">
        {model.tableData.map((row) => (
          <li key={row.stockItemName}>{row.stockItemName}</li>
        ))}
      </ul>
    </div>
  );
}

const sale = (code: string, name: string, group: string, companyCode: string, totalSales: number) => ({
  stockItemId: 1,
  stockItemCode: code,
  stockItemName: name,
  stockGroupName: group,
  quantity: "2",
  totalSales: String(totalSales),
  costProfit: String(totalSales / 4),
  configuredProfit: 0,
  configuredProfitPercentage: 0,
  costProfitPercentage: 0,
  totalConfiguredCost: 0,
  companyId: companyCode === "A" ? 1 : 2,
  companyCode,
  companyName: companyCode === "A" ? "Alpha" : "Beta",
});

it("filters comparison rows by group", async () => {
  const page = renderPage(<ComparisonProbe />, {
    route: "/sales-report/comparison",
    company: { code: "A", name: "Alpha" },
    api: (api) =>
      api
        .get("/api/user/companies", [
          { companyId: 1, companyCode: "A", companyName: "Alpha", companyActive: true, role: "Admin" },
          { companyId: 2, companyCode: "B", companyName: "Beta", companyActive: true, role: "Admin" },
        ])
        .get("/api/stock-groups", [])
        .get("/api/dashboard/sales-report-comparison", {
          basisVersion: "sales-comparison-exact-v1",
          companyIds: [1, 2],
          companyCodes: ["A", "B"],
          companies: [
            { id: 1, code: "A", name: "Alpha" },
            { id: 2, code: "B", name: "Beta" },
          ],
          startDate: "2026-01-01",
          endDate: "2026-12-11",
          capturedAt: "2026-12-11T12:00:00.000Z",
          complete: true,
          rows: [
            sale("S1", "Shirt", "Tops", "A", 100),
            sale("S1", "Shirt", "Tops", "B", 80),
            sale("J1", "Jeans", "Bottoms", "A", 60),
          ],
        }),
  });
  await page.user.click(screen.getByRole("button", { name: "Compare A and B" }));
  const rows = screen.getByRole("list", { name: "Comparison rows" });
  await waitFor(() => expect(within(rows).getAllByRole("listitem")).toHaveLength(2));

  expect(screen.getByTestId("sales-comparison-filters").querySelectorAll("button[data-testid]")).toHaveLength(2);
  expect(screen.getByTestId("sales-comparison-desktop-item")).toBeInTheDocument();
  await page.user.click(screen.getByTestId("sales-comparison-desktop-group"));
  const filter = await screen.findByRole("dialog", { name: "Group column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Bottoms" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

  await waitFor(() =>
    expect(
      within(rows)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual(["Jeans"])
  );
});
