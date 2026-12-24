/** Account statements of a factory company: FX agent wallets in two currencies, customer ledgers by destination, freight. */
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { captureDownloads, workbookBytes } from "../downloads";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { choose } from "../pageControls";
import { account, accountsApi, entry, statement } from "./accountsFixtures";

const AGENT = account("ledger", 21, "Agent Karim", 900, "Dr", { accountType: "Asset" });
const BUYER = account("ledger", 22, "Lusaka Buyer", 300, "Dr", { accountType: "Asset", customerId: 9 });
const SUPPLIER = account("supplier", 4, "Kano Mills", 340, "Cr", { openingBalance: 300, openingBalanceSide: "Cr" });
const wallet = (over: object = {}) => ({
  wallet: { id: 6, activatedOn: "2026-10-01", ledgerAccountId: 21 },
  state: { usd: "15", eur: "800", eurBookUsd: "860", totalBookUsd: "875" },
  ledgerBookUsd: "900",
  bookDifferenceUsd: "0",
  synchronized: true,
  currentUsd: "880",
  currentRateUsdPerEur: "1.1",
  ...over,
});
const TWO = [
  entry(31, "500", "0", "JV-31", "Journal", "2026-11-02"),
  entry(32, "0", "200", "RV-32", "Receipt", "2026-11-05"),
];

function open(type: string, id: number, api: RenderPageOptions["api"], options: Partial<RenderPageOptions> = {}) {
  const link = `/accounts?accountId=${id}&accountType=${type}`;
  window.history.replaceState(null, "", link);
  return renderPage(<Accounts />, {
    route: link,
    role: "Admin",
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (a) => {
      accountsApi(a, [AGENT, BUYER, SUPPLIER]);
      a.get("/api/factory/accounts/list", { accounts: [AGENT, BUYER], asOfDate: "2026-12-03" });
      a.get("/api/factory/my-access", { companyId: 1, hasFactoryAccess: true, hiddenCostFields: [] });
      a.get("/api/factory/fx-agent-wallets", { wallets: [wallet()] });
      a.get("/api/accounts/:type/:id/transactions", statement(TWO, 0));
      a.get("/api/accounts/:id/whatsapp-rule", null);
      a.get("/api/factory/accounts/:id/whatsapp-rule", null);
      api?.(a);
    },
  });
}
const phone = (width: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  act(() => void window.dispatchEvent(new Event("resize")));
};
let downloads: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  sessionStorage.clear();
  downloads = captureDownloads();
});
afterEach(() => {
  downloads.restore();
  phone(1024);
});

