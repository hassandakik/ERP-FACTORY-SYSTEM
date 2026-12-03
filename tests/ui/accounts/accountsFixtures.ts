/** Shared fixtures for the Accounts Overview and account statement tests. */
import type { FakeApi } from "../fakeApi";

export const account = (
  type: string,
  accountId: number,
  name: string,
  balance: number,
  balanceSide: "Dr" | "Cr" | null,
  over: Record<string, unknown> = {}
) => ({
  id: `${type}-${accountId}`,
  accountId,
  type,
  code: `C-${accountId}`,
  name,
  balance,
  balanceSide,
  active: true,
  ...over,
});

export const CUSTOMER = account("customer", 7, "Diallo Trading", 1250.5, "Dr");
export const CASH = account("ledger", 3, "Cash in Hand", 400, "Dr", { accountType: "Asset", openingBalance: 25 });
export const SUPPLIER = account("supplier", 4, "Kano Mills", 300, "Cr");
export const DORMANT = account("ledger", 9, "Old Petty Cash", 0, null);
export const ACCOUNTS = [CUSTOMER, CASH, SUPPLIER, DORMANT];

export const entry = (
  voucherId: number,
  debit: string,
  credit: string,
  voucherNumber: string,
  voucherType: string,
  date: string
) => ({
  entryId: voucherId * 10,
  voucherId,
  debitAmount: debit,
  creditAmount: credit,
  narration: `${voucherNumber} narration`,
  voucherNumber,
  voucherType,
  voucherDate: date,
  voucherDescription: `${voucherNumber} description`,
});

type Entry = { debitAmount: string; creditAmount: string };
/** One continuous statement chunk, as GET /api/accounts/:type/:id/transactions returns it. */
export const statement = (transactions: Entry[], opening: number, over: Record<string, unknown> = {}) => {
  const debit = transactions.reduce((s, t) => s + Number(t.debitAmount), 0);
  const credit = transactions.reduce((s, t) => s + Number(t.creditAmount), 0);
  return {
    transactions,
    preNetBalance: opening,
    periodPreNetBalance: opening,
    periodDebitTotal: debit,
    periodCreditTotal: credit,
    closingNetBalance: opening + debit - credit,
    total: transactions.length,
    limit: 250,
    asOfDate: "2026-12-03",
    startDate: null,
    endDate: "",
    continuous: true,
    chunkOpeningNet: opening,
    hasMore: false,
    nextCursor: null,
    ...over,
  };
};

export const CUSTOMER_STATEMENT = statement(
  [entry(11, "500", "0", "SV-0011", "sales", "2026-11-02"), entry(12, "0", "200", "RV-0012", "receipt", "2026-11-05")],
  950.5
);

export function accountsApi(api: FakeApi, accounts: unknown[] = ACCOUNTS) {
  api.get("/api/accounts/all", { accounts, asOfDate: "2026-12-03" });
  api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [] });
  api.get("/api/ledger-accounts/parent-groups", []);
  api.get("/api/accounts/display-layout", { layout: null });
}
