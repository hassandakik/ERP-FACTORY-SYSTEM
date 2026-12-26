import { apiRequest } from "@/lib/queryClient";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { BankAccount } from "./voucherTypes";
import type { Account } from "@/components/AccountSidebar";
import { vouchersText } from "@/i18n/catalog/vouchers";

interface BalanceTransaction {
  debitAmount?: string | number | null;
  creditAmount?: string | number | null;
  currency?: string | null;
}

// Account statements return a response object, not a bare transaction array.
type AccountOpeningBalance = {
  openingBalance?: string | number | null;
  openingBalanceSide?: string | null;
};

async function readBalanceJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: "include" });
  if (!response.ok) {
    throw Object.assign(new Error(vouchersText("vouchers.couldNotLoadVoucher")), { status: response.status });
  }
  return response.json();
}

async function readBalanceTransactions(path: string): Promise<BalanceTransaction[]> {
  const body = await readBalanceJson<unknown>(path);
  const rows = Array.isArray(body)
    ? body
    : body && typeof body === "object" && "transactions" in body
      ? body.transactions
      : null;
  // Never turn an error payload or malformed statement into a zero balance.
  if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new Error(vouchersText("vouchers.invalidVoucherAccountStatement"));
  }
  return rows;
}

interface CurrencyLedgerBalance {
  currencyCode: string;
  netBalance?: string | number | null;
}

interface UseAccountBalanceProps {
  paymentAccountType: string;
  paymentAccountId: number;
  bankAccounts: BankAccount[];
  selectedAccountOpeningBalance?: string;
  sidebarAccounts?: Account[];
}

export function useAccountBalance({
  paymentAccountType,
  paymentAccountId,
  bankAccounts,
  selectedAccountOpeningBalance,
  sidebarAccounts,
}: UseAccountBalanceProps) {
  // Prefer the pre-computed balance that the voucher-sidebar endpoint already
  // calculates server-side from all voucher entries.  This is authoritative and
  // avoids a second round-trip that can return 0 on first render or drift from
  // the sidebar figure.
  const sidebarAccount = useMemo(
    () => sidebarAccounts?.find((a) => a.type === paymentAccountType && a.id === paymentAccountId) ?? null,
    [sidebarAccounts, paymentAccountType, paymentAccountId]
  );

  // Only run the fetch-based fallback when the sidebar data hasn't arrived yet
  // or (unlikely) doesn't include this particular account.
  const { data: fetchedBalance = 0 } = useQuery({
    queryKey: ["/api/accounts", paymentAccountType, paymentAccountId, "balance"],
    enabled: paymentAccountId > 0 && sidebarAccount === null,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (paymentAccountType === "bank") {
        const account = bankAccounts.find((b) => b.id === paymentAccountId);
        return account ? parseFloat(account.balance || "0") : 0;
      }
      if (paymentAccountType === "ledger") {
        return ledgerBalance(paymentAccountId);
      }
      if (paymentAccountType === "supplier") {
        return supplierBalance(paymentAccountId);
      }
      if (paymentAccountType === "employee") {
        const openingBalance = parseFloat(selectedAccountOpeningBalance || "0");
        const transactions = await readBalanceTransactions(`/api/accounts/employee/${paymentAccountId}/transactions`);
        return transactions.reduce((sum: number, t) => {
          return sum + parseFloat(String(t.creditAmount || "0")) - parseFloat(String(t.debitAmount || "0"));
        }, openingBalance);
      }
      if (paymentAccountType === "fixedAsset") {
        const openingBalance = parseFloat(selectedAccountOpeningBalance || "0");
        const transactions = await readBalanceTransactions(
          `/api/accounts/fixed-asset/${paymentAccountId}/transactions`
        );
        return transactions.reduce((sum: number, t) => {
          return sum + parseFloat(String(t.debitAmount || "0")) - parseFloat(String(t.creditAmount || "0"));
        }, openingBalance);
      }
      if (paymentAccountType === "customer") {
        return customerBalance(paymentAccountId);
      }
      if (paymentAccountType === "factorySupplier") {
        const res = await apiRequest("GET", `/api/factory/suppliers/${paymentAccountId}/balance`);
        const data = await res.json();
        return parseFloat(data.outstandingUsd || "0");
      }
      return 0;
    },
  });

  // Resolve final balance: sidebar wins when available.
  const accountBalance = sidebarAccount !== null ? (sidebarAccount.balance ?? 0) : fetchedBalance;

  const { data: accountCurrencyBalances } = useQuery<{ currency: string; balance: number }[] | null>({
    queryKey: ["/api/accounts", paymentAccountType, paymentAccountId, "currencyBalances"],
    enabled: paymentAccountId > 0 && (paymentAccountType === "supplier" || paymentAccountType === "factorySupplier"),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (paymentAccountType === "supplier") {
        const [supplier, transactions] = await Promise.all([
          readBalanceJson<AccountOpeningBalance>(`/api/suppliers/${paymentAccountId}`),
          readBalanceTransactions(`/api/accounts/supplier/${paymentAccountId}/transactions`),
        ]);
        const openingBalance = parseFloat(String(supplier.openingBalance || "0"));
        const currMap = new Map<string, number>();
        transactions.forEach((t) => {
          const curr = t.currency || "USD";
          currMap.set(
            curr,
            (currMap.get(curr) ?? 0) +
              parseFloat(String(t.creditAmount || "0")) -
              parseFloat(String(t.debitAmount || "0"))
          );
        });
        currMap.set("USD", (currMap.get("USD") ?? 0) + openingBalance);
        const result = Array.from(currMap.entries())
          .map(([currency, balance]) => ({ currency, balance }))
          .filter((r) => Math.abs(r.balance) >= 0.005);
        const hasNonUsd = result.some((r) => r.currency !== "USD");
        return hasNonUsd ? result : null;
      } else if (paymentAccountType === "factorySupplier") {
        const res = await fetch(`/api/factory/suppliers/${paymentAccountId}/broker-statement`, {
          credentials: "include",
        });
        if (!res.ok) return null;
        const data = await res.json();
        const ledgers: CurrencyLedgerBalance[] = data.currencyLedgers || [];
        if (ledgers.length <= 1) return null;
        return ledgers
          .map((section) => ({
            currency: section.currencyCode,
            balance: parseFloat(String(section.netBalance || "0")),
          }))
          .filter((r) => Math.abs(r.balance) >= 0.005);
      }
      return null;
    },
  });

  return { accountBalance, accountCurrencyBalances, sidebarAccount };
}

