/** The dashboard: headline figures, the accounts a person pins to it, factory floor and rental cash. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import Dashboard from "@/pages/dashboard/Dashboard";
import { getGreeting } from "@/pages/dashboard/utils";
import { choose, menu } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const CASH = "/api/dashboard-cash-accounts";
const PAYABLE = "/api/dashboard-payable-accounts";
const section = (total: number, name: string) => ({ total, breakdown: [{ name, value: total }], accounts: [] });
const profit = {
  totalIncome: 900,
  forUsTotal: 750,
  forUs: section(750, "Cash and bank"),
  onUsTotal: 250,
  onUs: section(250, "Suppliers"),
  expensesTotal: 120,
  expenses: section(120, "Rent"),
  netPosition: 380,
  netPositionLabel: "In profit",
};
const cycleParts = [
  "supplierBalance",
  "stockOtwValue",
  "dutyAgentBalance",
  "transporterAgentBalance",
  "loansBalance",
  "cashBalance",
  "bankBalance",
  "directExpenseBalance",
  "indirectExpenseBalance",
  "incomeBalance",
  "stockOnFloorValue",
  "cogsBalance",
  "payrollExpenseBalance",
  "salaryAdvancesBalance",
  "payrollLiabilitiesBalance",
];
const cycle = {
  netImportCycleBalance: 77,
  components: { ...Object.fromEntries(cycleParts.map((key) => [key, 0])), supplierBalance: -41, cashBalance: 42 },
};
const cash = (id: number, accountId: number, name: string, balance: number, accountType = "ledger") => ({
  id,
  accountType,
  accountId,
  displayOrder: id,
  account: { id: accountId, code: "", name, type: accountType, balance, currentBalance: balance },
});
const listed = (type: string, accountId: number, name: string) => ({
  id: `${type}-${accountId}`,
  accountId,
  type,
  code: "",
  name,
  balance: 0,
});

const kpis = {
  openingStockKg: "1500",
  closingStockKg: "900",
  balesPressedToday: 2,
  kgsUsedToday: "600",
  totalBaleWeightToday: "580",
  categories: [{ name: "Summer", count: 2, totalKg: 580 }],
  balesDetail: [
    {
      id: 1,
      baleCode: "B-1",
      productName: "Shirts",
      category: "Summer",
      weightKg: "290.04",
      pressedAt: null,
      status: "in_stock",
    },
    {
      id: 2,
      baleCode: "B-2",
      productName: null,
      category: null,
      weightKg: "290",
      pressedAt: null,
      status: "in_stock",
    },
  ],
};

function openPage(options: RenderPageOptions = {}) {
  return renderPage(<Dashboard />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get("/api/stats/net-profit", profit);
      api.get("/api/stats/import-cycle-balance", cycle);
      api.get(CASH, [cash(1, 5, "Main cash", 300), cash(2, 6, "Shop till", 50)]);
      api.get(PAYABLE, [
        { id: 7, accountId: 70, code: "", name: "Freight due", balance: -80 },
        { id: 8, accountId: 71, code: "", name: "Rent due", balance: 20 },
      ]);
      api.get("/api/accounts/all", [
        listed("ledger", 5, "Main cash"),
        listed("ledger", 9, "Petty cash"),
        listed("bank", 9, "City bank"),
        listed("supplier", 9, "Sofa maker"),
      ]);
      api.get("/api/accounts/all-ledger", [
        { id: 70, accountId: 70, code: "", name: "Freight due", balance: 0 },
        { id: 72, accountId: 72, code: "", name: "Customs due", balance: 0 },
      ]);
      api.get("/api/factory/dashboard-kpis", kpis);
      options.api?.(api);
    },
  });
}

describe("the figures", () => {
  it("shows the position, its parts and what is available against what is due", async () => {
    const page = openPage();
    expect(await screen.findByText("Total Assets")).toBeInTheDocument();
    expect(screen.getByTestId("kpi-net-position")).toHaveTextContent(/380/);
    expect(screen.getByTestId("kpi-total-income")).toHaveTextContent(/900/);
    expect(screen.getByText("Assets 75%")).toBeInTheDocument();
    expect(screen.getByText("Liabilities 25%")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("text-total-available")).toHaveTextContent(/350/));
    // Rent was paid in advance: it is shown as such and is not part of what is owed.
    expect(screen.getByTestId("text-payable-7")).toHaveTextContent(/^\D*80/);
    expect(screen.getByTestId("text-payable-8")).toHaveTextContent(/-.*20|\(.*20/);
    expect(screen.getByTestId("text-total-payable")).toHaveTextContent(/80/);
    expect(screen.getByTestId("text-net-position")).toHaveTextContent(/270/);
    expect(page.api.callsTo("GET", "/api/stats/net-profit")[0].query.get("stockAdjustments")).toBe("1");
    await page.user.click(screen.getByTestId("kpi-net-position"));
    expect(page.path()).toBe("/net-position-details");
  });

  it("says when the position cannot be read, and reads it again", async () => {
    const page = openPage({ api: (api) => api.get("/api/stats/net-profit", respond(403, {})) });
    expect(await screen.findByText("Some financial data is unavailable", {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByTestId("kpi-net-position")).toHaveTextContent("Unavailable");
    page.api.get("/api/stats/net-profit", {
      ...profit,
      netPosition: -10,
      forUsTotal: 0,
      onUsTotal: 0,
      currency: {
        rateConvention: "TRANSACTION_PER_BASE",
        nativeDebitByCurrency: { EUR: "12.00" },
        unresolvedLegacyEntryCount: 1,
        totalsProvisional: true,
      },
    });
    await page.user.click(screen.getByRole("button", { name: "Retry financial data" }));
    expect(await screen.findByTestId("net-position-currency-warning")).toHaveTextContent(/1 legacy.*entry remains/);
    expect(screen.getByTestId("net-position-currency-summary")).toHaveTextContent("EUR 12.00");
    expect(screen.getByText("Assets 50%")).toBeInTheDocument();
  }, 15000);

  it("opens the parts of the import cycle and closes them", async () => {
    const page = openPage();
    await waitFor(() => expect(screen.getByTestId("kpi-import-cycle-balance")).toHaveTextContent(/Balanced/));
    await page.user.click(screen.getByTestId("kpi-import-cycle-balance"));
    expect(screen.getByText("Duty Agent")).toBeInTheDocument();
    expect(screen.getByText("Net Imbalance").parentElement).toHaveTextContent(/77/);
    await page.user.click(screen.getByTestId("button-close-cycle-breakdown"));
    expect(screen.queryByText("Net Imbalance")).toBeNull();
  });

  it("says when the import cycle cannot be read", async () => {
    openPage({ api: (api) => api.get("/api/stats/import-cycle-balance", respond(403, {})) });
    expect(await screen.findByText("Could not load cycle data", {}, { timeout: 8000 })).toBeInTheDocument();
  }, 10000);
});

describe("the accounts on the dashboard", () => {
  it("adds the bank account that was picked, not a ledger account with the same number", async () => {
    const page = openPage({ api: (api) => api.post(CASH, { id: 3 }) });
    await page.user.click(await screen.findByTestId("button-add-cash-account"));
    expect(screen.getByTestId("button-save-cash-account")).toBeDisabled();
    await page.user.click(screen.getByTestId("select-account"));
    const offered = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(offered).toEqual(["City bank", "Petty cash"]);
    await page.user.click(screen.getByRole("option", { name: "City bank" }));
    expect(screen.getByTestId("select-account")).toHaveTextContent("City bank");
    await page.user.click(screen.getByTestId("button-save-cash-account"));
    expect(await screen.findByText("Account added to dashboard")).toBeInTheDocument();
    expect(page.sent("POST", CASH)).toEqual([{ accountType: "bank", accountId: 9 }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the dialog open when adding is refused, and removes an account", async () => {
    const page = openPage({
      api: (api) => {
        api.post(CASH, respond(409, { message: "Already pinned" }));
        api.delete(`${CASH}/1`, { success: true });
        api.delete(`${CASH}/2`, respond(409, { message: "Locked till" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-remove-cash-account-1"));
    expect(await screen.findByText("Account removed from dashboard")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-remove-cash-account-2"));
    expect(await screen.findByText("Locked till")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-cash-account"));
    await choose(page, "select-account", "Petty cash");
    await page.user.click(screen.getByTestId("button-save-cash-account"));
    expect(await screen.findByText("Already pinned")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("adds and removes what has to be paid", async () => {
    const page = openPage({
      api: (api) => {
        api.post(PAYABLE, { id: 9 });
        api.delete(`${PAYABLE}/7`, { success: true });
        api.delete(`${PAYABLE}/8`, respond(409, { message: "Locked payable" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-add-payable-account"));
    await choose(page, "select-payable-account", "Customs due");
    await page.user.click(screen.getByTestId("button-save-payable-account"));
    expect(await screen.findByText("Payable account added to dashboard")).toBeInTheDocument();
    expect(page.sent("POST", PAYABLE)).toEqual([{ accountId: 72 }]);
    await page.user.click(await screen.findByTestId("button-remove-payable-account-7"));
    await page.user.click(screen.getByTestId("button-remove-payable-account-8"));
    expect(await screen.findByText("Locked payable")).toBeInTheDocument();
    page.api.post(PAYABLE, respond(409, { message: "Not allowed here" }));
    await page.user.click(screen.getByTestId("button-add-payable-account"));
    await choose(page, "select-payable-account", "Customs due");
    await page.user.click(screen.getByTestId("button-save-payable-account"));
    expect(await screen.findByText("Not allowed here")).toBeInTheDocument();
  });

  it("changes the order with the buttons and by dragging", async () => {
    const page = openPage({
      api: (api) => {
        api.patch(`${CASH}/reorder`, { success: true });
        api.patch(`${PAYABLE}/reorder`, { success: true });
      },
    });
    const till = await screen.findByTestId("cash-account-row-2");
    await page.user.click(within(till).getByRole("button", { name: /up/i }));
    await waitFor(() => expect(page.sent("PATCH", `${CASH}/reorder`)).toEqual([{ orderedIds: [2, 1] }]));
    fireEvent.dragStart(screen.getByTestId("payable-account-row-7"));
    fireEvent.dragOver(screen.getByTestId("payable-account-row-8"));
    fireEvent.drop(screen.getByTestId("payable-account-row-8"));
    await waitFor(() => expect(page.sent("PATCH", `${PAYABLE}/reorder`)).toEqual([{ orderedIds: [8, 7] }]));
    await page.user.click(within(screen.getByTestId("cash-account-row-1")).getByRole("button", { name: /down/i }));
    await page.user.click(within(screen.getByTestId("payable-account-row-7")).getByRole("button", { name: /down/i }));
    await waitFor(() => expect(page.sent("PATCH", `${PAYABLE}/reorder`)).toHaveLength(2));
  });

  it("lets a viewer look but not change anything", async () => {
    const page = openPage({ role: "View Only" });
    const row = await screen.findByTestId("cash-account-row-1");
    await waitFor(() => expect(screen.getByTestId("button-add-cash-account")).toBeDisabled());
    expect(screen.getByTestId("button-remove-cash-account-1")).toBeDisabled();
    expect(screen.getByTestId("button-add-payable-account")).toBeDisabled();
    expect(within(row).queryByRole("button", { name: /down/i })).toBeNull();
    fireEvent.dragStart(row);
    fireEvent.drop(screen.getByTestId("cash-account-row-2"));
    expect(page.writes()).toEqual([]);
    expect(screen.queryByTestId("button-quick-actions")).toBeNull();
  });

  it("says when the pinned accounts cannot be read or there are none", async () => {
    const page = openPage({
      api: (api) => {
        api.get(CASH, []);
        api.get(PAYABLE, []);
      },
    });
    expect(await screen.findAllByText("No accounts added yet")).toHaveLength(2);
    page.unmount();
    openPage({
      api: (api) => {
        api.get(CASH, respond(403, {}));
        api.get(PAYABLE, respond(403, {}));
      },
    });
    await waitFor(() => expect(screen.getAllByText("Error loading accounts")).toHaveLength(2), { timeout: 8000 });
  }, 12000);
});

describe("quick actions", () => {
  it.each([
    ["erp", "quick-action-payment", "/vouchers"],
    ["erp", "quick-action-receipt", "/vouchers"],
    ["erp", "quick-action-journal", "/vouchers"],
    ["erp", "quick-action-reports", "/sales-report"],
    ["erp", "quick-action-inventory", "/location-inventory"],
    ["properties", "quick-action-payment", "/properties/vouchers"],
    ["properties", "quick-action-inventory", "/properties/stock"],
    ["factory", "quick-action-press-bale", "/factory/press-bale"],
    ["factory", "quick-action-stock-adj", "/factory/stock-adjustment"],
    ["factory", "quick-action-factory-inventory", "/factory/location-inventory"],
  ] as const)("in %s, %s opens %s", async (appMode, item, path) => {
    const page = openPage({ appMode, company: { companyType: appMode } });
    await screen.findByTestId("button-quick-actions");
    await menu(page, "button-quick-actions", item);
    await waitFor(() => expect(page.path().split("?")[0]).toBe(path));
  });
});

describe("the factory floor", () => {
  const factory = { appMode: "factory", company: { companyType: "factory" } } as const;

  it("opens today's bales and categories", async () => {
    const page = openPage(factory);
    await waitFor(() => expect(screen.getByTestId("kpi-opening-stock")).toHaveTextContent("1,500 kg"));
    expect(screen.queryByTestId("text-total-available")).toBeNull();
    await page.user.click(screen.getByTestId("kpi-bales-pressed"));
    expect(screen.getByText("B-1").parentElement).toHaveTextContent("B-1Shirts290.0 kg");
    expect(screen.getByText("B-2").parentElement).toHaveTextContent("B-2—290.0 kg");
    await page.user.click(screen.getByTestId("button-close-bales"));
    expect(screen.queryByText("B-1")).toBeNull();
    await page.user.click(screen.getByTestId("kpi-categories"));
    expect(screen.getByText("Summer").parentElement).toHaveTextContent("Summer2 bales580 kg");
    await page.user.click(screen.getByTestId("button-close-categories"));
    expect(screen.queryByText("Summer")).toBeNull();
  });

  it("says when nothing was pressed today", async () => {
    const empty = { ...kpis, closingStockKg: "0", balesPressedToday: 0, categories: [], balesDetail: [] };
    const page = openPage({ ...factory, api: (api) => api.get("/api/factory/dashboard-kpis", empty) });
    await waitFor(() => expect(screen.getByTestId("kpi-closing-stock")).toHaveTextContent("0 kg"));
    await page.user.click(screen.getByTestId("kpi-bales-pressed"));
    await page.user.click(screen.getByTestId("kpi-categories"));
    expect(screen.getByText("No bales pressed today")).toBeInTheDocument();
    expect(screen.getByText("No categories today")).toBeInTheDocument();
  });
});

describe("rental cash", () => {
  const SUMMARY = "/api/properties/rental/payments";
  const summary = (differenceCents: number) => ({
    rentAndCashBalance: 50000,
    depositBalance: 20000,
    cashReconciliation: {
      accounts: [{ id: 4, name: "Rental cash box", balanceCents: 60000 }],
      incomeId: 11,
      depositId: 12,
      moneyUsedCents: 5000,
      otherCashCents: 0,
      historicalGuaranteesCents: 1000,
      receivedCents: 70000,
      accountedCents: 70000 - differenceCents,
      differenceCents,
    },
  });
  const rentals = { appMode: "properties", company: { id: 13, companyType: "properties" } } as const;

  it.each([
    [0, "Balanced"],
    [4000, "Cash not yet accounted for"],
    [-4000, "Accounted cash exceeds rental income and guarantees"],
  ])("names a difference of %i cents", async (difference, text) => {
    const page = openPage({ ...rentals, api: (api) => api.get(SUMMARY, summary(difference)) });
    expect(await screen.findByText(text)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Open account statement for Rental income" }));
    expect(page.path()).toMatch(/^\/properties\/accounts/);
  });

  it("does not guess when the balances could not be verified", async () => {
    const page = openPage({
      ...rentals,
      api: (api) => api.get(SUMMARY, { rentAndCashBalance: null, depositBalance: null, cashReconciliation: null }),
    });
    expect(await screen.findByText(/^Reconciliation unavailable/)).toBeInTheDocument();
    page.api.get(SUMMARY, summary(0));
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByTestId("rental-cash-difference")).toHaveTextContent("$0");
  });
});

it.each([
  [9, "Good morning"],
  [13, "Good afternoon"],
  [20, "Good evening"],
])("greets at %i o'clock with %s", (hour, greeting) => {
  expect(getGreeting(new Date(2026, 0, 5, hour))).toBe(greeting);
});
