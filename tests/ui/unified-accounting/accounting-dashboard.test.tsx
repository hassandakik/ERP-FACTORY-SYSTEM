/** The unified accounting dashboard: booked position, results, the stock comparison, controls and the CSV file. */
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond } from "../pageHarness";
import type { FakeHandler } from "../fakeApi";
import { captureDownloads } from "../downloads";
import UnifiedAccountingDashboard from "@/pages/unified-accounting-dashboard/UnifiedAccountingDashboard";
import type { Dashboard } from "@/pages/unified-accounting-dashboard/UnifiedAccountingDashboardTypes";

const ENDPOINT = "/api/accounting/unified-dashboard";
const zero = { cash_and_banks: "0", customer_and_party: "0", recognized_inventory: "0", fixed_assets: "0", other: "0" };
const line = (name: string, amountUsd: string, over = {}) => ({
  kind: "ledger",
  id: 1,
  code: "1000",
  name,
  accountType: "asset",
  category: "asset",
  amountUsd,
  openingSideAssumed: false,
  currentSourceIsMutable: false,
  ...over,
});

function dashboard(over: Partial<Dashboard> = {}): Dashboard {
  return {
    companyId: 1,
    asOfDate: "2026-12-06",
    fromDate: "2026-01-01",
    currency: "USD",
    presentation: "STANDALONE_BOOKED_NOT_GROUP_CONSOLIDATED",
    source: "posted",
    financialPosition: {
      assetsUsd: "9000",
      liabilitiesUsd: "4000",
      netAssetsUsd: "5000",
      equityIncludingEarningsUsd: "4950",
      reportedBalanceSheetDifferenceUsd: "50",
      unexplainedDifferenceUsd: "20",
      trialBalanceDifferenceUsd: "7",
      cashAndBanksUsd: "1500",
      liabilitiesAndEquityUsd: "8950",
      assetClasses: { ...zero, cash_and_banks: "1500", fixed_assets: "7500" },
      liabilityClasses: { ...zero, other: "4000" },
      unclassifiedUsd: "30",
      unclassifiedAccounts: 1,
      isBalanced: false,
    },
    performance: {
      salesRevenueUsd: "2000",
      otherIncomeUsd: "15",
      costOfSalesUsd: "1200",
      operatingExpensesUsd: "300",
      grossProfitUsd: "800",
      netProfitUsd: "515",
      recognizedCashMovementUsd: "-75",
      cashFlowClassificationDifferenceUsd: "3",
    },
    controls: {
      certified: false,
      trialBalanceBalanced: false,
      perpetualPostingGloballyReady: false,
      blockers: ["Trial balance is not balanced"],
      warnings: ["One opening side was assumed"],
    },
    operations: {
      requestedValuationBasis: "cost",
      financialStatementValuationBasis: "historical_booked_cost",
      perpetualStockLedgerActiveAsOf: false,
      cutover: null,
      erpStock: null,
      factoryStock: null,
      bookedStockAssetUsd: "0",
      managementCostCandidateUsd: null,
      managementCostCandidateBasis: "NOT_LOADED",
      managementSellingValueUsd: null,
      managementSellingValueAvailableIn: "factory",
      glToOperationalAtCost: [],
      operationalAmountsAddedToBookedNetAssets: false,
      completeness: {
        factoryHistoricalValuationAvailable: false,
        erpHistoricalValuationAvailable: true,
        stockCostFullyValued: false,
      },
      warnings: [],
    },
    drilldown: {
      topAssetAccounts: [line("Warehouse", "7500", { openingSideAssumed: true })],
      topLiabilities: [],
      topRevenueAccounts: [line("Bale sales", "2000")],
      topCostAccounts: [],
      topExpenses: [],
    },
    disclosures: ["Only posted vouchers are counted"],
    reportStatus: "PROVISIONAL_NOT_CERTIFIED",
    historicalFx: {
      ready: false,
      legacyCompatibilityMode: false,
      unresolvedEntryCount: 4,
      unresolvedVoucherCount: 2,
      unresolvedLedgerOpeningCount: 0,
      unresolvedBankOpeningCount: 0,
      unresolvedCustomerOpeningCount: 0,
      unresolvedSupplierOpeningCount: 0,
      certified: false,
      caveat: "Rates are as recorded",
    },
    ...over,
  };
}

