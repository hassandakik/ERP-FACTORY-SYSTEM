// Extracted from ./FxAgentEurStatement.tsx
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { useFxAgentEurStatementState } from "./fxEurStatementUrl";

export function useFxAgentEurStatementModel(props: {
  walletId: number;
  periodFilter: PeriodFilterValue;
  hideBalances: boolean;
}) {
  const {
    allSelected,
    confirmDelete,
    data,
    deleteMutation,
    error,
    hideBalances,
    isPending,
    periodFilter,
    recordChanges,
    reverseId,
    reverseMutation,
    reverseReason,
    selectable,
    selectedIds,
    selectedPayments,
    setConfirmDelete,
    setReverseId,
    setReverseReason,
    setSelectedIds,
    setShowDeleted,
    showDeleted,
    toggle,
    walletId,
  } = useFxAgentEurStatementState(props);
  return {
    allSelected,
    confirmDelete,
    data,
    deleteMutation,
    error,
    hideBalances,
    isPending,
    periodFilter,
    recordChanges,
    reverseId,
    reverseMutation,
    reverseReason,
    selectable,
    selectedIds,
    selectedPayments,
    setConfirmDelete,
    setReverseId,
    setReverseReason,
    setSelectedIds,
    setShowDeleted,
    showDeleted,
    toggle,
    walletId,
  };
}