describe("an FX agent's ledger", () => {
  const eurStatement = {
    accountName: AGENT.name,
    activatedOn: "2026-10-01",
    fromDate: null,
    toDate: null,
    openingEur: "0",
    totalEurIn: "800",
    totalEurOut: "0",
    closingEur: "800",
    rows: [],
  };
  const withEuro: RenderPageOptions["api"] = (a) => a.get("/api/factory/fx-agent-wallets/:id/statement", eurStatement);

  it("opens in euro and keeps the dollar journal on its own tab", async () => {
    const page = open("ledger", 21, withEuro);
    expect(await screen.findByTestId("fx-agent-eur-summary")).toHaveTextContent("EUR ClosingEUR 800.00");
    expect(screen.getByText("Real EUR conversions and payments")).toBeInTheDocument();
    expect(screen.queryByTestId("row-voucher-31")).toBeNull();
    await page.user.click(screen.getByTestId("button-fx-usd-tab"));
    expect(await screen.findByTestId("row-voucher-31")).toHaveTextContent("$ 500");
    expect(screen.getByTestId("fx-agent-native-compact")).toHaveTextContent("EUR 800.00");
    expect(screen.getByText("Historical USD debit").nextSibling).toHaveTextContent("$ 500");
    await page.user.click(screen.getByTestId("button-fx-eur-tab"));
    expect(await screen.findByTestId("fx-agent-eur-summary")).toBeInTheDocument();
  });

  it("without euro opens in dollars, with no current value when the settings hold no rate", async () => {
    open("ledger", 21, (a) =>
      a.get("/api/factory/fx-agent-wallets", {
        wallets: [wallet({ currentUsd: null, state: { usd: "15", eur: "0", eurBookUsd: "0", totalBookUsd: "15" } })],
      })
    );
    expect(await screen.findByText("Original USD accounting journal")).toBeInTheDocument();
    expect(await screen.findByTestId("row-voucher-31")).toBeInTheDocument();
    expect(screen.queryByTestId("fx-agent-current-usd")).toBeNull();
  });

  it("in the list warns when wallet and ledger disagree, and still opens with its ledger balance", async () => {
    const page = open("", 0, (a) =>
      a.get("/api/factory/fx-agent-wallets", { wallets: [wallet({ synchronized: false })] })
    );
    const row = await screen.findByTestId("row-account-ledger-21");
    await waitFor(() => expect(row).toHaveTextContent("FX wallet needs reconciliation — USD ledger 900.00"));
    expect(screen.getByTestId("row-account-ledger-22")).toHaveTextContent("$ 300");
    await page.user.type(screen.getByPlaceholderText(/search/i), "karim");
    expect(await screen.findByTestId("fx-agent-ledger-drift")).toBeInTheDocument();
  });

  it("on a phone shows the euro held and exports the euro statement", async () => {
    phone(390);
    const page = open("ledger", 21, (a) => {
      withEuro?.(a);
      a.get("/api/factory/fx-agent-wallets/:id/statement.xlsx", respond(200, workbookBytes("eur")));
    });
    const header = await screen.findByTestId("account-statement-phone-header");
    expect(within(header).getByTestId("fx-agent-native-compact")).toHaveTextContent("EUR 800.00USD 15.00$ 880.00");
    expect(within(header).getByTestId("button-pdf-phone")).toHaveTextContent("EUR PDF");
    await page.user.click(within(header).getByTestId("button-statement-actions"));
    expect(await screen.findByTestId("button-pdf-en")).toHaveTextContent("Export PDF (EUR)");
    expect(screen.queryByTestId("button-pdf-fr")).toBeNull();
    await page.user.click(screen.getByTestId("button-export-excel"));
    await waitFor(() => expect(downloads.files[0]?.name).toMatch(/^account-statement-eur-agent-karim/));
  });
});

