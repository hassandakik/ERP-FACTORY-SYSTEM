/** Market Price Analysis: comparing companies, native purchase currencies, sale prices, filters and the workbook. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { screen, waitFor, within } from "@testing-library/react";
import { CompanyContext, useCompany } from "@/contexts/CompanyContext";
import ItemMarketAnalysis from "@/pages/item-market-analysis/ItemMarketAnalysis";
import type { MarketRow } from "@/pages/item-market-analysis/itemMarketAnalysisParts";
import { captureDownloads } from "../downloads";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const REPORT = "/api/reports/item-market-analysis";

const row = (companyId: number, stockItemId: number, name: string, over: Partial<MarketRow> = {}): MarketRow => ({
  companyId,
  companyCode: `CO${companyId}`,
  companyName: companyId === 1 ? "North Co" : "South Co",
  stockItemId,
  code: name.toUpperCase(),
  name,
  stockGroupId: null,
  stockGroupName: "Tops",
  importCount: 1,
  importedQty: 10,
  purchaseValue: 1000,
  weightedPurchaseCost: 100,
  purchaseValueWithOffloading: 1100,
  weightedPurchaseCostWithOffloading: 110,
  purchaseCurrencies: ["EUR"],
  soldQty: 4,
  revenue: 600,
  historicalCost: 400,
  profit: 200,
  avgSellingPrice: 150,
  profitPerUnit: 50,
  marginPct: 33.3,
  marketStatus: "strong",
  ...over,
});

const report = (rows: MarketRow[]) => ({
  salesReportTotals: { soldQty: 8, revenue: 1000, profit: -50 },
  generatedAt: "2026-12-10T00:00:00Z",
  rows,
  stockGroups: ["Tops", "Shoes"],
  companySummaries: [],
  summary: { itemCount: 2, importedQty: 20, soldQty: 8, revenue: 1000, profit: 100, marginPct: 10 },
});

const twoCompanies = [
  row(1, 11, "Shirt"),
  row(2, 21, "Shirt", { profit: 500, revenue: 900, purchaseCurrencies: ["USD"] }),
  row(1, 12, "Jeans", { profit: -30, marginPct: -5, marketStatus: "losing", purchaseCurrencies: ["EUR", "USD"] }),
  row(1, 13, "Socks", {
    soldQty: 0,
    revenue: 0,
    profit: 0,
    marketStatus: "no_sales",
    importCount: 0,
    importedQty: 0,
    purchaseValue: null,
    purchaseCurrencies: [],
  }),
];

/** The page as a person sees it who may open two ERP companies. */
function TwoCompanies() {
  const company = useCompany();
  const own = company.selectedCompany;
  if (!own) return null;
  const companies = [
    { ...own, name: "North Co" },
    { ...own, id: 2, code: "CO2", name: "South Co" },
  ];
  return (
    <CompanyContext.Provider value={{ ...company, companies }}>
      <ItemMarketAnalysis />
    </CompanyContext.Provider>
  );
}

const open = (options: RenderPageOptions = {}, rows = twoCompanies) =>
  renderPage(<TwoCompanies />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get(REPORT, report(rows));
      options.api?.(api);
    },
  });

const addSouth = async (page: ReturnType<typeof open>) => {
  await page.user.click(await screen.findByTestId("button-item-market-companies"));
  await page.user.click(screen.getByRole("checkbox", { name: /South Co/ }));
};

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  window.history.replaceState(null, "", "/item-market-analysis");
  files = captureDownloads();
});
afterEach(() => files.restore());

