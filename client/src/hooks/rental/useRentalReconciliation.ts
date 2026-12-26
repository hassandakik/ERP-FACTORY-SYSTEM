import { defined } from "@shared/defined";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  accountBalanceHistoryBridge,
  propertiesAccountBalanceSplit,
  cents,
  receiptTotals,
  type ReceiptRow,
} from "@/pages/properties/property-rental/paymentsReceiptMath";
import { HISTORICAL_RENT_CUTOFF } from "@/pages/properties/property-rental/historicalRentSnapshot";
import { resolveHistoricalRentalLedgerAccounts } from "@/pages/properties/config/historicalRentReportingPolicy";
import { panelsText } from "@/i18n/catalog/panels";

/** Read-only ledger reconciliation. Fetches accounting statements but NEVER writes. */
export type ReconciliationSnapshot = {
  companyId: number | undefined;
  loading: boolean;
  verified: boolean;
  accountSum: number | null;
  aliCashLedgerId: number | null;
  cashboxLedgerId: number | null;
  rentAndCashBalance: number | null;
  depositBalance: number | null;
  guaranteeCashOverlap: number | null;
  recorded: number;
  netAdjustment: number | null;
  reconciled: number | null;
  difference: number | null;
};

export type ReconciliationPayment = ReceiptRow & {
  voucherId: number | null;
  reconciliationCategory?: string;
  currency?: string;
};

type LedgerAccount = { id: number; code: string; name: string };
type LedgerMovement = { debitAmount?: string | number | null; creditAmount?: string | number | null };
type LedgerStatement = { transactions: LedgerMovement[] };

function postedMovement(statement: LedgerStatement | undefined, side: "debit" | "credit"): number | null {
  if (!statement) return null;
  return statement.transactions.reduce(
    (total, entry) =>
      total +
      (side === "debit"
        ? cents(entry.debitAmount) - cents(entry.creditAmount)
        : cents(entry.creditAmount) - cents(entry.debitAmount)),
    0
  );
}

async function fetchLedgerStatement(accountId: number, failure: string, query = ""): Promise<LedgerStatement> {
  const response = await fetch("/api/accounts/ledger/" + accountId + "/transactions" + query, {
    credentials: "include",
  });
  if (!response.ok) throw new Error(failure);
  return response.json();
}

