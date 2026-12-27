/** Net Position page: totals, periods, failures, exports, partner results and the developer's reconciliation. */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureDownloads, workbookBytes } from "../downloads";
import { respond } from "../pageHarness";
import { account, openNetPosition, reconciliation, report, REPORT } from "./netPositionPage";

describe("the report", () => {
  it("shows both sides and folds a side away", async () => {
    const page = openNetPosition();
    expect(await screen.findByText("Total Assets")).toBeInTheDocument();
    expect(screen.getByText("Total Assets").parentElement).toHaveTextContent("$ 1,100");
    expect(screen.getByText("Total Liabilities").parentElement).toHaveTextContent("$ 250");
    const [header] = screen.getAllByRole("button", { name: /What we have|For us|Assets/i });
    await page.user.click(header);
    expect(screen.queryByText("Total Assets")).toBeNull();
    await page.user.click(header);
    expect(screen.getByText("Total Assets")).toBeInTheDocument();
  });

  it("offers a retry when it cannot load", async () => {
    let up = false;
    const page = openNetPosition({
      api: (api) => api.get(REPORT, () => (up ? report() : respond(400, { message: "Ledger is locked" }))),
    });
    expect(await screen.findByText(/Ledger is locked/)).toBeInTheDocument();
    up = true;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Total Assets")).toBeInTheDocument();
  });

  it("keeps the last figures when a refresh fails", async () => {
    let up = true;
    const page = openNetPosition({
      api: (api) => api.get(REPORT, () => (up ? report() : respond(400, { message: "no" }))),
    });
    await screen.findByText("Total Assets");
    up = false;
    await page.user.click(screen.getByTestId("button-refresh"));
    expect(await screen.findByText("Showing the last loaded net position for this period.")).toBeInTheDocument();
    expect(screen.getByText("Total Assets")).toBeInTheDocument();
  });

  it("shows a period as the change between the day before it and its end", async () => {
    const closing = report();
    const opening = report({
      forUs: { ...closing.forUs, accounts: [account(3, "CASH", "Cash", 120, "Till")] },
      onUs: { ...closing.onUs, accounts: [account(12, "OLD", "Suppliers", 50, "Paid off")] },
      forUsTotal: 120,
      onUsTotal: 50,
      netPosition: 70,
    });
    const page = openNetPosition({
      api: (api) => api.get(REPORT, ({ query }) => (query.has("baselineOpening") ? opening : closing)),
    });
    await screen.findByText("Total Assets");
    await page.user.click(screen.getByTestId("period-filter-dropdown"));
    await page.user.click(await screen.findByTestId("period-preset-this-month"));
    expect(await screen.findByText(/change during period/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Till").closest("div")).toHaveTextContent("$ 180"));
    expect(screen.getByText("Paid off").closest("div")).toHaveTextContent("50");
    const dates = page.api.callsTo("GET", REPORT).filter((call) => call.query.has("toDate"));
    const [end, start] = dates.map((call) => call.query.get("toDate") ?? "");
    // The balance the day before the first of the month is where the period starts.
    const first = new Date(`${end.slice(0, 7)}-01T00:00:00Z`);
    expect(start).toBe(new Date(first.getTime() - 86_400_000).toISOString().slice(0, 10));
    await page.user.click(screen.getByTestId("button-clear-date"));
    expect(await screen.findByText("Total Assets")).toBeInTheDocument();
    expect(screen.queryByTestId("button-clear-date")).toBeNull();
  });

  it("warns that totals are provisional while old foreign entries have no rate", async () => {
    openNetPosition({
      api: (api) =>
        api.get(
          REPORT,
          report({
            currency: {
              rateConvention: "units per USD",
              nativeDebitByCurrency: { EUR: "12.00" },
              nativeCreditByCurrency: {},
              historicalBaseDebitTotal: "0",
              historicalBaseCreditTotal: "0",
              unresolvedLegacyEntryCount: 3,
              unresolvedLegacyRawNet: "0",
              totalsProvisional: true,
            },
          })
        ),
    });
    const card = await screen.findByTestId("net-position-currency-context");
    expect(card).toHaveTextContent(/Provisional.*EUR debit 12\.00.*3 legacy foreign-currency entries/);
  });
});

describe("a supplier partner", () => {
  it("shows its equity and this month's realized profit", async () => {
    openNetPosition({
      company: { companyType: "supplier_partner" },
      api: (api) =>
        api.get(
          REPORT,
          report({
            equity: { total: -400, accounts: [account(20, "EQ", "Equity", -400, "Partner capital")] },
            spPosProfit: 75,
            spPosProfitPeriodStartDate: "2026-12-01",
            spPosProfitAsOfDate: null,
          })
        ),
    });
    const equity = (await screen.findByText("Net Equity Balance")).parentElement;
    expect(equity).toHaveTextContent("$ 400Cr");
    const profit = screen.getByTestId("card-sp-pos-profit");
    expect(profit).toHaveTextContent("$ 75");
    expect(profit).toHaveTextContent("(2026-12-01 to today)");
  });
});

describe("the developer's reconciliation", () => {
  it("lists only the adjustments that apply and ends at the Net Position", async () => {
    openNetPosition({
      role: "Developer",
      api: (api) =>
        api.get(
          REPORT,
          report({
            erpReconciliation: reconciliation({
              capitalizedReceiptCharges: 11,
              containerCostCorrectionEffect: 12,
              advanceDeductionEffect: 13,
              salesInventoryCost: 590,
              linkedReceiptValuationDifference: 14,
              inventoryExcludedAnomalyValue: -15,
              unpostedSupplierOpeningDifference: 16,
              legacyMixingLineCount: 2,
              missingMixingDocumentCount: 1,
              offloadedUnpostedPurchaseCount: 4,
              stockMixingAdjustment: 17,
            }),
          })
        ),
    });
    const card = await screen.findByTestId("erp-operating-reconciliation");
    const row = (label: string) => within(card).getByText(label).parentElement;
    expect(row("Cost Profit")).toHaveTextContent("400");
    expect(row("Operating Expenses")).toHaveTextContent("-");
    expect(row("Import Charges Included in Inventory")).toHaveTextContent("11");
    expect(row("Operating Result")).toHaveTextContent("351");
    expect(row("Stock Adjustment")).toHaveTextContent("17");
    expect(row("Recorded vs Exact Sales Cost")).toHaveTextContent("10");
    expect(row("Excluded Inventory Value Effect")).toHaveTextContent("15");
    expect(row("Supplier Settlement Difference (unposted)")).toHaveTextContent("16");
    expect(row("Net Position")).toHaveTextContent("850");
    expect(card).toHaveTextContent(/2 legacy stock lines use saved document cost; 1/);
  });

  it("stays short for a company without a periodic inventory", async () => {
    openNetPosition({
      role: "Developer",
      api: (api) => api.get(REPORT, report({ erpReconciliation: reconciliation({ periodicInventory: false }) })),
    });
    const card = await screen.findByTestId("erp-operating-reconciliation");
    expect(within(card).getByText("Stock Adjustment")).toBeInTheDocument();
    expect(within(card).queryByText("Cost Profit")).toBeNull();
  });
});

describe("exports", () => {
  let downloads: ReturnType<typeof captureDownloads>;
  beforeEach(() => (downloads = captureDownloads()));
  afterEach(() => downloads.restore());
  const FULL = "/api/stats/net-position-excel";
  const MONTHLY = "/api/reports/net-position-monthly-excel";

  it("downloads current balances, and a year of months, with matching file names", async () => {
    const file = () => respond(200, workbookBytes(), { "Content-Type": "application/octet-stream" });
    const page = openNetPosition({ api: (api) => api.get(FULL, file).get(MONTHLY, file) });
    await screen.findByText("Total Assets");
    for (const item of ["button-export-excel", "button-export-monthly-excel"]) {
      await page.user.click(screen.getByTestId("button-actions-menu"));
      await page.user.click(await screen.findByTestId(item));
    }
    await waitFor(() => expect(downloads.files).toHaveLength(2));
    expect(page.api.callsTo("GET", FULL)[0].query.toString()).toBe("");
    const months = page.api.callsTo("GET", MONTHLY)[0].query;
    expect(Number(months.get("endDate")?.slice(0, 4)) - Number(months.get("startDate")?.slice(0, 4))).toBe(1);
    expect(downloads.names()[1]).toContain(months.get("startDate"));
  });

  it("says why an export failed", async () => {
    const page = openNetPosition({ api: (api) => api.get(FULL, respond(400, { message: "Too many rows" })) });
    await screen.findByText("Total Assets");
    await page.user.click(screen.getByTestId("button-actions-menu"));
    await page.user.click(await screen.findByTestId("button-export-excel"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(downloads.files).toHaveLength(0);
  });
});
