/** Historical accounting: the ledger as it stands for an earlier date, and what is not known about that date. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import HistoricalAccounting from "@/pages/historical/HistoricalAccounting";
import type { Stock, Workpaper } from "@/pages/historical/useHistoricalAccountingStateTypes";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const REPORT = "/api/accounting/history/report";
const STOCK = "/api/accounting/history/erp-stock";
type Voucher = Workpaper["postingEvidence"]["documents"][number];
type Row = Workpaper["balance"]["rows"][number];

const row = (over: Partial<Row>): Row => ({
  kind: "ledger",
  id: 1,
  code: "1000",
  name: "Cash",
  accountType: "Asset",
  openingDebit: "10.00",
  openingCredit: "0.00",
  periodDebit: "5.00",
  periodCredit: "0.00",
  closingDebit: "15.00",
  closingCredit: "0.00",
  deleted: false,
  ...over,
});
const voucher = (over: Partial<Voucher>): Voucher => ({
  id: 1,
  voucher_number: "PV-1",
  voucher_type: "Payment",
  booked_on: "2026-03-01",
  created_on: "2026-03-01",
  deleted_on: null,
  currency: "USD",
  source_module: "erp",
  debit_base: "50.00",
  credit_base: "50.00",
  posted_now: true,
  late_created: false,
  later_retired: false,
  ...over,
});

const report: Workpaper = {
  companyId: 1,
  asOfDate: "2026-03-31",
  fromDate: "2026-01-01",
  businessDate: "2026-06-15",
  basis: "RETROSPECTIVE_EFFECTIVE_DATE",
  balance: {
    balanced: true,
    unexplainedDifferenceUsd: "0.00",
    openingSidesAssumed: 2,
    totals: {
      openingDebit: "10.00",
      openingCredit: "10.00",
      periodDebit: "5.00",
      periodCredit: "5.00",
      closingDebit: "15.00",
      closingCredit: "15.00",
    },
    differenceComponents: { openingBalances: "0", singleSidedStockVouchers: "0", otherUnbalancedVouchers: "0" },
    rows: [
      row({}),
      row({
        kind: "customer",
        id: 2,
        code: null,
        name: "Kasama",
        accountType: null,
        closingDebit: "0.00",
        closingCredit: "15.00",
      }),
      row({ id: 3, code: "9999", name: "Unused", closingDebit: "0.00" }),
    ],
  },
  pnl: {
    incomeUsd: "700.00",
    costOfSalesUsd: "400.00",
    otherExpensesUsd: "100.00",
    profitBeforeOtherEliminationsUsd: "200.00",
    excludesClosingJournals: true,
    historicalAccountClassificationVerified: false,
  },
  postingEvidence: {
    totals: {
      documents: 3,
      currentlyLive: 2,
      lateCreated: 1,
      retiredAfterDate: 1,
      retiredBeforeDate: 0,
      lateCreatedDebitsUsd: "50.00",
      lateCreatedCreditsUsd: "50.00",
      currentlyLiveDebitsUsd: "100.00",
      currentlyLiveCreditsUsd: "100.00",
    },
    documents: [
      voucher({}),
      voucher({ id: 2, voucher_number: "PV-2", created_on: "2026-05-01", late_created: true, source_module: null }),
      voucher({ id: 3, voucher_number: "PV-3", deleted_on: "2026-05-02", later_retired: true, posted_now: false }),
    ],
    sampleLimit: 200,
    truncated: true,
  },
  reconciliationEvidence: {
    items: [
      { source: "cash_bank_statement_imports", total: 9, recordedAfterAsOf: 3, voidedCurrently: 2, voidedAfterAsOf: 1 },
    ],
    isPostingLedger: false,
  },
  sourceAvailability: { rentalContracts: "current_terms_not_historical_versions" },
  reliability: {
    financialTotals: "x",
    historicalKnowledgeAtDate: "x",
    certified: false,
    blockers: ["Old edits are not kept"],
    warnings: ["Names are the current ones"],
  },
  historicalFx: {
    ready: false,
    legacyCompatibilityMode: true,
    unresolvedEntryCount: 0,
    unresolvedVoucherCount: 0,
    unresolvedLedgerOpeningCount: 0,
    unresolvedBankOpeningCount: 0,
    unresolvedCustomerOpeningCount: 0,
    unresolvedSupplierOpeningCount: 0,
    note: "Rates were not kept before 2025",
    certified: false,
  },
};
const stock: Stock = {
  asOfDate: "2026-03-31",
  mode: "REPLAY",
  report: { total: "8800.00", subLedgerTotal: "8790.00" },
  certified: false,
  caveats: ["Open transfers are left out"],
};

async function openHistory(options: RenderPageOptions = {}) {
  const page = renderPage(<HistoricalAccounting />, {
    route: "/accounting/history",
    ...options,
    api: (api) => {
      api.get(REPORT, report);
      api.get(STOCK, stock);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
  await screen.findByRole("heading", { name: "Historical Accounting & As-of Dates" });
  return page;
}
const open = async (page: Awaited<ReturnType<typeof openHistory>>, section: string) =>
  page.user.click(await screen.findByRole("button", { name: section }));

describe("the ledger for an earlier date", () => {
  it("asks for the chosen dates and shows the totals", async () => {
    const page = await openHistory();
    expect(await screen.findByText(/Trial balance: Balanced under current ledger rules/)).toHaveTextContent(
      "2026-01-01 → 2026-03-31"
    );
    expect(page.api.callsTo("GET", REPORT)[0].query.toString()).toBe("");
    expect(screen.getByText("Period result (provisional)").parentElement).toHaveTextContent("200.00");
    expect(screen.getByText("Old edits are not kept")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Period from"), { target: { value: "2026-02-01" } });
    fireEvent.change(screen.getByLabelText("As-of business date"), { target: { value: "2026-03-31" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", REPORT).at(-1)?.query.toString()).toBe("asOfDate=2026-03-31&fromDate=2026-02-01")
    );
  });

  it("finds accounts and shows empty ones only when asked", async () => {
    const page = await openHistory();
    expect(await screen.findByTestId("row-historical-trial-ledger-1")).toHaveTextContent(
      "1000: CashledgerAsset10.000.005.000.0015.000.00"
    );
    expect(screen.queryByTestId("row-historical-trial-ledger-3")).toBeNull();
    await page.user.click(screen.getByRole("checkbox", { name: "Include zero balances" }));
    expect(screen.getByTestId("row-historical-trial-ledger-3")).toBeInTheDocument();
    await page.user.type(screen.getByPlaceholderText("Find account, type or code"), "KASA");
    expect(screen.getByTestId("row-historical-trial-customer-2")).toHaveTextContent("customer: Kasama");
    expect(screen.queryByTestId("row-historical-trial-ledger-1")).toBeNull();
  });

  it("tells documents recorded or retired afterwards apart", async () => {
    const page = await openHistory();
    await open(page, "Posting chronology");
    expect(screen.getByRole("row", { name: /^PV-2/ })).toHaveTextContent("legacy · USD");
    expect(screen.getByRole("row", { name: /^PV-2/ })).toHaveTextContent("Entered later; effective earlier");
    expect(screen.getByRole("row", { name: /^PV-3/ })).toHaveTextContent(
      "Retired after as-ofNot in current live ledger"
    );
    expect(screen.getByText(/^At most 200 documents shown/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Include retired source documents" }));
    expect(screen.queryByRole("row", { name: /^PV-3/ })).toBeNull();
  });

  it.each([
    [{ legacyCompatibilityMode: true, ready: false }, /Legacy compatibility mode/],
    [{ legacyCompatibilityMode: false, ready: true }, /completeness passed/],
    [{ legacyCompatibilityMode: false, ready: false }, /^Historical currency readiness: Unresolved/],
  ])("reports currency readiness %o", async (fx, text) => {
    const page = await openHistory({
      api: (api) => api.get(REPORT, { ...report, historicalFx: { ...report.historicalFx, ...fx } }),
    });
    await open(page, "Reconciliation evidence");
    expect(screen.getByRole("row", { name: /^Imported cash and bank statements/ })).toHaveTextContent(
      "Imported cash and bank statements9321"
    );
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("replays stock only for a chosen date", async () => {
    const page = await openHistory();
    await open(page, "ERP stock at cost");
    expect(screen.getByText(/^Select an explicit as-of date/)).toBeInTheDocument();
    expect(page.api.callsTo("GET", STOCK)).toEqual([]);
    fireEvent.change(screen.getByLabelText("As-of business date"), { target: { value: "2026-03-31" } });
    expect(await screen.findByText("8800.00")).toBeInTheDocument();
    expect(screen.getByText("Open transfers are left out")).toBeInTheDocument();
    page.api.get(STOCK, respond(500, { message: "Replay failed" }));
    await page.user.click(screen.getByRole("button", { name: "Refresh historical evidence" }));
    expect(await screen.findByText("Replay failed")).toBeInTheDocument();
  });

  it.each([
    [
      "/accounting/history",
      [
        "/accounting/monetary-fx",
        "/accounting/rentals",
        "/accounting/consolidation",
        "/accounting/erp-inventory",
        "/accounting/factory-production",
      ],
    ],
    [
      "/factory/accounting/history",
      [
        "/factory/accounting/monetary-fx",
        "/factory/accounting/rentals",
        "/factory/accounting/consolidation",
        "/factory/accounting/production",
      ],
    ],
    [
      "/properties/accounting/history",
      ["/properties/accounting/monetary-fx", "/properties/accounting/rentals", "/properties/accounting/consolidation"],
    ],
  ])("names what is not known, with links that stay in %s", async (route, hrefs) => {
    const page = await openHistory({ route });
    await open(page, "Historical data limitations");
    expect(screen.getByText("Names are the current ones")).toBeInTheDocument();
    expect(screen.getByText("Rental contracts").parentElement).toHaveTextContent(
      "Current terms only, not past versions"
    );
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(hrefs);
  });

  it("says why there is no report", async () => {
    await openHistory({ api: (api) => api.get(REPORT, respond(400, { message: "As-of date is in the future" })) });
    expect(await screen.findByRole("alert")).toHaveTextContent("As-of date is in the future");
  });

  it("exports the section on screen", async () => {
    const downloads = captureDownloads();
    const page = await openHistory();
    const sections: Array<[string, RegExp]> = [
      ["Trial balance", /^historical-trial-balance/],
      ["Posting chronology", /^historical-posting-chronology/],
      ["Reconciliation evidence", /^historical-reconciliation-evidence/],
    ];
    for (const [index, [section, file]] of sections.entries()) {
      await open(page, section);
      await page.user.click(screen.getByTestId("button-export-historical-accounting"));
      await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
      await waitFor(() => expect(downloads.names()[index]).toMatch(file), { timeout: 15000 });
    }
    downloads.restore();
  }, 40000);
});