export function useRentalReconciliation({
  payments,
  companyId,
  isLoading,
  isError = false,
}: {
  payments: ReconciliationPayment[];
  companyId: number | undefined;
  isLoading: boolean;
  isError?: boolean;
}): ReconciliationSnapshot {
  const { data: accounts, isError: accountsError, isLoading: accountsLoading } = useReconciliationAccounts(companyId);

  const { withdrawal, deposits, ali, cashbox, cashboxAmbiguous } = resolveHistoricalRentalLedgerAccounts(
    companyId,
    accountsError ? [] : (accounts ?? [])
  );

  const {
    data: withdrawalStatement,
    isError: withdrawalError,
    isLoading: withdrawalLoading,
  } = useQuery<LedgerStatement>({
    queryKey: ["/api/accounts/ledger", withdrawal?.id, "transactions", HISTORICAL_RENT_CUTOFF, companyId],
    enabled: !!companyId && !!withdrawal,
    queryFn: async () =>
      fetchLedgerStatement(
        defined(withdrawal, "rent withdrawal account").id,
        panelsText("panels.cannotLoadHpRental"),
        "?endDate=" + HISTORICAL_RENT_CUTOFF
      ),
  });
  const {
    data: depositsStatement,
    isError: depositsError,
    isLoading: depositsLoading,
  } = useQuery<LedgerStatement>({
    queryKey: ["/api/accounts/ledger", deposits?.id, "transactions", "all", companyId],
    enabled: !!companyId && !!deposits,
    queryFn: async () =>
      fetchLedgerStatement(
        defined(deposits, "rent deposits account").id,
        panelsText("panels.cannotLoadTenantDeposits")
      ),
  });
  const {
    data: aliStatement,
    isError: aliError,
    isLoading: aliLoading,
  } = useQuery<LedgerStatement>({
    queryKey: ["/api/accounts/ledger", ali?.id, "transactions", "all", companyId],
    enabled: !!companyId && !!ali,
    queryFn: async () =>
      fetchLedgerStatement(defined(ali, "ALI rent cash account").id, panelsText("panels.cannotLoadAliKolwezi")),
  });

  const {
    data: cashboxStatement,
    isError: cashboxError,
    isLoading: cashboxLoading,
  } = useQuery<LedgerStatement>({
    queryKey: ["/api/accounts/ledger", cashbox?.id, "transactions", "all", companyId],
    enabled: !!companyId && !!cashbox,
    queryFn: async () =>
      fetchLedgerStatement(defined(cashbox, "rent cashbox account").id, panelsText("panels.cannotLoadPropertiesRent")),
  });

  const totals = useMemo(() => receiptTotals(payments), [payments]);
  const aliLedgerId = ali?.id;
  const cashboxLedgerId = cashbox?.id;
  const bridge = useMemo(
    () =>
      accountBalanceHistoryBridge(
        payments,
        aliLedgerId == null ? null : [aliLedgerId, ...(cashboxLedgerId == null ? [] : [cashboxLedgerId])]
      ),
    [payments, aliLedgerId, cashboxLedgerId]
  );
  // Each ledger total is independent of payment-history reconciliation.
  // A missing or failed statement must never become a fabricated zero.
  const withdrawalAmount = getWithdrawalAmount(withdrawal, withdrawalError, withdrawalStatement);
  const depositAmount = getDepositAmount(deposits, depositsError, depositsStatement);
  const aliAmount = getAliAmount(ali, aliError, aliStatement);
  const isCashboxUnavailable = () =>
    accountsError || !accounts || cashboxAmbiguous || cashboxError
      ? null
      : cashbox
        ? postedMovement(cashboxStatement, "debit")
        : 0;
  const cashboxAmount = isCashboxUnavailable();
  // Account-balance presentation: cash may also include guarantee deposits.
  // Do not label this rent-only or count the result as distinct receipts.
  const { rentAndCashBalance, accountSum } = propertiesAccountBalanceSplit(
    withdrawalAmount,
    depositAmount,
    aliAmount,
    cashboxAmount
  );
  const difference =
    accountSum !== null && bridge.reconciledTotal !== null ? accountSum - bridge.reconciledTotal : null;
  const mixedCurrency = payments.some((row) => row.currency && row.currency.toUpperCase() !== "USD");
  const loading = isLoading || accountsLoading || withdrawalLoading || depositsLoading || aliLoading || cashboxLoading;
  const unavailable = buildUnavailable({
    isError,
    accountsError,
    withdrawalError,
    depositsError,
    aliError,
    cashboxError,
    cashboxAmbiguous,
    withdrawal,
    deposits,
    ali,
    mixedCurrency,
  });
  const verified = !loading && !unavailable && difference === 0;
  const buildRentalReconciliationResult = () => ({
    companyId,
    loading: loading || unavailable,
    verified,
    accountSum,
    aliCashLedgerId: ali?.id ?? null,
    cashboxLedgerId: cashbox?.id ?? null,
    rentAndCashBalance,
    depositBalance: depositAmount,
    guaranteeCashOverlap: bridge.cashAndLiabilityOverlap,
    recorded: totals.recorded,
    netAdjustment: bridge.netAdjustment,
    reconciled: bridge.reconciledTotal,
    difference,
  });
  return buildRentalReconciliationResult();
}

function buildUnavailable({
  isError,
  accountsError,
  withdrawalError,
  depositsError,
  aliError,
  cashboxError,
  cashboxAmbiguous,
  withdrawal,
  deposits,
  ali,
  mixedCurrency,
}: {
  isError: boolean;
  accountsError: boolean;
  withdrawalError: boolean;
  depositsError: boolean;
  aliError: boolean;
  cashboxError: boolean;
  cashboxAmbiguous: boolean;
  withdrawal: LedgerAccount | undefined;
  deposits: LedgerAccount | undefined;
  ali: LedgerAccount | undefined;
  mixedCurrency: boolean;
}) {
  return (
    [isError, accountsError, withdrawalError, depositsError, aliError, cashboxError].some(Boolean) ||
    cashboxAmbiguous ||
    !withdrawal ||
    !deposits ||
    !ali ||
    mixedCurrency
  );
}
function useReconciliationAccounts(companyId: number | undefined) {
  return useQuery<LedgerAccount[]>({
    queryKey: ["/api/accounts/all-ledger", { companyId, purpose: "properties-cash-reconciliation" }],
    enabled: !!companyId,
    queryFn: async () => {
      const response = await fetch("/api/accounts/all-ledger", { credentials: "include" });
      if (!response.ok) throw new Error(panelsText("panels.cannotLoadAccountsList"));
      return response.json();
    },
  });
}

function getWithdrawalAmount(
  withdrawal: LedgerAccount | undefined,
  withdrawalError: boolean,
  withdrawalStatement: LedgerStatement | undefined
) {
  return withdrawal && !withdrawalError ? postedMovement(withdrawalStatement, "debit") : null;
}

function getDepositAmount(
  deposits: LedgerAccount | undefined,
  depositsError: boolean,
  depositsStatement: LedgerStatement | undefined
) {
  return deposits && !depositsError ? postedMovement(depositsStatement, "credit") : null;
}

function getAliAmount(ali: LedgerAccount | undefined, aliError: boolean, aliStatement: LedgerStatement | undefined) {
  return ali && !aliError ? postedMovement(aliStatement, "debit") : null;
}
