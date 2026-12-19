import type { Account } from "@/components/AccountSidebar";

export function selectHighlightedAccount(
  hasAccount: boolean,
  highlighted: Account | undefined,
  onSelect: (account: Account) => void
) {
  if (!hasAccount && highlighted) onSelect(highlighted);
}

export function commitPositiveAmount(
  amount: number,
  onAmountCommit: ((rowIndex: number) => void) | undefined,
  index: number
) {
  if (!isNaN(amount) && amount > 0 && onAmountCommit) onAmountCommit(index);
}
