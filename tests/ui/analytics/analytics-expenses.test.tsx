/** Analytics: the expense sections and the developer-only Net Position reconciliation. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { accountCell, findAccountCell, ACCOUNTS, INDIRECT, openAnalytics, rowText, section } from "./analyticsPage";

afterEach(() => vi.restoreAllMocks());
const total = () => screen.getByTestId("analytics-expense-period-total").textContent;
const NPS = "/api/reports/net-profit-statement";

describe("expense sections", () => {
  it("shows net movements, with paid workers under their payroll group", async () => {
    const accounts = ACCOUNTS.map((a) => (a.accountId === 51 ? { ...a, accountId: 52, name: "Salary - Ann" } : a));
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openAnalytics({ api: (api) => api.get("/api/accounts/all", accounts) });
    await findAccountCell("Buildings");
    await section(page, "expenses");
    expect(await findAccountCell("Freight")).toBeInTheDocument();
    expect(total()).toBe("$350");
    expect(rowText(/Salary Expense - Workers/)).toBe("Salary Expense - Workers | $80");
    expect(rowText(/Refund/)).toBe("Refund | -$30");
    expect(screen.queryByText("Bonus - Lee")).toBeNull();
    await page.user.click(accountCell("Salary Expense - Workers"));
    await page.user.click(accountCell("Salary - Ann"));
    expect(open).toHaveBeenCalledWith("/ledger-monthly/52", "_blank");
    await page.user.click(accountCell("Freight"));
    expect(open).toHaveBeenCalledWith("/ledger-monthly/60", "_blank");
    await page.user.click(accountCell("Salary Expense - Workers"));
    expect(screen.queryByRole("row", { name: /Salary - Ann/ })).toBeNull();
    await section(page, "direct-expenses");
    expect(total()).toBe("$300");
    await section(page, "indirect-expenses");
    expect(total()).toBe("$50");
  });

  it("asks for stock mixing in an ERP company, and adds each adjustment to the total once", async () => {
    const page = openAnalytics({
      company: { companyType: "erp" },
      api: (api) =>
        api.get(`${NPS}/indirect-expenses`, {
          ...INDIRECT,
          stockMixing: {
            netExpense: -15,
            postedNetExpense: 0,
            voucherCount: 1,
            legacyLineCount: 0,
            missingDocumentCount: 2,
          },
          inventoryCostBasisExpense: 5,
          pendingSupplierSettlementExpense: 7.5,
        }),
    });
    await section(page, "indirect-expenses");
    expect(await screen.findByTestId("analytics-stock-mixing-adjustment")).toHaveTextContent("Stock Adjustment-$10");
    expect(rowText(/pending posting/)).toContain("$7.50");
    expect(total()).toBe("$47.50");
    expect(screen.getByText(/Some mixing documents are missing/)).toBeInTheDocument();
    const [request] = page.api.callsTo("GET", `${NPS}/indirect-expenses`);
    expect(request.query.get("includeStockMixing")).toBe("1");
  });

  it("warns when the inventory adjustment is unknown, and when nothing happened", async () => {
    const page = openAnalytics({
      api: (api) => api.get(`${NPS}/indirect-expenses`, { accounts: [], total: 0, inventoryCostBasisExpense: null }),
    });
    await section(page, "indirect-expenses");
    expect(await screen.findByText("No transactions in this period")).toBeInTheDocument();
    expect(screen.getByText(/total excludes it/)).toBeInTheDocument();
  });

  it("reads a Factory company's expenses from its own routes and reports a failure", async () => {
    const page = openAnalytics({
      appMode: "factory",
      api: (api) => api.get("/api/factory/analytics/direct-expenses", respond(400, { message: "no" })),
    });
    await section(page, "expenses");
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load expenses for this period");
    expect(total()).toBe("—");
  });
});

const SOURCE = {
  periodicInventory: true,
  salesRevenue: 1000,
  salesCost: 600,
  stockMixingAdjustment: 10,
  postedMixingAdjustment: 0,
  mixingVoucherCount: 0,
  legacyMixingLineCount: 0,
  missingMixingDocumentCount: 0,
  offloadedUnpostedPurchaseCount: 0,
  inventoryCostBasisDifference: 0,
  unpostedSupplierOpeningDifference: null,
};
const side = { total: 0, breakdown: [], accounts: [] };
const position = (source: object | undefined, extra: object = {}) => ({
  incomeTotal: 1020,
  expensesTotal: 350,
  netPosition: 80,
  forUs: side,
  onUs: side,
  income: side,
  expenses: { ...side, accounts: [{ name: "Variance", code: "SUPPLIER_SETTLEMENT_VARIANCE", value: 25 }] },
  erpReconciliation: source,
  ...extra,
});

async function openReconciliation(reply: unknown) {
  const page = openAnalytics({
    role: "Developer",
    company: { companyType: "erp" },
    api: (api) => api.get("/api/stats/net-profit", reply as object),
  });
  await section(page, "expenses");
  return page;
}

describe("net position reconciliation", () => {
  it("explains the net position from profit, expenses and adjustments", async () => {
    await openReconciliation(position(SOURCE));
    const card = await screen.findByTestId("analytics-net-position-reconciliation");
    const row = (name: RegExp) => rowText(name, card);
    expect(row(/^Cost Profit/)).toBe("Cost Profit | $400");
    expect(row(/^Operating Expenses/)).toBe("Operating Expenses | -$325");
    expect(row(/\(posted\)/)).toContain("-$25");
    expect(row(/^Stock Adjustment/)).toContain("$10");
    expect(row(/\(unposted\)/)).toContain("—");
    expect(row(/^Other Income/)).toContain("$20");
    expect(row(/^Unexplained/)).toContain("$0");
    expect(row(/^Net Position/)).toBe("Net Position | $80");
    expect(within(card).queryByText(/Do not book a balancing entry/)).toBeNull();
  });

  it("flags unexplained movements and provisional evidence", async () => {
    await openReconciliation(
      position(
        {
          ...SOURCE,
          legacyMixingLineCount: 1,
          missingMixingDocumentCount: 1,
          inventoryQuantityMismatchCount: 1,
          containerCostCorrectionEffect: 3,
          advanceDeductionEffect: 4,
          unpostedSupplierOpeningDifference: 6,
        },
        { expensesTotal: 340, currency: { totalsProvisional: true }, _dashboardData: { status: "stale" } }
      )
    );
    const card = await screen.findByTestId("analytics-net-position-reconciliation");
    expect(card).toHaveTextContent("Do not book a balancing entry to force a match");
    expect(card).toHaveTextContent("using a previous snapshot");
    expect(card).toHaveTextContent("Some mixing vouchers lack stock lines");
    expect(card).toHaveTextContent("Inventory quantities require review");
    expect(card).toHaveTextContent("has not been posted as an expense");
    expect(rowText(/Expense Report Basis/, card)).toContain("$10");
    expect(rowText(/Container Cost Corrections/, card)).toContain("$3");
    expect(rowText(/Salary Advances/, card)).toContain("$4");
  });

  it("compares the day before with the end date for a chosen period", async () => {
    const page = await openReconciliation((request: { query: URLSearchParams }) =>
      request.query.get("toDate") ? position(SOURCE, { netPosition: 30 }) : position(SOURCE)
    );
    await screen.findByTestId("analytics-net-position-reconciliation");
    await page.user.click(screen.getByTestId("analytics-period-filter"));
    await page.user.click(await screen.findByText("Today"));
    expect(await screen.findByText("Change over selected period")).toBeInTheDocument();
    const dates = page.api.callsTo("GET", "/api/stats/net-profit").map((call) => call.query.get("toDate"));
    const [closing, opening] = dates.slice(-2);
    expect(Date.parse(String(closing)) - Date.parse(String(opening))).toBe(86_400_000);
    expect(rowText(/^Net Position Change/)).toBe("Net Position Change | $0");
  });

  it("says when it cannot be shown", async () => {
    await openReconciliation(position(undefined));
    expect(await screen.findByRole("alert")).toHaveTextContent("reconciliation unavailable");
  });

  it("does not apply to a company on another inventory basis", async () => {
    await openReconciliation(position({ ...SOURCE, periodicInventory: false }));
    expect(await screen.findByText(/different inventory accounting basis/)).toBeInTheDocument();
  });

  it("is not offered to other roles", async () => {
    const page = openAnalytics({ role: "Admin", company: { companyType: "erp" } });
    await section(page, "expenses");
    await findAccountCell("Freight");
    expect(page.api.callsTo("GET", "/api/stats/net-profit")).toHaveLength(0);
  });
});
