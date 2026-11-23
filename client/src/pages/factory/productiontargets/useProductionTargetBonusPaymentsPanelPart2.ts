// Extracted from ./ProductionTargetBonusPaymentsPanelView.tsx
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { api, type PostResult } from "./ProductionTargetBonusPaymentsPanelTypes";
import type { useProductionTargetBonusPaymentsPanelPart1 } from "./useProductionTargetBonusPaymentsPanelPart1";

export function useProductionTargetBonusPaymentsPanelPart2({
  data,
  selected,
  accountResponse,
  accountId,
  paymentDate,
  isLoading,
  toast,
  setSelected,
  setReviewOpen,
  reverseRow,
  reversalDate,
  reversalReason,
  setReverseRow,
  setReversalReason,
}: Pick<
  ReturnType<typeof useProductionTargetBonusPaymentsPanelPart1>,
  | "data"
  | "selected"
  | "accountResponse"
  | "accountId"
  | "paymentDate"
  | "isLoading"
  | "toast"
  | "setSelected"
  | "setReviewOpen"
  | "reverseRow"
  | "reversalDate"
  | "reversalReason"
  | "setReverseRow"
  | "setReversalReason"
>) {
  const rows = useMemo(() => data?.payments ?? [], [data]);
  const payable = rows.filter(
    (row) => row.decisionStatus === "approved" && !row.paymentStatus && Number(row.approvedAmount) > 0
  );
  const chosen = useMemo(
    () =>
      rows.filter(
        (row) =>
          selected.includes(row.reviewId) &&
          row.decisionStatus === "approved" &&
          !row.paymentStatus &&
          Number(row.approvedAmount) > 0
      ),
    [rows, selected]
  );
  const total = chosen.reduce((sum, row) => sum + Number(row.approvedAmount), 0);
  const allChosen = payable.length > 0 && payable.every((row) => selected.includes(row.reviewId));
  const cashAccounts = (accountResponse?.accounts ?? []).filter(
    (account) => !account.openingCurrency || account.openingCurrency.toUpperCase() === "USD"
  );
  const canPost = chosen.length > 0 && !!accountId && !!paymentDate && !isLoading;

  const postMutation = useMutation({
    mutationFn: () =>
      api<PostResult>("POST", "/api/factory/staff-tracking/production-bonuses/pay", {
        confirm: true,
        paymentDate,
        currency: "USD",
        cashAccountId: Number(accountId),
        selections: chosen.map((row) => ({
          date: row.date,
          workerId: row.workerId,
          expectedAmount: String(row.approvedAmount),
        })),
      }),
    onSuccess: (result) => {
      toast({
        title: "Production bonus payment posted",
        description: `${result.posted} payments posted; ${result.replayed} safe retries. Check Factory Daybook and accounting.`,
      });
      setSelected([]);
      setReviewOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/staff-tracking/production-bonuses"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/staff-tracking/production-bonuses/payments"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-bonuses"] });
    },
    onError: (error: Error) => {
      setReviewOpen(false);
      toast({ title: "Payment not posted", description: error.message, variant: "destructive" });
    },
  });

  const reverseMutation = useMutation({
    mutationFn: () =>
      api("POST", `/api/factory/staff-tracking/production-bonuses/payments/${reverseRow!.paymentId}/reverse`, {
        confirm: true,
        reversalDate,
        reason: reversalReason,
      }),
    onSuccess: () => {
      toast({
        title: "Production bonus payment reversed",
        description: "The original payment remains in audit history.",
      });
      setReverseRow(null);
      setReversalReason("");
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/staff-tracking/production-bonuses/payments"] });
    },
    onError: (error: Error) =>
      toast({
        title: "Reversal not posted",
        description: error.message,
        variant: "destructive",
      }),
  });
  return { rows, payable, chosen, total, allChosen, cashAccounts, canPost, postMutation, reverseMutation };
}
