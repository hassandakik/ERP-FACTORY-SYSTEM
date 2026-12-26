import { errorToast } from "@/lib/errorToast";
// Extracted from ./useAccountsLegacyModel.ts: account, bank and WhatsApp-rule dialog state and mutations.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { updateLedgerAccountSchema } from "@shared/schema";
import type { UpdateLedgerAccount } from "@shared/schema";
import { useAccountsLegacyDialogsState } from "./useAccountsLegacyDialogsState";
import { API } from "@/lib/api/endpoints";
import { accountsText as t, accountsText } from "@/i18n/catalog/accounts";

export function useAccountsLegacyDialogsModel() {
  const dialogsState = useAccountsLegacyDialogsState();
  const {
    selectedCompany,
    toast,
    recordChanges,
    formatDisplayDate,
    formatAmount,
    isMultiCurrency,
    formatAmountForAccount,
    hideBalances,
    accountTabAccess,
    appMode,
    accountsListUrl,
    modePrefix,
    modeApiRequest,
    navigate,
    urlAccountId,
    urlAccountType,
    selectedAccount,
    setSelectedAccount,
    fromExternalNavRef,
    searchTerm,
    setSearchTerm,
    periodFilter,
    setPeriodFilter,
    onPeriodNavigate,
    alterSelectedAccount,
    setAlterSelectedAccount,
    findQuery,
    setFindQuery,
    debouncedFindQuery,
    expandedParents,
    setExpandedParents,
    selectedVoucherIds,
    setSelectedVoucherIds,
    showBulkDeleteConfirm,
    setShowBulkDeleteConfirm,
    showDeletedVouchers,
    setShowDeletedVouchers,
    parentGroupOpen,
    setParentGroupOpen,
    showDeleteAccountConfirm,
    setShowDeleteAccountConfirm,
    editDialogOpen,
    setEditDialogOpen,
    bulkDeleteMutation,
  } = dialogsState;

  // Form instances are created before the mutations whose callbacks reset them.
  const editForm = useForm<Omit<UpdateLedgerAccount, "id" | "companyId">>({
    resolver: zodResolver(updateLedgerAccountSchema.omit({ id: true, companyId: true })),
  });

  const deleteLedgerMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/ledger-accounts/${id}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? accountsText("accounts.deleteFailed"));
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: t("accounts.accountDeleted") });
      setEditDialogOpen(false);
      setAlterSelectedAccount(null);
      editForm.reset();
      void queryClient.invalidateQueries({ queryKey: [accountsListUrl] });
      void queryClient.invalidateQueries({ queryKey: ["/api/ledger-accounts/parent-groups", selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
    },
    onError: (err: ClientErrorLike) => {
      toast(errorToast(t("accounts.cannotDelete"), err?.message ?? t("accounts.unknownError")));
    },
  });

  const updateLedgerMutation = useMutation({
    mutationFn: async (data: {
      id: number;
      name?: string;
      accountType?: string;
      subType?: string | null;
      openingBalance?: string;
      openingBalanceSide?: string;
      active?: boolean;
      parentId?: number | null | undefined;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const { id, ...rest } = data;
      return apiRequest("PUT", `/api/ledger-accounts/${id}`, rest);
    },
    onSuccess: () => {
      toast({ title: t("accounts.accountUpdated") });
      void queryClient.invalidateQueries({ queryKey: [accountsListUrl] });
      void queryClient.invalidateQueries({ queryKey: ["/api/ledger-accounts/parent-groups", selectedCompany?.id] });
    },
    onError: (err: ClientErrorLike) => {
      toast(errorToast(t("accounts.updateFailed"), err?.message ?? t("accounts.unknownError")));
    },
  });

  return {
    selectedCompany,
    toast,
    recordChanges,
    formatDisplayDate,
    formatAmount,
    isMultiCurrency,
    formatAmountForAccount,
    hideBalances,
    accountTabAccess,
    appMode,
    accountsListUrl,
    modePrefix,
    modeApiRequest,
    navigate,
    urlAccountId,
    urlAccountType,
    selectedAccount,
    setSelectedAccount,
    fromExternalNavRef,
    searchTerm,
    setSearchTerm,
    periodFilter,
    setPeriodFilter,
    onPeriodNavigate,
    alterSelectedAccount,
    setAlterSelectedAccount,
    findQuery,
    setFindQuery,
    debouncedFindQuery,
    expandedParents,
    setExpandedParents,
    selectedVoucherIds,
    setSelectedVoucherIds,
    showBulkDeleteConfirm,
    setShowBulkDeleteConfirm,
    showDeletedVouchers,
    setShowDeletedVouchers,
    parentGroupOpen,
    setParentGroupOpen,
    showDeleteAccountConfirm,
    setShowDeleteAccountConfirm,
    editDialogOpen,
    setEditDialogOpen,
    bulkDeleteMutation,
    editForm,
    deleteLedgerMutation,
    updateLedgerMutation,
  };
}
