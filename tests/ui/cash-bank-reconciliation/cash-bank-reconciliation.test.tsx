/** Reconciling a bank statement with posted vouchers: importing, matching, unmatching and classifying. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import CashBankReconciliation from "@/pages/cash-bank-reconciliation/CashBankReconciliation";
import type { BookEntry, Detail, Statement } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { answer, choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const ROOT = "/api/accounting/cash-bank";
type Line = Detail["lines"][number];

const statement: Statement = {
  id: 70,
  currency: "USD",
  period_start: "2026-03-01",
  period_end: "2026-03-31",
  opening_balance: "0.00",
  closing_balance: "75.00",
  file_name: "march.csv",
  imported_at: "2026-04-01",
};
const line = (over: Partial<Line>): Line => ({
  id: 1,
  rowNumber: 1,
  date: "2026-03-05",
  amount: "100.00",
  reference: "DEP-1",
  description: "Deposit",
  matchId: null,
  reviewCategory: null,
  reviewNote: null,
  matchedEntryId: null,
  matchedVoucherNumber: null,
  matchedVoucherId: null,
  status: "unmatched",
  ...over,
});
const entry = (over: Partial<BookEntry>): BookEntry => ({
  entryId: 11,
  voucherId: 21,
  voucherNumber: "RV-21",
  date: "2026-03-04",
  amount: "100",
  currency: "USD",
  currencyVerified: true,
  eligible: true,
  matched: false,
  matchedToStatementId: null,
  ...over,
});
const detail: Detail = {
  statement,
  account: { name: "Zanaco", kind: "bank", id: 4, linkedLedgerId: 9 },
  lines: [
    line({}),
    line({
      id: 2,
      amount: "-25.00",
      reference: null,
      description: "Charge",
      reviewCategory: "bank_fee",
      reviewNote: "Ask the bank",
    }),
    line({
      id: 3,
      amount: "10.00",
      reference: "OLD",
      matchId: 91,
      status: "matched",
      matchedVoucherId: 29,
      matchedVoucherNumber: "RV-29",
    }),
  ],
  bookEntries: [
    entry({ entryId: 12, voucherId: 22, voucherNumber: "PV-22", amount: "-40" }),
    entry({ entryId: 13, voucherId: 23, voucherNumber: "RV-23", currency: "ZMW", eligible: false }),
    entry({ entryId: 14, voucherId: 24, voucherNumber: "RV-24", currencyVerified: false, eligible: false }),
    entry({ entryId: 15, voucherId: 29, voucherNumber: "RV-29", amount: "10", eligible: false, matched: true }),
    entry({}),
  ],
  balances: {
    currency: "USD",
    statementOpening: "0.00",
    statementClosing: "75.00",
    statementMovement: "75.00",
    bookOpening: "0.00",
    bookClosing: null,
    bookVsStatementDifference: null,
    unclearedBook: "60.00",
    unmatchedStatement: "75.00",
    adjustedBook: null,
    residual: null,
    matched: 1,
    unmatchedStatementCount: 2,
    unclearedBookCount: 2,
    openingVerified: false,
    unverifiedEntries: 1,
    otherCurrencyEntries: 1,
    reconcilable: false,
  },
};

async function openPage(options: RenderPageOptions = {}) {
  const page = renderPage(<CashBankReconciliation />, {
    route: "/accounting/cash-bank",
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get(`${ROOT}/accounts`, [{ accountKind: "bank", accountId: 4, name: "Zanaco" }]);
      api.get(`${ROOT}/statements`, [statement]);
      api.get(`${ROOT}/statements/70`, detail);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
  await screen.findByRole("heading", { name: "Cash & Bank Reconciliation" });
  return page;
}
async function openAccount(options: RenderPageOptions = {}) {
  const page = await openPage(options);
  await page.user.click(screen.getByRole("combobox", { name: "Cash or bank account" }));
  await page.user.click(await screen.findByRole("option", { name: /Zanaco/ }));
  await screen.findByText("2. Import statement (CSV or Excel)");
  return page;
}
async function openStatement(options: RenderPageOptions = {}) {
  const page = await openAccount(options);
  await page.user.click(await screen.findByRole("button", { name: /^#70/ }));
  await screen.findByText(/^4\. Statement vs/);
  return page;
}
const row = (name: RegExp) => within(screen.getByRole("row", { name }));
const match = () => screen.getByRole("button", { name: "Match selected statement and voucher" });

describe("importing a statement", () => {
  it("previews the file with its period and balances, and imports only a balanced one", async () => {
    const page = await openAccount({
      api: (api) => {
        api.get(`${ROOT}/statements`, []);
        api.post(`${ROOT}/preview`, {
          rowCount: 2,
          calculatedClosing: "70.00",
          suppliedClosing: "75.00",
          balanced: false,
          lines: [],
        });
        api.post(`${ROOT}/import`, respond(409, { message: "This file was already imported" }));
      },
    });
    expect(await screen.findByText("No statements imported for this account.")).toBeInTheDocument();
    const preview = screen.getByRole("button", { name: "Preview import" });
    const bring = screen.getByRole("button", { name: "Import balanced statement" });
    expect(preview).toBeDisabled();
    await fill(screen.getByRole("textbox", { name: "Currency" }), "usd");
    fireEvent.change(screen.getByLabelText("Period start"), { target: { value: "2026-03-01" } });
    fireEvent.change(screen.getByLabelText("Period end"), { target: { value: "2026-03-31" } });
    await fill(screen.getByRole("textbox", { name: "Statement opening balance" }), "0");
    await fill(screen.getByRole("textbox", { name: "Statement closing balance" }), "75");
    await page.user.upload(screen.getByLabelText("Statement file"), new File(["Date,Amount"], "march.csv"));
    await page.user.click(preview);
    expect(await screen.findByText(/^The imported movements do not equal/)).toBeInTheDocument();
    expect(bring).toBeDisabled();
    page.api.post(`${ROOT}/preview`, {
      rowCount: 2,
      calculatedClosing: "75.00",
      suppliedClosing: "75.00",
      balanced: true,
      lines: [],
    });
    await fill(screen.getByRole("textbox", { name: "Statement closing balance" }), "75.00");
    expect(screen.queryByText(/^The imported movements do not equal/)).toBeNull();
    await page.user.click(preview);
    expect(await screen.findByText(/safe to import as evidence/)).toBeInTheDocument();
    await page.user.click(bring);
    expect(await screen.findByText("This file was already imported")).toBeInTheDocument();
    page.api.post(`${ROOT}/import`, respond(201, { statementId: 70 }));
    await waitFor(() => expect(bring).toBeEnabled());
    await page.user.click(bring);
    expect(await screen.findByText(/^4\. Statement vs\. book balances/)).toHaveTextContent("USD");
    const sent = page.api.callsTo("POST", `${ROOT}/import`).at(-1)?.body;
    if (!(sent instanceof FormData)) throw new Error("the import is not a form upload");
    expect(Object.fromEntries([...sent].filter(([key]) => key !== "file"))).toEqual({
      accountKind: "bank",
      accountId: "4",
      currency: "USD",
      periodStart: "2026-03-01",
      periodEnd: "2026-03-31",
      openingBalance: "0",
      closingBalance: "75.00",
    });
    expect(sent.get("file")).toMatchObject({ name: "march.csv" });
  });

  it("says why a file cannot be read", async () => {
    const page = await openAccount({ api: (api) => api.post(`${ROOT}/preview`, respond(400, {})) });
    await page.user.upload(screen.getByLabelText("Statement file"), new File(["x"], "march.csv"));
    await page.user.click(screen.getByRole("button", { name: "Preview import" }));
    expect(await screen.findByText("Statement upload failed")).toBeInTheDocument();
  });
});

describe("matching", () => {
  it("lists vouchers of the same amount first and matches the chosen pair", async () => {
    const page = await openStatement({
      api: (api) => api.post(`${ROOT}/matches`, respond(409, { message: "Voucher is already matched" })),
    });
    expect(screen.getByText("Ledger closing at period end").parentElement).toHaveTextContent("Unverified");
    expect(screen.getByText(/^Ledger closing balance is withheld/)).toHaveTextContent("1 unverified-currency entries");
    expect(match()).toBeDisabled();
    await page.user.click(row(/DEP-1/).getByRole("button", { name: "Select" }));
    const vouchers = screen.getAllByRole("row", { name: /entry #/ });
    expect(vouchers[0]).toHaveTextContent("RV-21");
    expect(row(/PV-22/).getByRole("button", { name: "Select" })).toBeDisabled();
    expect(row(/RV-23/).getByRole("button", { name: "Select" })).toBeDisabled();
    expect(row(/RV-24/).getByText("FX unverified")).toBeInTheDocument();
    await page.user.click(row(/RV-21/).getByRole("button", { name: "Select" }));
    await fill(screen.getByRole("textbox", { name: "Matching note (optional)" }), "Same day");
    await page.user.click(match());
    expect(await screen.findByText("Voucher is already matched")).toBeInTheDocument();
    page.api.post(`${ROOT}/matches`, respond(201, { id: 92 }));
    await waitFor(() => expect(match()).toBeEnabled());
    await page.user.click(match());
    expect(await screen.findByText("Existing accounting vouchers were not changed")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/matches`).at(-1)).toEqual({
      statementLineId: 1,
      voucherEntryId: 11,
      reason: "Same day",
    });
    expect(match()).toBeDisabled();
  });

  it("removes a match only after confirmation", async () => {
    const page = await openStatement({
      api: (api) => api.post(`${ROOT}/matches/91/void`, respond(409, { message: "Statement is locked" })),
    });
    await page.user.click(row(/OLD/).getByRole("button", { name: "Unmatch" }));
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(row(/OLD/).getByRole("button", { name: "Unmatch" }));
    await answer(page, "Unmatch");
    expect(await screen.findByText("Statement is locked")).toBeInTheDocument();
    page.api.post(`${ROOT}/matches/91/void`, { ok: true });
    await page.user.click(row(/OLD/).getByRole("button", { name: "Unmatch" }));
    await answer(page, "Unmatch");
    expect(await screen.findByText("The statement and voucher were preserved")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/matches/91/void`).at(-1)).toEqual({ reason: "Unmatch bank reconciliation #91" });
  });

  it("classifies a movement without posting", async () => {
    const page = await openStatement({
      api: (api) => api.post(`${ROOT}/lines/2/review`, respond(400, { message: "Note is required" })),
    });
    const category = screen.getByRole("combobox", { name: "Review category" });
    expect(category).toBeDisabled();
    await page.user.click(row(/Charge/).getByRole("button", { name: "Select" }));
    expect(category).toHaveTextContent("Bank fee / charge");
    const note = screen.getByPlaceholderText("Investigation note");
    expect(note).toHaveValue("Ask the bank");
    await choose(page, category, "Not classified");
    await fill(note, "");
    await page.user.click(screen.getByRole("button", { name: "Save review" }));
    expect(await screen.findByText("Note is required")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/lines/2/review`)).toEqual([{ category: null, note: null }]);
    page.api.post(`${ROOT}/lines/2/review`, { ok: true });
    await choose(page, category, "Other investigation");
    await fill(note, "Called them");
    await page.user.click(screen.getByRole("button", { name: "Save review" }));
    expect(await screen.findByText("This classification does not post an accounting voucher")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/lines/2/review`).at(-1)).toEqual({ category: "other", note: "Called them" });
  });
});

describe("looking", () => {
  it.each([
    ["/accounting/cash-bank", "/vouchers", "/voucher-detail/29"],
    ["/factory/accounting/cash-bank", "/factory/create", "/factory/voucher-detail/29"],
    ["/properties/accounting/cash-bank", "/properties/create", "/properties/voucher-detail/29"],
  ])("keeps its links inside %s", async (route, create, voucher) => {
    await openStatement({ route });
    expect(screen.getByRole("link", { name: /^Create voucher/ })).toHaveAttribute("href", create);
    for (const link of screen.getAllByRole("link", { name: "RV-29" })) expect(link).toHaveAttribute("href", voucher);
  });

  it("says when a statement agrees, and why one cannot be opened", async () => {
    const agreed = {
      ...detail.balances,
      reconcilable: true,
      openingVerified: true,
      unverifiedEntries: 0,
      otherCurrencyEntries: 0,
    };
    const page = await openStatement({
      api: (api) => api.get(`${ROOT}/statements/70`, { ...detail, balances: agreed }),
    });
    expect(screen.getByText(/^All listed statement movements are matched/)).toBeInTheDocument();
    expect(screen.queryByText(/^Ledger closing balance is withheld/)).toBeNull();
    page.unmount();
    const other = await openAccount({ api: (api) => api.get(`${ROOT}/statements/70`, respond(500, {})) });
    await other.user.click(await screen.findByRole("button", { name: /^#70/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load reconciliation");
    other.unmount();
    await openAccount({
      api: (api) => api.get(`${ROOT}/statements`, respond(403, { message: "No access to statements" })),
    });
    expect(await screen.findByText("No access to statements")).toBeInTheDocument();
  });

  it("says why accounts cannot be listed", async () => {
    await openPage({ api: (api) => api.get(`${ROOT}/accounts`, respond(403, { message: "No access to accounts" })) });
    expect(await screen.findByText("No access to accounts")).toBeInTheDocument();
  });

  it("exports both sides", async () => {
    const downloads = captureDownloads();
    const page = await openStatement();
    await page.user.click(screen.getByTestId("button-export-cash-bank"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.names()).toEqual([expect.stringMatching(/^cash-and-bank-reconciliation/)]), {
      timeout: 15000,
    });
    const { read } = await import("@/lib/excelHelper");
    const book = await read(await downloads.files[0].blob.arrayBuffer(), { type: "array" });
    expect(book.SheetNames).toEqual(["Statement movements", "Posted voucher movements"]);
    downloads.restore();
  }, 25000);
});
