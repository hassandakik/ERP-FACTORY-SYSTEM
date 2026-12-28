/** Opens the Analytics page (ERP or Factory) with realistic answers for every section. */
import { screen, waitFor, within } from "@testing-library/react";
import { defined } from "@shared/defined";
import Analytics from "@/pages/analytics/Analytics";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderPageOptions } from "../pageHarness";

interface AccountRow {
  accountId: number;
  name: string;
  balance: number | string;
  balanceSide?: "Dr" | "Cr" | null;
  type?: string;
  accountType?: string;
  subType?: string;
  code?: string;
  parentId?: number;
  customerId?: number;
}
export const account = ({ type = "ledger", balanceSide = "Dr", code = "", ...row }: AccountRow) => ({
  ...row,
  id: `${type}-${row.accountId}`,
  type,
  balanceSide,
  code,
  active: true,
});

export const ACCOUNTS = [
  account({ accountId: 10, name: "Buildings", accountType: "Asset", balance: 0 }),
  account({ accountId: 11, name: "Warehouse", accountType: "Asset", balance: 1000, parentId: 10 }),
  account({
    accountId: 12,
    name: "Depreciation",
    accountType: "Asset",
    balance: 250.5,
    balanceSide: "Cr",
    parentId: 10,
  }),
  account({ accountId: 13, name: "Empty asset", accountType: "Asset", balance: 0 }),
  account({ accountId: 14, name: "Inventory", accountType: "Asset", balance: 9999, code: "INVENTORY" }),
  account({ accountId: 20, name: "Trade creditors", accountType: "Liability", balance: 400, balanceSide: "Cr" }),
  account({ accountId: 21, name: "Insurance - Sam", accountType: "Liability", balance: 70, balanceSide: "Cr" }),
  account({ accountId: 30, name: "Till", accountType: "Cash", balance: "75.25" }),
  account({ accountId: 31, name: "Petty Cash", type: "bank", balance: 20, balanceSide: "Cr" }),
  account({ accountId: 40, name: "Main Bank", accountType: "Bank", balance: 5000 }),
  account({ accountId: 41, name: "Truck loan", accountType: "Loans", balance: 800, balanceSide: "Cr" }),
  account({ accountId: 50, name: "Salary Expense - Workers", accountType: "Expense", balance: 0 }),
  account({ accountId: 51, name: "Bonus - Lee", accountType: "Expense", balance: 0, parentId: 50 }),
];

const expense = (id: number, name: string, debit: number, credit = 0) => ({
  id,
  name,
  code: null,
  debit,
  credit,
  balance: debit - credit,
});
export const DIRECT = { accounts: [expense(60, "Freight", 300)], total: 300 };
export const INDIRECT = {
  accounts: [expense(51, "Bonus - Lee", 0), expense(52, "Salary - Ann", 100, 20), expense(61, "Refund", 0, 30)],
  total: 50,
};

/** Fixed answers of the page's own reads; `api` in the options overrides any of them. */
export function openAnalytics({ api, ...options }: RenderPageOptions = {}) {
  const factory = options.appMode === "factory";
  return renderPage(<Analytics />, {
    route: factory ? "/factory/analytics" : "/analytics",
    ...options,
    api: (fake: FakeApi) => {
      fake.get("/api/accounts/all", ACCOUNTS);
      fake.get("/api/factory/analytics/accounts", { accounts: ACCOUNTS });
      fake.get("/api/financial/sales", []);
      const expenses = factory ? "/api/factory/analytics" : "/api/reports/net-profit-statement";
      fake.get(`${expenses}/direct-expenses`, DIRECT);
      fake.get(`${expenses}/indirect-expenses`, INDIRECT);
      api?.(fake);
    },
  });
}
export type AnalyticsPage = ReturnType<typeof openAnalytics>;

export const section = (page: AnalyticsPage, key: string) => page.user.click(screen.getByTestId(`tab-${key}`));

/** The table row with this name, as "cell | cell | …". */
export function rowText(name: string | RegExp, scope: HTMLElement = document.body) {
  return within(within(scope).getByRole("row", { name }))
    .getAllByRole("cell")
    .map((cell) => cell.textContent)
    .join(" | ");
}

/** An account in the section's table; the Largest accounts bars above it repeat some names. */
export function accountCell(name: string): HTMLElement {
  return defined(
    screen.getAllByText(name).find((element) => element.closest("table")),
    `${name} in the accounts table`
  );
}
export const findAccountCell = (name: string) => waitFor(() => accountCell(name));
