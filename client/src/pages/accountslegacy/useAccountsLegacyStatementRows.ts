// Extracted from ./useAccountsLegacyModel.ts
import { isInternalHistoricalSupplierRoutineRow } from "@shared/internalHistoricalSupplierRoutineRow";
import { useMemo } from "react";
import { Transaction } from "../accounts/accountTypes";
import { readNotInLedger } from "./NotInLedgerSection";
import { useAccountsLegacyStatementModel } from "./useAccountsLegacyStatementModel";

export function useAccountsLegacyStatementRows() {
  const st = useAccountsLegacyStatementModel();

  // Unwrap response — when a startDate filter is active the backend returns
  // { transactions, preNetBalance } so we can compute the correct opening balance.
  const transactions: Transaction[] = useMemo(() => {
    if (!st.rawTransactionData) return [];
    if (Array.isArray(st.rawTransactionData)) return st.rawTransactionData;
    const posted: Transaction[] = st.rawTransactionData.transactions ?? [];
    // Historical factory invoices already affect Parties balances. Present their
    // operational amounts as dated statement rows, never as new GL postings.
    const memo = readNotInLedger(st.rawTransactionData);
    if (!memo) return posted;
    const historical: Transaction[] = memo.rows
      .filter((row) => row.amountUsd !== null && row.amountUsd !== undefined)
      .map((row, index) => ({
        entryId: -1000000 - index,
        voucherId: -1000000 - index,
        voucherNumber: row.voucherNumber,
        voucherType: "Historical Factory Invoice",
        voucherDate: row.voucherDate,
        voucherDescription: row.voucherDescription,
        narration: row.voucherDescription,
        destination: row.destination ?? null,
        debitAmount: row.debitAmount,
        creditAmount: row.creditAmount,
      }));
    return [...posted, ...historical].sort(
      (a, b) => a.voucherDate.localeCompare(b.voucherDate) || a.entryId - b.entryId
    );
  }, [st.rawTransactionData]);

  // The continuous statement chunk also carries these optional fields.
  const statementPayload = st.rawTransactionData as
    | (NonNullable<typeof st.rawTransactionData> & {
        customerId?: number | null;
        notInLedger?: { prePeriodTotal?: unknown } | null;
      })
    | undefined;

  // Expose customer ownership from the active statement query reactively. A linked
  // Factory customer account has type "ledger", so name/type alone cannot
  // reliably identify it. Passing this value as a prop avoids reading a
  // non-subscribed query-cache snapshot in AccountStatementView.
  const statementCustomerId: number | null =
    statementPayload &&
    !Array.isArray(statementPayload) &&
    Number.isSafeInteger(statementPayload.customerId) &&
    (statementPayload.customerId ?? 0) > 0
      ? (statementPayload.customerId ?? null)
      : null;

  // broughtForwardBalance = stored account opening balance + net of all entries before the period start.
  // openingBalance from the API is always an unsigned positive number; openingBalanceSide carries the sign.
  // Cr opening balances must be negated (convention: positive = Dr, negative = Cr).
  const broughtForwardBalance = useMemo(() => {
    const rawOB = parseFloat(String(st.d.selectedAccount?.openingBalance ?? 0)) || 0;
    const obSide = st.d.selectedAccount?.openingBalanceSide || "Dr";
    const storedOB = obSide === "Cr" ? -rawOB : rawOB;
    if (!statementPayload || Array.isArray(statementPayload)) return storedOB;
    const memoPrePeriod = Number(statementPayload.notInLedger?.prePeriodTotal ?? 0);
    return storedOB + (statementPayload.preNetBalance ?? 0) + (Number.isFinite(memoPrePeriod) ? memoPrePeriod : 0);
  }, [statementPayload, st.d.selectedAccount]);

  // Calculate ALL original posted lines first. The archived historical
  // supplier batch must continue to affect running and closing balances.
  // Only its routine table/card rows are removed from the interactive list.
  const allVouchersWithBalance = useMemo(() => {
    if (!transactions.length) return [];
    let runBal = broughtForwardBalance;
    return transactions.map((t) => {
      const dr = parseFloat(t.debitAmount) || 0;
      const cr = parseFloat(t.creditAmount) || 0;
      runBal += dr - cr;
      return { ...t, totalDebit: dr, totalCredit: cr, runningBalance: runBal };
    });
  }, [transactions, broughtForwardBalance]);

  const vouchersWithBalance = useMemo(
    () =>
      allVouchersWithBalance.filter(
        (row) =>
          !isInternalHistoricalSupplierRoutineRow({
            companyId: row.companyId ?? st.d.selectedCompany?.id,
            voucherId: row.voucherId,
            voucherDate: row.voucherDate,
            voucherNumber: row.voucherNumber,
            voucherDescription: row.voucherDescription,
            createdAt: row.createdAt,
          })
      ),
    [allVouchersWithBalance, st.d.selectedCompany?.id]
  );

  const closingBalance = useMemo(() => {
    if (allVouchersWithBalance.length > 0) {
      return allVouchersWithBalance[allVouchersWithBalance.length - 1].runningBalance;
    }
    return broughtForwardBalance;
  }, [allVouchersWithBalance, broughtForwardBalance]);
  return { st, statementCustomerId, broughtForwardBalance, vouchersWithBalance, closingBalance };
}