describe("one company", () => {
  it("labels purchases with their own currency and shows the sale prices of an item", async () => {
    const page = open(
      {
        api: (api) =>
          api.get(`${REPORT}/sale-prices`, {
            rows: [
              { activityType: "sale", unitPrice: 150, quantity: 5, revenue: 750, profit: 250, transactionCount: 3 },
              { activityType: "return", unitPrice: 150, quantity: -1, revenue: -150, profit: -50, transactionCount: 1 },
            ],
          }),
      },
      [twoCompanies[0], twoCompanies[2], row(1, 14, "Hat", { purchaseCurrencies: ["UNKNOWN"] })]
    );
    const shirt = await screen.findByTestId("row-item-market-1-11");
    expect(shirt).toHaveTextContent("EUR 1,000");
    expect(shirt).not.toHaveTextContent("$1,000");
    expect(screen.getByTestId("row-item-market-1-12")).toHaveTextContent("Mixed currencies");
    expect(screen.getByTestId("row-item-market-1-14")).not.toHaveTextContent("UNKNOWN");
    await page.user.click(screen.getByTestId("button-item-market-offloading-cost"));
    expect(shirt).toHaveTextContent("EUR 1,100");
    await page.user.click(within(shirt).getByRole("button"));
    expect(await screen.findByRole("row", { name: /^Return/ })).toHaveTextContent("50");
    expect(page.api.callsTo("GET", `${REPORT}/sale-prices`)[0].query.get("stockItemId")).toBe("11");
  });

  it("says when an item has no sale prices, or they cannot be read", async () => {
    const page = open({ api: (api) => api.get(`${REPORT}/sale-prices`, { rows: [] }) });
    await page.user.click(within(await screen.findByTestId("row-item-market-1-11")).getByRole("button"));
    expect(await screen.findByText("No sale price history for this item.")).toBeInTheDocument();
    page.api.get(`${REPORT}/sale-prices`, respond(500, { message: "Down" }));
    await page.user.click(within(screen.getByTestId("row-item-market-1-12")).getByRole("button"));
    expect(await screen.findByText("Failed to load sale price breakdown.", {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it("narrows by profit, and asks the server for the search and stock groups", async () => {
    const page = open();
    await screen.findByTestId("row-item-market-1-11");
    await choose(page, "select-item-market-profit-direction", "Losing");
    expect(screen.queryByTestId("row-item-market-1-11")).toBeNull();
    expect(screen.getByTestId("row-item-market-1-12")).toBeInTheDocument();
    await choose(page, "select-item-market-profit-direction", "None");
    expect(screen.getByTestId("row-item-market-1-13")).toBeInTheDocument();
    fill("input-item-market-search", "shi");
    await page.user.click(screen.getByTestId("button-item-market-groups"));
    await page.user.click(screen.getByRole("checkbox", { name: "Tops" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Shoes" }));
    expect(screen.getByTestId("button-item-market-groups")).toHaveTextContent("2 Stock Groups");
    await waitFor(() => {
      const query = page.api.callsTo("GET", REPORT).at(-1)?.query;
      expect(query?.get("search")).toBe("shi");
      expect(query?.get("stockGroupNames")).toBe("Tops,Shoes");
    });
    await page.user.click(screen.getByRole("checkbox", { name: "All Stock Groups" }));
    expect(screen.getByTestId("button-item-market-groups")).toHaveTextContent("All Stock Groups");
  });

  it("keeps the stock groups to choose from while the report reloads", async () => {
    let calls = 0;
    const page = open({
      api: (api) => api.get(REPORT, () => (++calls === 1 ? report(twoCompanies) : new Promise(() => undefined))),
    });
    await screen.findByTestId("row-item-market-1-11");
    await page.user.click(screen.getByTestId("button-item-market-groups"));
    await page.user.click(screen.getByRole("checkbox", { name: "Tops" }));
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByTestId("row-item-market-1-11")).toBeNull();
    await page.user.click(screen.getByRole("checkbox", { name: "Shoes" }));
    expect(screen.getByTestId("button-item-market-groups")).toHaveTextContent("2 Stock Groups");
  });

  it("shows 250 items at a time", async () => {
    const many = Array.from({ length: 260 }, (_, index) => row(1, index + 1, `Item${String(index).padStart(3, "0")}`));
    const page = open({}, many);
    expect(await screen.findByText(/Showing 250 of 260 items/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Load 250 more" }));
    expect(screen.getByTestId("row-item-market-1-260")).toBeInTheDocument();
  }, 20_000);

  it("shows why the report failed, and loads it on Refresh", async () => {
    const page = open({ api: (api) => api.get(REPORT, respond(500, { message: "Report is busy" })) });
    expect(await screen.findByText(/Report is busy/, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByTestId("button-item-market-export-excel")).toBeDisabled();
    page.api.get(REPORT, report(twoCompanies));
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByTestId("row-item-market-1-11")).toBeInTheDocument();
  });

  it("is for ERP companies only", async () => {
    const page = open({ company: { companyType: "factory" } });
    expect(await screen.findByText(/available for ERP companies only/)).toBeInTheDocument();
    expect(page.api.callsTo("GET", REPORT)).toEqual([]);
  });
});

describe("several companies", () => {
  it("compares each item between the companies and names the best one", async () => {
    const page = open({ api: (api) => api.get(`${REPORT}/sale-prices`, { rows: [] }) });
    await addSouth(page);
    await page.user.keyboard("{Escape}");
    const shirt = await screen.findByTestId("row-item-market-group-SHIRT");
    expect(shirt).toHaveTextContent("South Co");
    expect(shirt).toHaveTextContent("Mixed currencies");
    expect(page.api.callsTo("GET", REPORT).at(-1)?.query.get("companyIds")).toBe("1,2");
    await page.user.click(screen.getByTestId("button-item-market-expand-SHIRT"));
    const breakdown = within(screen.getByText("Company breakdown for Shirt").parentElement ?? document.body);
    expect(breakdown.getByRole("row", { name: /North Co/ })).toHaveTextContent("EUR 1,000");
    expect(breakdown.getByRole("row", { name: /South Co/ })).toHaveTextContent("$1,000");
    await page.user.click(breakdown.getByRole("button", { name: /South Co/ }));
    expect(await screen.findByText("No sale price history for this item.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${REPORT}/sale-prices`)[0].query.get("companyId")).toBe("2");
    await page.user.click(screen.getByTestId("button-item-market-expand-JEANS"));
    expect(screen.getByText(/No import or sales activity for this item code/)).toBeInTheDocument();
    await choose(page, "select-item-market-profit-direction", "Gaining");
    expect(screen.queryByTestId("row-item-market-group-JEANS")).toBeNull();
  });

  it("always keeps one company chosen", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-item-market-companies"));
    await page.user.click(screen.getByRole("checkbox", { name: /North Co/ }));
    expect(screen.getByRole("checkbox", { name: /North Co/ })).toBeChecked();
  });
});

describe("the workbook", () => {
  it("holds every filtered item with its companies and sale prices", async () => {
    const prices = `${REPORT}/export-sale-prices`;
    const page = open({
      api: (api) =>
        api.post(prices, (call) =>
          JSON.stringify(call.body).includes('"companyId":1')
            ? {
                rows: [
                  {
                    companyId: 1,
                    stockItemId: 11,
                    activityType: "return",
                    unitPrice: 150,
                    quantity: -1,
                    revenue: -150,
                    profit: -50,
                    transactionCount: 1,
                  },
                ],
              }
            : { rows: [] }
        ),
    });
    await addSouth(page);
    await page.user.keyboard("{Escape}");
    await screen.findByTestId("row-item-market-group-SHIRT");
    await page.user.click(screen.getByTestId("button-item-market-export-excel"));
    await waitFor(() => expect(files.files).toHaveLength(1), { timeout: 15_000 });
    expect(page.sent("POST", prices)).toMatchObject([
      { companyItems: [{ companyId: 1, stockItemIds: [12, 11, 13] }] },
      { companyItems: [{ companyId: 2, stockItemIds: [21] }] },
    ]);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await files.files[0].blob.arrayBuffer());
    const read = (sheet: string, header: string) => {
      const ws = book.getWorksheet(sheet);
      const headers = ws?.getRow(1).values;
      const column = Array.isArray(headers) ? headers.indexOf(header) : -1;
      return ws?.getColumn(column).values.slice(2);
    };
    expect(read("Item Summary", "Code")).toEqual(["JEANS", "SHIRT", "SOCKS"]);
    expect(read("Item Summary", "Top Profit Company")).toEqual(["None", "South Co", "None"]);
    expect(read("Item Summary", "Purchase Value")).toEqual(["Mixed currencies", "Mixed currencies"]);
    expect(read("Item Summary", "Status")).toEqual(["Losing", "Strong", "No sales"]);
    expect(read("Company Item Details", "Profit (USD)")).toEqual([-30, 200, 500, 0]);
    expect(read("Company Totals", "Profit (USD)")).toEqual([170, 500]);
    expect(read("Sale Price Breakdown", "Type")).toEqual(["Return"]);
    expect(files.files[0].name).toBe("item_market_analysis_2_companies_all_to_all.xlsx");
  }, 30_000);

  it("says why no workbook was made", async () => {
    const page = open({
      api: (api) => api.post(`${REPORT}/export-sale-prices`, respond(403, { message: "Not allowed" })),
    });
    await screen.findByTestId("row-item-market-1-11");
    await page.user.click(screen.getByTestId("button-item-market-export-excel-table"));
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    expect(files.files).toEqual([]);
  });
});
