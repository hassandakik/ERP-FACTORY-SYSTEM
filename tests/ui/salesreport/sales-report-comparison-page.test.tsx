/** Company Comparison: pick companies, read who sells and earns more, narrow the list and export it. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CompanyContext, useCompany } from "@/contexts/CompanyContext";
import SalesReportComparison from "@/pages/sales-report-comparison/SalesReportComparison";
import { getAiResult, type ItemRow, type SalesItem } from "@/pages/sales-report-comparison/salesReportComparisonModel";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { fill } from "../pageControls";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { sheetText } from "../workbookSheet";

const PATH = "/api/dashboard/sales-report-comparison";
const line = (code: string, name: string, companyCode: "A" | "B", fields: Partial<SalesItem> = {}): SalesItem => ({
  stockItemId: 1,
  stockItemCode: code,
  stockItemName: name,
  stockGroupName: "Tops",
  quantity: "2",
  totalSales: "100",
  costProfit: "25",
  configuredProfit: 0,
  configuredProfitPercentage: 0,
  costProfitPercentage: 0,
  totalConfiguredCost: 0,
  companyId: companyCode === "A" ? 1 : 2,
  companyCode,
  companyName: companyCode === "A" ? "Alpha" : "Beta",
  ...fields,
});
const LINES = [
  line("S1", "Shirt", "A"),
  line("S1", "Shirt", "B", { quantity: "1", totalSales: "80", costProfit: "40" }),
  // The same product entered under another code in the same company.
  line("S9", "shirt ", "A", { quantity: "0.5", totalSales: "20", costProfit: "5" }),
  line("J1", "Jeans", "A", { stockGroupName: "Bottoms", costProfit: "-10", totalSales: "60" }),
  line("C1", "Cap", "B", { stockGroupName: null, quantity: "0", totalSales: "0", costProfit: "0" }),
];

function TwoCompanies() {
  const value = useCompany();
  const [alpha] = value.companies;
  return (
    <CompanyContext.Provider value={{ ...value, companies: [alpha, { ...alpha, id: 2, code: "B", name: "Beta" }] }}>
      <SalesReportComparison />
    </CompanyContext.Provider>
  );
}
const open = (reply: object | (() => object) = { rows: LINES }, options: RenderPageOptions = {}) =>
  renderPage(<TwoCompanies />, {
    company: { code: "A", name: "Alpha" },
    ...options,
    api: (api) =>
      api
        .get("/api/stock-groups", [
          { id: 1, name: "Tops" },
          { id: 2, name: "Bottoms" },
        ])
        .get("/api/excel-export/appearance", EXCEL_APPEARANCE)
        .get(PATH, reply),
  });

async function pickBoth(page: RenderedPage) {
  await page.user.click(screen.getAllByTestId("button-company-select")[0]);
  await page.user.click(await screen.findByTestId("option-company-A"));
  await page.user.click(screen.getByTestId("option-company-B"));
  await page.user.keyboard("{Escape}");
}
const row = (code: string) => screen.findByTestId(`row-item-${code}`);

describe("comparing companies", () => {
  it("asks for two companies before reading anything", async () => {
    const page = open();
    expect(screen.getByText("Select at least 2 companies to compare")).toBeInTheDocument();
    await page.user.click(screen.getAllByTestId("button-company-select")[0]);
    await page.user.click(await screen.findByTestId("option-company-A"));
    expect(screen.getAllByTestId("button-company-select")[0]).toHaveTextContent("1 Selected");
    expect(page.api.callsTo("GET", PATH)).toHaveLength(0);
    await page.user.click(screen.getByTestId("option-company-A"));
    expect(screen.getAllByTestId("button-company-select")[0]).toHaveTextContent("Select Companies");
  });

  it("merges the same product, averages its price and names the winner", async () => {
    const page = open();
    await pickBoth(page);
    expect(await row("S1")).toHaveTextContent(/ShirtTops2\.50\$ 48\+\$ 301\$ 80\+\$ 40/);
    expect(await row("S1")).toHaveTextContent("BETA BETTER IN PROFIT — ALPHA BETTER IN SALES");
    expect(await row("J1")).toHaveTextContent(/Jeans.*Bottoms.*———/);
    expect(await row("C1")).toHaveTextContent(/Cap—/);
    expect(screen.queryByTestId("row-item-S9")).toBeNull();
    const request = page.api.callsTo("GET", PATH)[0].query;
    expect(request.get("companyFilter")).toBe("A,B");
    expect(request.get("offlineScope")).toBe("exact-v1");
    // The card adds up what the table shows.
    const card = screen.getAllByText("Alpha").find((node) => node.tagName === "P");
    expect(card?.parentElement).toHaveTextContent(/\$ 180\+\$ 20/);
  });

  it("narrows by group, by who gains or loses, and by search", async () => {
    const page = open();
    await pickBoth(page);
    await row("S1");
    await page.user.click(screen.getByTestId("filter-losing"));
    await waitFor(() => expect(screen.queryByTestId("row-item-S1")).toBeNull());
    expect(await row("J1")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("filter-gaining"));
    expect(await row("S1")).toBeInTheDocument();
    expect(screen.queryByTestId("row-item-J1")).toBeNull();
    await page.user.click(screen.getByTestId("filter-all"));
    await page.user.click(screen.getByRole("combobox", { name: /group/i }));
    await page.user.click(await screen.findByRole("option", { name: "Bottoms" }));
    expect(await row("J1")).toBeInTheDocument();
    expect(screen.queryByTestId("row-item-S1")).toBeNull();
    fill("input-search", "shirt");
    expect(await screen.findByText("No data found for the selected filters")).toBeInTheDocument();
  });

  it("offers a retry when the comparison cannot load", async () => {
    let up = false;
    const page = open(() => (up ? { rows: LINES } : respond(400, { message: "no" })));
    await pickBoth(page);
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await row("S1")).toBeInTheDocument();
  });

  it("goes back to the sales report", async () => {
    const page = open();
    await page.user.click(screen.getByRole("button", { name: /back/i }));
    expect(page.path()).toBe("/sales-report");
  });
});

describe("exporting the comparison", () => {
  let downloads: ReturnType<typeof captureDownloads>;
  beforeEach(() => (downloads = captureDownloads()));
  afterEach(() => downloads.restore());

  it("writes the same figures the table shows", async () => {
    const page = open();
    await pickBoth(page);
    await row("S1");
    const trigger = screen.getByTestId("button-export-sales-comparison");
    await page.user.click(trigger);
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(downloads.files).toHaveLength(1), { timeout: 10_000 });
    const text = await sheetText(downloads.files[0].blob, "Company Sales Comparison");
    expect(text.find((entry) => entry.includes("Shirt"))).toMatch(/Tops.*2\.5.*48.*30.*1.*80.*40.*BETTER IN PROFIT/);
  }, 20_000);
});

describe("the verdict", () => {
  const companies = [
    { code: "A", name: "Alpha" },
    { code: "B", name: "Beta" },
  ];
  const entry = (totalQty: number, costProfit: number) => ({ totalQty, costProfit, totalSales: 0 });
  const item = (byCompany: ItemRow["byCompany"]): ItemRow => ({
    stockItemCode: "X",
    stockItemName: "X",
    stockGroupName: "",
    byCompany,
  });
  it.each([
    [{ A: entry(5, 9), B: entry(1, 2) }, "ALPHA BETTER IN SALES & PROFIT"],
    [{ A: entry(5, 9), B: entry(5, 9) }, "EQUAL IN BOTH"],
    [{ A: entry(5, 9), B: entry(5, 2) }, "ALPHA BETTER IN PROFIT"],
    [{ A: entry(5, 9), B: entry(7, 9) }, "BETA BETTER IN SALES"],
    [{ A: entry(0, 0) }, "—"],
  ])("for %j is %s", (byCompany, verdict) => {
    expect(getAiResult(item(byCompany), companies)).toBe(verdict);
  });
  it("needs two companies", () => {
    expect(getAiResult(item({ A: entry(5, 9) }), companies.slice(0, 1))).toBe("—");
  });
});
