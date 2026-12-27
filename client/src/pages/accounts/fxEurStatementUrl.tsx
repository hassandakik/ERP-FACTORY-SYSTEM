// Extracted from ./FxAgentEurStatement.tsx to keep that module under the source-size cap.
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { type ExistingRecordChangeAccess, useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import type { EurStatement } from "./fxEurStatementUrlTypes";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsText, accountsCatalog } from "@/i18n/catalog/accounts";

export const eur = (amount: string) =>
  formatNumber(Number(amount), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fxEurStatementUrl(walletId: number, period: PeriodFilterValue, extension = "", showDeleted = false) {
  const params = new URLSearchParams();
  if (period.fromDate) params.set("startDate", period.fromDate);
  if (period.toDate) params.set("endDate", period.toDate);
  if (showDeleted) params.set("showDeleted", "true");
  return "/api/factory/fx-agent-wallets/" + walletId + "/statement" + extension + "?" + params.toString();
}

export function useFxAgentEurStatementState({
  walletId,
  periodFilter,
  hideBalances,
}: {
  walletId: number;
  periodFilter: PeriodFilterValue;
  hideBalances: boolean;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const recordChanges = useExistingRecordChangeAccess();
  const [showDeleted, setShowDeleted] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reverseId, setReverseId] = useState<number | null>(null);

  const { data, isPending, error } = useQuery<EurStatement>({
    queryKey: [
      "fx-agent-eur-statement",
      selectedCompany?.id,
      walletId,
      periodFilter.fromDate || null,
      periodFilter.toDate || null,
      showDeleted,
    ],
    queryFn: async () => {
      const response = await fetch(fxEurStatementUrl(walletId, periodFilter, "", showDeleted), {
        credentials: "include",
      });
      if (!response.ok) {
        const issue = await response.json().catch(() => null);
        throw new Error(issue?.message || t("accounts.couldNotLoadEur"));
      }
      return response.json();
    },
    enabled: walletId > 0 && !!selectedCompany?.id,
    staleTime: 0,
  });

  const selectable = useMemo(
    () =>
      recordChanges.allowed
        ? (data?.rows || []).filter((op) => op.kind === "EUR_SETTLEMENT" && !op.deleted && op.voucherId != null)
        : [],
    [data?.rows, recordChanges.allowed]
  );
  const selectedPayments = selectable.filter((op) => selectedIds.has(op.id));
  const allSelected = selectable.length > 0 && selectedPayments.length === selectable.length;
  const toggle = (id: number) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const invalidateFx = () => {
    void queryClient.invalidateQueries({ queryKey: ["fx-agent-eur-statement"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-agent-wallets"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
    void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
    void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
    void queryClient.invalidateQueries({ queryKey: ["account-statement"] });
    void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
    void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
    setSelectedIds(new Set());
  };
  const deleteMutation = useMutation({
    // FX EUR payment vouchers must be deleted individually: the generic bulk
    // endpoint deliberately rejects wallet-linked vouchers.
    mutationFn: async (voucherIds: number[]) => deleteFxVouchers(recordChanges, voucherIds),
    onSuccess: (count) =>
      toast({
        title: accountsText("accounts.countEurPaymentSDeleted", { count }),
        description: t("accounts.eurRestoredLinkedUsd"),
      }),
    onError: saveErrorToast(toast, { title: t("accounts.eurPaymentDeletion") }),
    onSettled: () => {
      invalidateFx();
      setConfirmDelete(false);
    },
  });
  const reverseMutation = useSaveAction({
    mutationFn: async (params: { conversionId: number; reason: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("POST", "/api/factory/fx-agent-wallets/" + walletId + "/reverse-conversion", {
        conversionId: params.conversionId,
        reason: params.reason,
        requestKey: "eur-ledger-reverse-" + params.conversionId + "-" + Date.now(),
      });
    },
    success: { title: t("accounts.eurConversion"), description: t("accounts.originalUsdBasis") },
    onSaved: () => {
      invalidateFx();
      setReverseId(null);
    },
    errorTitle: t("accounts.conversionReversal"),
  });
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
    selectable,
    selectedIds,
    selectedPayments,
    setConfirmDelete,
    setReverseId,
    setSelectedIds,
    setShowDeleted,
    showDeleted,
    toggle,
    walletId,
  };
}

async function deleteFxVouchers(recordChanges: ExistingRecordChangeAccess, voucherIds: number[]) {
  if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  let deleted = 0;
  for (const id of voucherIds) {
    try {
      await apiRequest("DELETE", "/api/vouchers/" + id);
      deleted++;
    } catch (error) {
      const message = error instanceof Error ? error.message : accountsText("accounts.unknownError");
      throw new Error(accountsText("accounts.deletedOfCountPaymentS", { deleted, count: voucherIds.length, message }), {
        cause: error,
      });
    }
  }
  return deleted;
}

export function FxAgentEurStatementDialogSection({
  reverseId,
  reverseMutation,
  setReverseId,
}: Pick<ReturnType<typeof useFxAgentEurStatementState>, "reverseId" | "reverseMutation" | "setReverseId">) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  return (
    <Dialog
      open={reverseId != null}
      onOpenChange={(open) => {
        if (!open && !reverseMutation.isPending) {
          setReverseId(null);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("accounts.reverseEurConversion")}</DialogTitle>
          <DialogDescription>{tNode("accounts.conversionRestores", { reverseId })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={reverseMutation.isPending} onClick={() => setReverseId(null)}>
            {t("accounts.cancel")}
          </Button>
          <Button
            disabled={reverseMutation.isPending || reverseId == null}
            onClick={() => {
              if (reverseId != null)
                reverseMutation.mutate({
                  conversionId: reverseId,
                  reason: `Reverse EUR conversion #${reverseId}`,
                });
            }}
            data-testid="fx-agent-eur-confirm-reverse"
          >
            {reverseMutation.isPending ? t("accounts.reversing") : t("accounts.reverseConversionLabel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FxAgentEurStatementAlertDialogSection({
  confirmDelete,
  deleteMutation,
  selectedPayments,
  setConfirmDelete,
}: Pick<
  ReturnType<typeof useFxAgentEurStatementState>,
  "confirmDelete" | "deleteMutation" | "selectedPayments" | "setConfirmDelete"
>) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  return (
    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tNode("accounts.deleteEurPaymentS", { count: selectedPayments.length })}</AlertDialogTitle>
          <AlertDialogDescription>{t("accounts.cancelsEachLinked")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteMutation.isPending}>{t("accounts.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={deleteMutation.isPending || selectedPayments.length === 0}
            onClick={(event) => {
              event.preventDefault();
              deleteMutation.mutate(selectedPayments.flatMap((op) => (op.voucherId == null ? [] : [op.voucherId])));
            }}
            data-testid="fx-agent-eur-confirm-delete"
          >
            {deleteMutation.isPending ? t("accounts.deleting") : t("accounts.deletePayments")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
