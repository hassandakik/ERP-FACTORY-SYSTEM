/** Intercompany and consolidation: scope, paired balances, trial balance, transfers and eliminations. */
import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import GroupConsolidationAccounting from "@/pages/group-consolidation/GroupConsolidationAccounting";
import type { Consolidation, TransferReport } from "@/pages/group-consolidation/GroupConsolidationAccountingTypes";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const ROOT = "/api/accounting/consolidation";
const company = (id: number, name: string) => ({
  id,
  code: name.slice(0, 1),
  name,
  companyType: "erp",
  baseCurrency: "USD",
  parentCompanyId: id === 1 ? null : 1,
});
const pair = (over: Partial<Consolidation["pairs"][number]>) => ({
  companyIds: [1, 2],
  companyNames: ["North", "South"],
  status: "matched",
  receivables: "100.00",
  payables: "100.00",
  matchedUsd: "100.00",
  differenceUsd: "0.00",
  appliedUsd: "100.00",
  reason: null,
  ...over,
});
const row = (over: Partial<Consolidation["rows"][number]>) => ({
  companyId: 1,
  companyName: "North",
  companyCode: "N",
  accountKind: "ledger",
  accountId: 10,
  code: "1000",
  name: "Cash",
  accountType: "Bank",
  financialClass: "Asset",
  openingSideAssumed: false,
  bookedUsd: "500.00",
  periodMovementUsd: "20.00",
  eliminationUsd: "0.00",
  adjustedUsd: "500.00",
  ...over,
});
const elimination = {
  pairCompanyIds: [1, 2],
  debitCompanyId: 2,
  debitAccountId: 31,
  debitAccountKind: "supplier",
  creditCompanyId: 1,
  creditAccountId: 32,
  creditAccountKind: "ledger",
  amountUsd: "100.00",
  narrative: "",
  posted: false,
};
const report = {
  asOfDate: "2026-03-31",
  fromDate: "2026-01-01",
  currency: "USD",
  mode: "PROVISIONAL_LEDGER_CONSOLIDATION",
  companies: [],
  rows: [
    row({}),
    row({ accountId: 11, code: null, name: "Old till", bookedUsd: "0.00", adjustedUsd: "0.00" }),
    row({
      companyId: 2,
      companyName: "South",
      accountId: 12,
      code: "4000",
      name: "Sales",
      financialClass: "Income",
      openingSideAssumed: true,
    }),
  ],
  pairs: [
    pair({}),
    pair({
      exactPairKey: "x",
      exactPairKind: "supplier-ledger",
      status: "amount_mismatch",
      differenceUsd: "5.00",
      reason: "Rate differs",
    }),
  ],
  eliminations: [elimination],
  totals: {
    grossDebitUsd: "1.01",
    grossCreditUsd: "1.02",
    grossUnbalancedUsd: "1.03",
    eliminationDebitUsd: "1.04",
    eliminationCreditUsd: "1.05",
    adjustedDebitUsd: "1.06",
    adjustedCreditUsd: "1.07",
    adjustedUnbalancedUsd: "1.08",
    assetsUsd: "2.01",
    liabilitiesUsd: "2.02",
    equityUsd: "2.03",
    periodIncomeUsd: "2.04",
    periodCostOfSalesUsd: "2.05",
    periodOperatingExpensesUsd: "2.06",
    periodResultBeforeInternalSalesEliminationUsd: "2.07",
    unmatchedIntercompanyUsd: "2.08",
  },
  certification: {
    historicalFxResolved: false,
    unknownBalanceRows: 0,
    unknownAmountUsd: "0",
    unpairedOrMismatchedPairs: 1,
    blockedEliminationPairs: 0,
    bookBalanced: true,
    certified: false,
    blockers: ["Historical rates are missing"],
  },
  policy: { scope: "Only selected companies are read." },
};
const transfer = (over: Partial<TransferReport["rows"][number]>) => ({
  transferId: 5,
  type: "cash",
  fromCompanyId: 1,
  toCompanyId: 2,
  transferDate: "2026-03-01",
  amountSourceUsd: "80.00",
  fromVoucherId: 51,
  toVoucherId: 52,
  fromVoucherNumber: "PV-51",
  toVoucherNumber: null,
  sourceSideUsd: "80.00",
  destinationSideUsd: "80.00",
  status: "matched",
  explanation: "Both sides agree",
  ...over,
});
const transfers = {
  rows: [
    transfer({}),
    transfer({
      transferId: 6,
      toCompanyId: 77,
      fromVoucherId: null,
      toVoucherId: null,
      sourceSideUsd: null,
      destinationSideUsd: null,
      status: "missing_leg",
      explanation: "No vouchers",
    }),
  ],
  summary: { total: 2, matched: 1, flagged: 1, truncated: true },
  policy: "Read only.",
};

