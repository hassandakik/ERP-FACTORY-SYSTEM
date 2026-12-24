/** Accounts and Parties without a connection: saved balances first, else the saved name list, else say so. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { renderPage } from "../pageHarness";

const NOW = 5000;
const read = (page: string, label: string, body: unknown, over: Partial<SavedStockQueryRead> = {}) => ({
  page,
  label,
  body: typeof body === "string" ? body : JSON.stringify(body),
  cachedAt: 1000,
  expiresAt: 9000,
  variants: [],
  ...over,
});
const NO_LIST = "This directory wasn’t saved for this company.";

describe("saved accounts", () => {
  const cash = { accountId: 3, code: "CASH", name: "Main Cash", balance: "-40", active: true };
  const balances = (over: object = {}, copy: Partial<SavedStockQueryRead> = {}) =>
    read(
      "/accounts",
      "/api/offline-reports/account-balances",
      { basisVersion: "offline-account-balances-book-v1", companyId: 7, complete: true, rows: [cash], ...over },
      copy
    );
  const names = (rows: unknown, copy: Partial<SavedStockQueryRead> = {}) =>
    read("/accounts", "/api/ledger-accounts", rows, copy);
  const open = (...reads: SavedStockQueryRead[]) =>
    renderPage(<OfflineAccountsDirectory companyId={7} now={NOW} reads={reads} />);
  const rows = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole("cell")
          .map((cell) => cell.textContent)
      );

  it("shows the newest balances, with a negative one on the credit side", () => {
    open(
      balances({ rows: [{ ...cash, balance: 5, balanceSide: "Dr" }] }),
      balances(
        { rows: [cash, { accountId: 4, name: "Unnumbered", balance: 1250.5, balanceSide: "Dr" }] },
        { cachedAt: 2000 }
      )
    );
    expect(rows()).toEqual([
      ["CASH", "Main Cash", "40.00", "Cr"],
      ["—", "Unnumbered", "1,250.50", "Dr"],
    ]);
  });

  it.each([
    ["another company's balances", balances({ companyId: 8 })],
    ["an unfinished download", balances({ complete: false })],
    ["a row without a name", balances({ rows: [{ ...cash, name: " " }] })],
    ["a row without an amount", balances({ rows: [{ ...cash, balance: "" }] })],
    ["a row that is not an account", balances({ rows: [null] })],
    ["an expired copy", balances({}, { expiresAt: NOW })],
    ["a damaged copy", { ...balances(), body: "{" }],
    ["a list instead of a report", { ...balances(), body: "[]" }],
  ])("falls back to the saved names for %s", (_reason, bad) => {
    open(
      bad,
      names([
        { id: 3, code: "CASH", name: "Main Cash", active: true },
        { id: 5, code: "OLD", name: "Old", active: false },
      ])
    );
    expect(rows()).toEqual([
      ["CASH", "Main Cash", "Active"],
      ["OLD", "Old", "Inactive"],
    ]);
  });

  it.each([
    ["nothing was saved"],
    ["the saved names are damaged", names("{")],
    ["the saved names are not a list", names({ rows: [] })],
    ["a saved name has no code", names([{ id: 3, code: "", name: "Main Cash", active: true }])],
    ["a saved name is empty", names([null])],
    ["the saved names have expired", names([], { expiresAt: 1 })],
  ])("says so when %s", (_reason, ...reads: SavedStockQueryRead[]) => {
    open(...reads);
    expect(screen.getByText(NO_LIST)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("saved parties", () => {
  const party = { id: 1, code: "P-1", legalName: "Kano Mills", balance: 90, balanceSide: "Cr" };
  const balances = (kind: "supplier" | "customer", over: object = {}) =>
    read("/parties", `/api/offline-reports/${kind}-balances`, {
      basisVersion: `offline-${kind}-balances-v1`,
      companyId: 7,
      complete: true,
      rows: [party],
      ...over,
    });
  const open = (...reads: SavedStockQueryRead[]) =>
    renderPage(<OfflinePartiesDirectory companyId={7} now={NOW} reads={reads} />);
  const names = (label: string) =>
    read("/parties", label, [{ id: 2, code: "P-2", legalName: "Accra Foods", active: true }]);

  it("treats suppliers and customers separately", () => {
    open(balances("supplier"), balances("customer", { companyId: 8 }));
    expect(screen.getByText("Kano Mills").closest("tr")).toHaveTextContent("P-1Kano Mills90.00Cr");
    expect(screen.getByText(NO_LIST)).toBeInTheDocument();
  });

  it("falls back to names when a balance row is damaged", () => {
    open(
      balances("supplier", { rows: [{ ...party, balance: "n/a" }] }),
      balances("customer", { rows: [{ ...party, id: 0 }] }),
      names("/api/suppliers"),
      names("/api/customers")
    );
    expect(screen.getAllByText("Accra Foods")).toHaveLength(2);
    expect(screen.queryByText("Kano Mills")).toBeNull();
  });
});