async function ledgerBalance(paymentAccountId: number | string) {
  const account = await readBalanceJson<AccountOpeningBalance>(`/api/ledger-accounts/${paymentAccountId}`);
  const transactions = await readBalanceTransactions(`/api/accounts/ledger/${paymentAccountId}/transactions`);
  let openingBalance = parseFloat(String(account.openingBalance || "0"));
  if (account.openingBalanceSide === "Cr") openingBalance = -openingBalance;
  return transactions.reduce((sum: number, t) => {
    return sum + parseFloat(String(t.debitAmount || "0")) - parseFloat(String(t.creditAmount || "0"));
  }, openingBalance);
}

async function supplierBalance(paymentAccountId: number | string) {
  const supplier = await readBalanceJson<AccountOpeningBalance>(`/api/suppliers/${paymentAccountId}`);
  const transactions = await readBalanceTransactions(`/api/accounts/supplier/${paymentAccountId}/transactions`);
  const openingBalance = parseFloat(String(supplier.openingBalance || "0"));
  return transactions.reduce((sum: number, t) => {
    return sum + parseFloat(String(t.creditAmount || "0")) - parseFloat(String(t.debitAmount || "0"));
  }, openingBalance);
}

async function customerBalance(paymentAccountId: number | string) {
  const customer = await readBalanceJson<AccountOpeningBalance>(`/api/customers/${paymentAccountId}`);
  const transactions = await readBalanceTransactions(`/api/accounts/customer/${paymentAccountId}/transactions`);
  const openingBalance = parseFloat(String(customer.openingBalance || "0"));
  return transactions.reduce((sum: number, t) => {
    return sum + parseFloat(String(t.debitAmount || "0")) - parseFloat(String(t.creditAmount || "0"));
  }, openingBalance);
}