function openPage(options: RenderPageOptions = {}) {
  return renderPage(<GroupConsolidationAccounting />, {
    route: "/accounting/consolidation",
    ...options,
    api: (api) => {
      api.get(`${ROOT}/companies`, { companies: [company(1, "North"), company(2, "South")], scope: "s" });
      api.get(`${ROOT}/report`, report);
      api.get(`${ROOT}/transfers`, transfers);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof openPage>;
const openTab = async (page: Page, name: string) => page.user.click(await screen.findByRole("tab", { name }));

// The open view is kept in the address.
afterEach(() => window.history.replaceState(null, "", "/"));

describe("the scope", () => {
  it("reads every accessible company first, then only those chosen", async () => {
    const page = openPage();
    expect(await screen.findByText("Consolidated ledger — provisional USD")).toBeInTheDocument();
    const asked = () => page.api.callsTo("GET", `${ROOT}/report`).map(({ query }) => query.get("companyIds"));
    expect(asked()).toEqual(["all"]);
    expect(screen.getByText("• Historical rates are missing")).toBeInTheDocument();
    expect(screen.getByText("Unmatched intercompany balances").parentElement).toHaveTextContent("2.08");
    await page.user.click(screen.getByRole("checkbox", { name: /^North/ }));
    await waitFor(() => expect(asked().at(-1)).toBe("2"));
    await page.user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(await screen.findByText("Select companies to view the report")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh financial workpaper" })).toBeDisabled();
    await page.user.click(screen.getByRole("checkbox", { name: /^South/ }));
    await page.user.click(screen.getByRole("button", { name: "Select all accessible" }));
    expect(await screen.findByText("Consolidated ledger — provisional USD")).toBeInTheDocument();
    const before = asked().length;
    await page.user.click(screen.getByRole("button", { name: "Refresh financial workpaper" }));
    await waitFor(() => expect(asked()).toHaveLength(before + 1));
  });

  it("says why companies or the report cannot be read, and tries again", async () => {
    const page = openPage({
      api: (api) => {
        api.get(`${ROOT}/companies`, respond(403, { message: "No group access" }));
        api.get(`${ROOT}/report`, respond(422, {}));
      },
    });
    expect(await screen.findByText("No group access")).toBeInTheDocument();
    page.api.get(`${ROOT}/companies`, { companies: [company(1, "North")], scope: "s" });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Accounting report could not be loaded")).toBeInTheDocument();
    page.api.get(`${ROOT}/report`, { ...report, eliminations: [], pairs: [] });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No matching intercompany balances")).toBeInTheDocument();
    await openTab(page, "Elimination workpaper");
    expect(await screen.findByText(/^No source-verified two-company/)).toBeInTheDocument();
  });

  it("says when no company is accessible", async () => {
    openPage({ api: (api) => api.get(`${ROOT}/companies`, { companies: [], scope: "s" }) });
    expect(await screen.findByText("No accessible companies")).toBeInTheDocument();
  });
});

describe("the views", () => {
  it("narrows the pairs to those that need work", async () => {
    const page = openPage();
    expect(await screen.findByRole("row", { name: /supplier ledger/ })).toHaveTextContent(
      "Amount MismatchRate differs"
    );
    expect(screen.getAllByRole("row", { name: /North ↔ South/ })).toHaveLength(2);
    await page.user.click(screen.getByRole("checkbox", { name: /^Show mismatches/ }));
    expect(screen.getAllByRole("row", { name: /North ↔ South/ })).toHaveLength(1);
  });

  it("searches the trial balance and hides empty accounts until asked", async () => {
    const page = openPage();
    await openTab(page, "Trial balance");
    expect(await screen.findByTestId("row-consolidation-trial-1-ledger-10")).toHaveTextContent("1000: Cash");
    expect(screen.getByTestId("row-consolidation-trial-2-ledger-12")).toHaveTextContent(
      "Opening balance side was inferred"
    );
    expect(screen.queryByText(/Old till/)).toBeNull();
    await page.user.click(screen.getByRole("checkbox", { name: /zero-balance lines/ }));
    expect(screen.getByTestId("row-consolidation-trial-1-ledger-11")).toHaveTextContent("ledger: Old till");
    const search = screen.getByRole("searchbox");
    await page.user.type(search, "income");
    expect(screen.queryByTestId("row-consolidation-trial-1-ledger-10")).toBeNull();
    await page.user.type(search, "x");
    expect(await screen.findByText("No matching account balances")).toBeInTheDocument();
  });

  it("checks both legs of each transfer", async () => {
    const page = openPage({
      api: (api) => api.get(`${ROOT}/transfers`, respond(500, { message: "Transfers timed out" })),
    });
    await openTab(page, "Transfer integrity");
    expect(await screen.findByText("Transfers timed out")).toBeInTheDocument();
    page.api.get(`${ROOT}/transfers`, transfers);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/^Checked 2/)).toHaveTextContent(
      "Matched 1 · Flagged 1 · Latest 250 per company (truncated)"
    );
    expect(screen.getByRole("row", { name: /^#5/ })).toHaveTextContent(/PV-51.*#52.*Matched/);
    const missing = within(screen.getByRole("row", { name: /^#6/ }));
    expect(missing.getByText("→ Company #77")).toBeInTheDocument();
    expect(missing.getAllByText(/Missing/).length).toBeGreaterThanOrEqual(4);
    await page.user.click(screen.getByRole("checkbox", { name: "Show only flagged transfers" }));
    expect(screen.queryByRole("row", { name: /^#5/ })).toBeNull();
    page.api.get(`${ROOT}/transfers`, { ...transfers, rows: [transfer({})] });
    await page.user.click(screen.getByRole("button", { name: "Refresh financial workpaper" }));
    expect(await screen.findByText("No matching transfers")).toBeInTheDocument();
  });

  it("shows whether an elimination concerns a supplier or a ledger", async () => {
    const page = openPage();
    await openTab(page, "Elimination workpaper");
    expect(await screen.findByRole("row", { name: /South/ })).toHaveTextContent(
      "South · Supplier #31North · Ledger #32100.00"
    );
    expect(screen.getByText("Only selected companies are read.")).toBeInTheDocument();
  });
});

it("exports the view that is open, saying supplier where the screen does", async () => {
  const { read } = await import("@/lib/excelHelper");
  const downloads = captureDownloads();
  const page = openPage();
  const text: string[] = [];
  for (const [index, tab] of [
    "Intercompany pairs",
    "Trial balance",
    "Transfer integrity",
    "Elimination workpaper",
  ].entries()) {
    await openTab(page, tab);
    if (tab === "Transfer integrity") await screen.findByText(/^Checked 2/);
    await page.user.click(await screen.findByTestId("button-export-consolidation"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.files).toHaveLength(index + 1), { timeout: 15000 });
    const book = await read(await downloads.files[index].blob.arrayBuffer(), { type: "array" });
    text.push(JSON.stringify(book.SheetNames.map((name) => book.Sheets[name].getSheetValues())));
  }
  expect(text[0]).toContain("Amount Mismatch — Rate differs");
  expect(text[1]).toContain("1000: Cash");
  expect(text[2]).toContain("Company #77");
  expect(text[3]).toContain("South · Supplier #31");
  expect(text[3]).toContain("North · Ledger #32");
  downloads.restore();
}, 40000);