describe("a customer's ledger", () => {
  const rows = [
    { ...TWO[0], destination: "Lusaka" },
    { ...TWO[1], destination: "Ndola" },
    entry(33, "50", "0", "JV-33", "Journal", "2026-11-06"),
  ];
  const open22 = (over: object = {}, api?: RenderPageOptions["api"]) =>
    open("ledger", 22, (a) => {
      a.get("/api/accounts/:type/:id/transactions", statement(rows, 0, { customerId: 9, ...over }));
      api?.(a);
    });

  it("can be read for one destination without changing the balances", async () => {
    const page = open22();
    expect(await screen.findByTestId("row-voucher-32")).toHaveTextContent("Ndola");
    const filter = screen.getByTestId("filter-customer-destination");
    await choose(page, filter, "Ndola");
    expect(screen.queryByTestId("row-voucher-31")).toBeNull();
    expect(screen.getByTestId("row-voucher-32")).toHaveTextContent("$ 300Dr");
    expect(screen.getByTestId("customer-destination-filter-status")).toHaveTextContent("Showing 1 of 3 transactions");
    expect(screen.getByText("Period Total (all destinations)").closest("tr")).toHaveTextContent("$ 550$ 200");
    await choose(page, filter, "No destination");
    expect(screen.getByTestId("row-voucher-33")).toBeInTheDocument();
    expect(screen.queryByTestId("row-voucher-32")).toBeNull();
    await choose(page, filter, "All destinations");
    expect(screen.getByTestId("row-voucher-31")).toBeInTheDocument();
  });

  it("selects only the vouchers of the chosen destination, and forgets them when it changes", async () => {
    const page = open22();
    await screen.findByTestId("row-voucher-32");
    const filter = screen.getByTestId("filter-customer-destination");
    await choose(page, filter, "Lusaka");
    const all = () => within(screen.getAllByRole("table")[0]).getAllByRole("checkbox")[0];
    await page.user.click(all());
    expect(within(screen.getByTestId("row-voucher-31")).getByRole("checkbox")).toBeChecked();
    expect(screen.getByTestId("button-bulk-delete")).toHaveTextContent("1");
    await page.user.click(all());
    expect(screen.queryByTestId("button-bulk-delete")).toBeNull();
    await page.user.click(all());
    await choose(page, filter, "All destinations");
    expect(screen.queryByTestId("button-bulk-delete")).toBeNull();
  });

  it("counts factory invoices from before the ledger, which cannot be opened or deleted", async () => {
    open22({
      notInLedger: {
        label: "Older",
        total: "80",
        prePeriodTotal: "20",
        rows: [
          {
            id: "a",
            voucherNumber: "OLD-1",
            voucherDate: "2026-11-01",
            voucherDescription: "Old bales",
            debitAmount: "80",
            creditAmount: "0",
            amountUsd: "80",
          },
          {
            id: "b",
            voucherNumber: "OLD-2",
            voucherDate: "2026-11-01",
            voucherDescription: "Unpriced",
            debitAmount: "7",
            creditAmount: "0",
            amountUsd: null,
          },
        ],
      },
    });
    const old = await screen.findByTestId("row-historical-reference-1000000");
    expect(old).toHaveTextContent("Old bales");
    expect(old).toHaveTextContent("Historical factory invoice · included in customer balance");
    expect(within(old).queryByRole("checkbox")).toBeNull();
    expect(old).toHaveTextContent("$ 100Dr");
    expect(screen.queryByText("Unpriced")).toBeNull();
  });

  it("on a phone shows deleted vouchers from the menu, and closes", async () => {
    phone(390);
    const page = open22();
    await screen.findByTestId("card-voucher-32");
    expect(screen.getByTestId("account-statement-phone-header")).toHaveTextContent("$ 350Dr");
    await page.user.click(screen.getByTestId("button-statement-actions"));
    await page.user.click(await screen.findByTestId("button-show-deleted"));
    await page.user.click(screen.getByTestId("button-statement-actions"));
    expect(await screen.findByTestId("button-show-deleted")).toHaveTextContent("Hide Deleted");
    expect(screen.queryByTestId("button-bulk-delete")).toBeNull();
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("button-close-ledger"));
    expect(window.location.search).toBe("");
  });

  it("hides every amount from users barred from balances", async () => {
    phone(390);
    open22({}, (a) =>
      a.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [], hiddenErpCostFields: ["accounts_balances"] })
    );
    expect(await screen.findByTestId("card-voucher-32")).not.toHaveTextContent("$");
    expect(screen.queryByTestId("card-opening-balance")).toBeNull();
    expect(screen.getByTestId("account-statement-phone-header")).not.toHaveTextContent("$");
  });
});

describe("a supplier's statement", () => {
  it("shows what was owed at the start as credit, like the running balance", async () => {
    open(
      "supplier",
      4,
      (a) =>
        a.get(
          "/api/accounts/:type/:id/transactions",
          statement([entry(41, "0", "40", "PV-41", "Purchase", "2026-11-02")], 0, { closingNetBalance: -40 })
        ),
      { appMode: "erp", company: { companyType: "erp" } }
    );
    expect(await screen.findByTestId("row-voucher-41")).toHaveTextContent("$ 340Cr");
    expect(screen.getByTestId("row-opening-balance")).toHaveTextContent("—$ 300$ 300Cr");
    expect(screen.getByTestId("card-opening-balance")).toHaveTextContent("$ 300Cr");
    expect(screen.getByTestId("account-statement-kpi-opening-balance")).toHaveTextContent("$ 300Cr");
  });
});
