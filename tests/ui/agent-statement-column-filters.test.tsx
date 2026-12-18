/**
 * Agent statement (/agents, /factory/agents): the statement reads every page
 * of the account's complete-history snapshot, works out running balances over
 * the whole chain, and only then lets Date, Type and Particulars rules narrow
 * the rows on screen. Each row keeps its running balance, the cards and the
 * closing row keep the whole chain, a hidden row stays in the printed copy,
 * money columns are never facets, and nothing is written.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage, type RenderedPage } from "./pageHarness";
import type { FakeApi } from "./fakeApi";
import Agents from "@/pages/agents/Agents";

/** An amount as the statement prints it, with or without a space and cents. */
const money = (value: number) => new RegExp(`\\$\\s?${value}(\\.00)?(?!\\d)`);

const account = {
  id: "ledger-101",
  accountId: 101,
  type: "ledger",
  code: "AG-1",
  name: "Border Agent",
  balance: 140,
  balanceSide: "Dr",
  openingBalance: 0,
  openingBalanceSide: "Dr",
  active: true,
};

const entry = (
  entryId: number,
  voucherId: number,
  type: string,
  date: string,
  debit: string,
  credit: string,
  text: string
) => ({
  kind: "posted",
  memoIndex: null,
  row: {
    entryId,
    voucherId,
    debitAmount: debit,
    creditAmount: credit,
    narration: "",
    voucherNumber: `${type.slice(0, 2).toUpperCase()}-${voucherId}`,
    voucherType: type,
    voucherDate: date,
    voucherDescription: text,
  },
});

// Opening 100 Dr; +50 → 150, −30 → 120, +20 → 140. The third voucher is on page two.
const pages = [
  [
    entry(1, 91, "Journal", "2026-12-01", "50", "0", "Freight advance"),
    entry(2, 92, "Payment", "2026-12-02", "0", "30", "Cash to agent"),
  ],
  [entry(3, 93, "Journal", "2026-12-03", "20", "0", "Clearing fees")],
];

function serveStatement(api: FakeApi, transactionsPath: string, chain = pages) {
  api.get(transactionsPath, ({ query }) => {
    expect(query.get("history")).toBe("complete");
    const offset = Number(query.get("historyOffset"));
    const index = offset === 0 ? 0 : 1;
    if (index === 1) expect(query.get("historyToken")).toBe("agent-chain");
    const items = chain[index];
    return {
      companyId: Number(query.get("historyCompanyId")),
      snapshotToken: "agent-chain",
      offset,
      total: 3,
      items,
      nextOffset: index === 0 ? 2 : null,
      metadata: index === 0 ? { opening: { balance: 100 }, postedCount: 3, memoCount: 0 } : null,
    };
  });
}

async function openStatement(page: RenderedPage) {
  await page.user.click(await screen.findByTestId("button-select-agent-ledger-101"));
  return screen.findByTestId("row-voucher-93");
}

async function keepOnlyPayments(page: RenderedPage) {
  await page.user.click(screen.getByTestId("agent-statement-desktop-type"));
  const filter = await screen.findByRole("dialog", { name: "Type column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Payment" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
}

function expectWholeChainTotals() {
  const closing = screen.getByTestId("row-closing-balance");
  expect(closing).toHaveTextContent(money(70));
  expect(closing).toHaveTextContent(money(30));
  expect(closing).toHaveTextContent(money(140));
  expect(screen.getByTestId("row-opening-balance")).toHaveTextContent(money(100));
}

it("reads the whole ERP chain, then filters by type with unchanged balances, totals and print copy", async () => {
  const page = renderPage(<Agents />, {
    route: "/agents",
    api: (api) => {
      api.get("/api/accounts/all", [account]);
      api.get("/api/agent-accounts", [
        { id: 1, companyId: 1, accountId: account.id, accountType: "ledger", accountName: account.name },
      ]);
      serveStatement(api, "/api/accounts/ledger/101/transactions");
    },
  });
  await openStatement(page);
  expect(page.api.callsTo("GET", "/api/accounts/ledger/101/transactions")).toHaveLength(2);
  expect(screen.getByTestId("row-voucher-93")).toHaveTextContent(money(140));

  await keepOnlyPayments(page);

  expect(screen.getByTestId("row-voucher-91")).toHaveClass("hidden", "print:table-row");
  expect(screen.getByTestId("row-voucher-93")).toHaveClass("hidden", "print:table-row");
  const payment = screen.getByTestId("row-voucher-92");
  expect(payment).not.toHaveClass("hidden");
  expect(payment).toHaveTextContent(money(120));
  expect(screen.getByTestId("agent-statement-filtered")).toHaveTextContent(/1.*3/);
  expectWholeChainTotals();

  const toolbar = screen.getByTestId("agent-statement-filters");
  for (const column of ["Debit", "Credit", "Balance"]) expect(within(toolbar).queryByText(column)).toBeNull();
  expect(page.writes()).toEqual([]);
});

it("filters the Factory agent statement by particulars over the complete chain", async () => {
  const page = renderPage(<Agents />, {
    route: "/factory/agents",
    appMode: "factory",
    company: { id: 1, companyType: "factory" },
    api: (api) => {
      api.get("/api/factory/agents/accounts", [account]);
      api.get("/api/factory/agents/pinned", [
        { id: 1, companyId: 1, accountId: account.id, accountType: "ledger", accountName: account.name },
      ]);
      api.get("/api/factory/fx-agent-wallets", { wallets: [] });
      serveStatement(api, "/api/factory/agents/ledger/101/transactions");
    },
  });
  await openStatement(page);
  expect(page.api.callsTo("GET", "/api/factory/agents/ledger/101/transactions")).toHaveLength(2);

  await page.user.click(screen.getByTestId("agent-statement-desktop-particulars"));
  const filter = await screen.findByRole("dialog", { name: "Particulars column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "Clearing fees" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

  expect(screen.getByTestId("row-voucher-91")).toHaveClass("hidden");
  expect(screen.getByTestId("row-voucher-92")).toHaveClass("hidden");
  expect(screen.getByTestId("row-voucher-93")).not.toHaveClass("hidden");
  expect(screen.getByTestId("row-voucher-93")).toHaveTextContent(money(140));
  expectWholeChainTotals();
  expect(page.writes()).toEqual([]);
});

it("refuses a chain that repeats a row and shows no statement or rules", async () => {
  const repeated = [pages[0], [pages[0][1]]];
  const page = renderPage(<Agents />, {
    route: "/agents",
    api: (api) => {
      api.get("/api/accounts/all", [account]);
      api.get("/api/agent-accounts", [
        { id: 1, companyId: 1, accountId: account.id, accountType: "ledger", accountName: account.name },
      ]);
      serveStatement(api, "/api/accounts/ledger/101/transactions", repeated);
    },
  });
  await page.user.click(await screen.findByTestId("button-select-agent-ledger-101"));
  expect(await screen.findByText(/Duplicate or invalid history row/)).toBeInTheDocument();
  expect(screen.queryByTestId("row-voucher-91")).toBeNull();
  expect(screen.queryByTestId("agent-statement-filters")).toBeNull();
  expect(page.writes()).toEqual([]);
});
