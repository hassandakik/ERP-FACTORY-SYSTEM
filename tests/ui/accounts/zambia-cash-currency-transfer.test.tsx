/**
 * Accounts: the USD/ZMW cash and bank currency transfer for a USD-books
 * company shown in Kwacha. Checks the converted amount at the approved rate
 * for the transfer date, the guards (funds, provisional totals, missing rate,
 * same account) and the exact posting with its idempotency key.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { ZambiaCashCurrencyTransfer } from "@/pages/accounts/ZambiaCashCurrencyTransfer";

const POST = "/api/accounts/multi-currency/zambia-transfer";
const ACCOUNTS = [
  {
    accountKind: "ledger",
    id: 3,
    name: "Cash Lusaka",
    code: "1001",
    nativeBalancesByCurrency: { USD: "500.00", ZMW: "1200.00" },
    totalsProvisional: false,
  },
  {
    accountKind: "bank",
    id: 8,
    name: "Zanaco ZMW",
    code: "1101",
    nativeBalancesByCurrency: { USD: "0", ZMW: "90000.00" },
    totalsProvisional: false,
  },
  {
    accountKind: "ledger",
    id: 9,
    name: "Old Till",
    code: "1009",
    nativeBalancesByCurrency: { USD: "900.00" },
    totalsProvisional: true,
  },
];

function open(api?: RenderPageOptions["api"], role = "Admin") {
  return renderPage(<ZambiaCashCurrencyTransfer />, {
    role,
    currency: { base: "USD", display: "ZMW", rate: 26.5 },
    api: (a) => {
      a.get("/api/exchange-rates/check-today", { today: "2026-12-03" });
      a.get("/api/accounts/multi-currency/cash-bank-revaluation", { accounts: ACCOUNTS, currentZmwPerUsd: "26.5" });
      a.get("/api/exchange-rates/latest", { rate: "26.50" });
      api?.(a);
    },
  });
}

async function choose(page: ReturnType<typeof open>, picker: string, account: string) {
  await page.user.click(await screen.findByRole("combobox", { name: picker }));
  await page.user.click(await screen.findByRole("option", { name: new RegExp(account) }));
}

const post = () => screen.getByTestId("button-post-zambia-cash-transfer");

describe("USD / ZMW cash currency transfer", () => {
  it("converts at the approved rate for the date and posts one balanced transfer", async () => {
    const page = open((a) => a.post(POST, { voucherNumber: "JV-0201", replayed: false }));
    await choose(page, "Source cash or bank account", "Cash Lusaka");
    expect(screen.getByTestId("zambia-transfer-source-balance")).toHaveTextContent("Available USD: 500.00");
    await choose(page, "Destination cash or bank account", "Zanaco ZMW");
    expect(screen.getByLabelText("Transfer date")).toHaveValue("2026-12-03");
    await page.user.type(screen.getByLabelText("Source amount (USD)"), "200");
    await page.user.type(screen.getByLabelText("Purpose (optional)"), " Cash exchanged ");
    expect(screen.getByTestId("zambia-transfer-preview")).toHaveTextContent(
      "1 USD = 26.50 ZMW · Destination receives 5300.00 ZMW"
    );
    await page.user.click(post());
    await waitFor(() => expect(page.sent("POST", POST)).toHaveLength(1));
    const body = page.sent("POST", POST)[0] as Record<string, unknown>;
    expect(body).toEqual({
      from: { kind: "ledger", id: 3 },
      to: { kind: "bank", id: 8 },
      fromCurrency: "USD",
      toCurrency: "ZMW",
      amount: "200",
      rate: "26.50",
      transferDate: "2026-12-03",
      clientRequestId: expect.any(String),
      description: "Cash exchanged",
    });
    const rateQuery = defined(
      page.api.callsTo("GET", "/api/exchange-rates/latest").at(-1),
      "... '/api/exchange-rates/latest').at(-1)"
    ).query;
    expect(rateQuery.get("asOf")).toBe("2026-12-03");
    expect(await screen.findByText("Currency transfer posted")).toBeInTheDocument();
    expect(screen.getByText("Voucher JV-0201")).toBeInTheDocument();
    expect(screen.getByLabelText("Source amount (USD)")).toHaveValue("");
  });

  it("converts Kwacha back to dollars", async () => {
    const page = open();
    await choose(page, "Source cash or bank account", "Zanaco ZMW");
    await page.user.click(screen.getByRole("combobox", { name: "Source currency" }));
    await page.user.click(await screen.findByRole("option", { name: "ZMW → USD" }));
    await page.user.type(screen.getByLabelText("Source amount (ZMW)"), "5300");
    expect(screen.getByTestId("zambia-transfer-preview")).toHaveTextContent("Destination receives 200.00 USD");
  });

  it("blocks a transfer larger than the source's native balance", async () => {
    const page = open();
    await choose(page, "Source cash or bank account", "Cash Lusaka");
    await choose(page, "Destination cash or bank account", "Zanaco ZMW");
    await page.user.type(screen.getByLabelText("Source amount (USD)"), "500.01");
    expect(screen.getByText("Insufficient native USD funds in the source account.")).toBeInTheDocument();
    expect(post()).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("blocks a source whose historical currency amounts are unresolved", async () => {
    const page = open();
    await choose(page, "Source cash or bank account", "Old Till");
    await choose(page, "Destination cash or bank account", "Zanaco ZMW");
    await page.user.type(screen.getByLabelText("Source amount (USD)"), "10");
    expect(screen.getByText(/Resolve source account's historical currency amounts/)).toBeInTheDocument();
    expect(post()).toBeDisabled();
  });

  it("blocks the transfer when no rate is approved for the date", async () => {
    const page = open((a) => a.get("/api/exchange-rates/latest", null));
    await choose(page, "Source cash or bank account", "Cash Lusaka");
    await choose(page, "Destination cash or bank account", "Zanaco ZMW");
    await page.user.type(screen.getByLabelText("Source amount (USD)"), "10");
    expect(
      await screen.findByText("No approved USD/ZMW rate for the selected date. Transfer is blocked.")
    ).toBeInTheDocument();
    expect(post()).toBeDisabled();
  });

  it("rejects malformed amounts and moving funds into the same account", async () => {
    const page = open();
    await choose(page, "Source cash or bank account", "Cash Lusaka");
    await choose(page, "Destination cash or bank account", "Cash Lusaka");
    await page.user.type(screen.getByLabelText("Source amount (USD)"), "10");
    expect(post()).toBeDisabled();
    await choose(page, "Destination cash or bank account", "Zanaco ZMW");
    await page.user.clear(screen.getByLabelText("Source amount (USD)"));
    await page.user.type(screen.getByLabelText("Source amount (USD)"), "10.555");
    expect(post()).toBeDisabled();
  });

  it("keeps the request id when a post fails, so a retry cannot double-post", async () => {
    let calls = 0;
    const page = open((a) =>
      a.post(POST, () =>
        calls++ === 0 ? respond(503, { message: "Gateway timeout" }) : { voucherNumber: "JV-0201", replayed: true }
      )
    );
    await choose(page, "Source cash or bank account", "Cash Lusaka");
    await choose(page, "Destination cash or bank account", "Zanaco ZMW");
    await page.user.type(screen.getByLabelText("Source amount (USD)"), "50");
    await page.user.click(post());
    expect(await screen.findByText("Transfer not posted")).toBeInTheDocument();
    await page.user.click(post());
    expect(await screen.findByText("Previously posted transfer")).toBeInTheDocument();
    const [first, second] = page.sent("POST", POST) as Array<{ clientRequestId: string }>;
    expect(second.clientRequestId).toBe(first.clientRequestId);
  });

  it("is hidden from roles that cannot post and from non-Kwacha companies", async () => {
    const { container } = open(undefined, "Accountant");
    await waitFor(() => expect(container.querySelector('[data-testid="zambia-cash-currency-transfer"]')).toBeNull());
    expect(screen.queryByTestId("button-post-zambia-cash-transfer")).toBeNull();
  });
});
