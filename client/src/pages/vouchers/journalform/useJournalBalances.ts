import { useMemo } from "react";
import type { Account } from "@/components/AccountSidebar";
import { postedVoucherEffect } from "../postedVoucherEffect";
import { balanceAfterLines, type VoucherMoney } from "../voucherMoney";
import type { JournalFormData, JournalVoucherToEdit } from "./types";

type JournalLine = JournalFormData["entries"][number];

/** The balances beside journal lines: now, and once the journal is saved. */
export function useJournalBalances({
  sidebarAccounts,
  journalEntries,
  money,
  voucherToEdit,
}: {
  sidebarAccounts: Account[];
  journalEntries: JournalLine[];
  money: VoucherMoney;
  voucherToEdit: JournalVoucherToEdit | undefined;
}) {
  const posted = useMemo(() => postedVoucherEffect(voucherToEdit), [voucherToEdit]);

  // Undefined until the balances load, or for an account the server lists none for: never a false zero.
  const getAccountBalance = (accountType: string, accountId: number): number | undefined =>
    sidebarAccounts.find((account) => account.type === accountType && account.id === accountId)?.balance;

  /** The balance of a line's account after saving, or undefined when it cannot be worked out. */
  const getNewBalance = (entry: JournalLine | undefined): number | undefined => {
    if (!entry || entry.accountId <= 0) return undefined;
    const { accountType, accountId } = entry;
    const balance = getAccountBalance(accountType, accountId);
    if (balance === undefined) return undefined;
    const lines = journalEntries.filter((line) => line.accountType === accountType && line.accountId === accountId);
    const after = balanceAfterLines(balance - posted(accountType, accountId), lines, money);
    return Number.isFinite(after) ? after : undefined;
  };

  return { getAccountBalance, getNewBalance };
}