const withStock = (over: Partial<Dashboard["operations"]> = {}): Dashboard => ({
  ...dashboard(),
  operations: {
    ...dashboard().operations,
    erpStock: {
      costUsd: "650",
      subLedgerSignedUsd: "650",
      asOfBasis: "current",
      shortageValueUsd: "0",
      unitemizedMovementValueUsd: "0",
      anomalousRows: 0,
      locations: 2,
    },
    factoryStock: {
      rawUsd: "100",
      wipUsd: "40",
      finishedUsd: "210",
      totalUsd: "350",
      unvaluedCount: 3,
      unvaluedSample: [],
      reservedForOrders: { bales: 5, cost: "50" },
      soldNotInvoiced: { bales: 2, cost: "20" },
      basis: "CURRENT_COST_ONLY",
    },
    managementCostCandidateUsd: "1000",
    managementCostCandidateBasis: "CURRENT_COST_MEMO",
    glToOperationalAtCost: [
      {
        accountCode: "1300",
        bookedGlUsd: "600",
        operationalCostUsd: "650",
        differenceUsd: "-50",
        comparable: true,
        reason: "Active cutover",
      },
      {
        accountCode: "1310",
        bookedGlUsd: "80",
        operationalCostUsd: null,
        differenceUsd: null,
        comparable: false,
        reason: "No dated cost",
      },
    ],
    warnings: ["Factory costs are current"],
    ...over,
  },
});

const open = (reply: FakeHandler, route = "/accounting/dashboard") => {
  window.history.replaceState(null, "", route);
  return renderPage(<UnifiedAccountingDashboard />, { route, api: (api) => api.get(ENDPOINT, reply) });
};
const amount = (label: string) => screen.getAllByText(label)[0].parentElement;

describe("Unified accounting dashboard", () => {
  it("shows the booked position with its difference left visible", async () => {
    const page = open(dashboard());
    expect(await screen.findByText("Posted accounting net position")).toBeInTheDocument();
    expect(amount("Booked net assets")).toHaveTextContent("5,000.00 USD");
    expect(amount("Cash movement (posted)")).toHaveTextContent("-75.00 USD");
    expect(amount("Residual after separately displaying unclassified accounts")).toHaveTextContent("20.00");
    expect(screen.getByText(/1 accounting blocker\(s\)/)).toBeInTheDocument();
    expect(Object.fromEntries(page.api.callsTo("GET", ENDPOINT)[0].query)).toEqual({
      valuationBasis: "cost",
      includeOperational: "false",
    });
    await page.user.click(screen.getByRole("button", { name: "Open financial statements" }));
    await waitFor(() => expect(page.path()).toBe("/accounting/statements"));
  });

  it("shows results and the largest accounts behind them", async () => {
    const page = open(dashboard());
    await page.user.click(await screen.findByRole("tab", { name: "Income & costs" }));
    expect(await screen.findByText("Period recognized revenue and expenses")).toBeInTheDocument();
    expect(amount("Net booked result")).toHaveTextContent("515.00");
    expect(screen.getByRole("row", { name: /Bale sales/ })).toHaveTextContent("2,000.00");
    expect(screen.getAllByText("No booked amounts in this section")).toHaveLength(2);
    await page.user.click(screen.getByRole("button", { name: "Full profit & loss" }));
    await waitFor(() => expect(page.path()).toBe("/accounting/statements"));
  });

  it("loads the stock comparison only when asked, and compares only what can be compared", async () => {
    const page = open(({ query }) => (query.get("includeOperational") === "true" ? withStock() : dashboard()));
    await page.user.click(await screen.findByRole("tab", { name: "Stock & management bridge" }));
    expect(screen.queryByText("ERP stock at current recorded cost")).toBeNull();
    await page.user.click(await screen.findByRole("button", { name: "Load operational stock at recorded cost" }));
    expect(await screen.findByText("ERP stock at current recorded cost")).toBeInTheDocument();
    expect(amount("Factory stock cost total (current only)")).toHaveTextContent("350.00");
    expect(amount("ERP + Factory operational cost (current-date memo only)")).toHaveTextContent("1,000.00");
    expect(screen.getByText(/Factory has 3 unvalued raw\/mix\/bale cost sources/)).toBeInTheDocument();
    expect(screen.getByText(/5 reserved\/open-order bales and 2 sold-not-invoiced bales/)).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /1300/ })).toHaveTextContent("-50.00");
    expect(screen.getByRole("row", { name: /1310/ })).toHaveTextContent("Not comparable");
    await page.user.click(screen.getByRole("button", { name: "Open existing management Net Position" }));
    await waitFor(() => expect(page.path()).toBe("/net-position-details"));
  });

  it.each([
    ["WITHHELD_MIXED_DATES", /ERP value is historical, but the Factory value is current/],
    ["WITHHELD_INCOMPLETE_COST", /ERP or Factory cost evidence is incomplete/],
  ] as const)("explains a withheld combined stock cost (%s)", async (basis, reason) => {
    open(
      withStock({ managementCostCandidateUsd: null, managementCostCandidateBasis: basis }),
      "/accounting/dashboard?tab=stock"
    );
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.queryByText("ERP + Factory operational cost (current-date memo only)")).toBeNull();
  });

  it("lists the controls, blockers and missing exchange rates, and leads to the reviews", async () => {
    const page = open(dashboard(), "/accounting/dashboard?tab=controls");
    expect(await screen.findByText("Trial balance is not balanced")).toBeInTheDocument();
    expect(amount("Trial balance difference")).toHaveTextContent("7.00");
    expect(screen.getByText(/4 source line\(s\) missing historical USD base/)).toBeInTheDocument();
    expect(screen.getByText("(opening side assumed)")).toBeInTheDocument();
    expect(screen.getByText("Only posted vouchers are counted")).toBeInTheDocument();
    for (const [name, path] of [
      ["Fiscal closing controls", "/accounting/fiscal-review"],
      ["Historical accounting", "/accounting/history"],
      ["Detailed statement", "/accounting/statements"],
      ["Intercompany workpaper", "/accounting/consolidation"],
    ]) {
      await page.user.click(screen.getByRole("button", { name }));
      await waitFor(() => expect(page.path()).toBe(path));
    }
  });

  it("withholds figures that belong to another company", async () => {
    open(dashboard({ companyId: 2 }));
    expect(await screen.findByText("Accounting figures unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Booked net assets")).toBeNull();
    expect(screen.getByRole("button", { name: /CSV/ })).toBeDisabled();
  });

  it("shows a failed load with a working Retry", async () => {
    let calls = 0;
    const page = open(() => (calls++ === 0 ? respond(500, { message: "Ledger offline" }) : dashboard()));
    expect(await screen.findByText("Ledger offline")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Posted accounting net position")).toBeInTheDocument();
  });

  it("downloads the figures as CSV, marked provisional", async () => {
    const downloads = captureDownloads();
    try {
      const page = open(dashboard());
      await screen.findByText("Posted accounting net position");
      await page.user.click(
        within(screen.getByTestId("unified-accounting-dashboard")).getByRole("button", { name: /CSV/ })
      );
      await waitFor(() => expect(downloads.files).toHaveLength(1));
      const text = await downloads.files[0].blob.text();
      expect(text).toContain('"Booked net assets","5000"');
      expect(text).toContain('"ERP operational cost (separate memo)","NOT_LOADED"');
      expect(text).toContain('"Control status","PROVISIONAL - NOT CERTIFIED"');
    } finally {
      downloads.restore();
    }
  });
});
