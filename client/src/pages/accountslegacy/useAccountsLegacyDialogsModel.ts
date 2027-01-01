// Extracted from ./useAccountsLegacyModel.ts: account, bank and WhatsApp-rule dialog state and mutations.
import { useSaveAction } from "@/hooks/use-save-action";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { apiRequest } from "@/lib/queryClient";
import { updateLedgerAccountSchema } from "@shared/schema";
import type { UpdateLedgerAccount } from "@shared/schema";
import { useAccountsLegacyDialogsState } from "./useAccountsLegacyDialogsState";
import { API } from "@/lib/api/endpoints";
import { accountsText as t, accountsText } from "@/i18n/catalog/accounts";

const editAccountSchema = updateLedgerAccountSchema.omit({ id: true, companyId: true });
type EditAccountValues = Omit<UpdateLedgerAccount, "id" | "companyId">;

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
  const editForm = useForm<EditAccountValues>({ resolver: zodResolver(editAccountSchema) });

  const deleteLedgerMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/ledger-accounts/${id}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? accountsText("accounts.deleteFailed"));
      }
      return res.json();
    },
    invalidate: [
      [accountsListUrl],
      ["/api/ledger-accounts/parent-groups", selectedCompany?.id],
      [API.ledgerAccounts.list.path],
    ],
    success: t("accounts.accountDeleted"),
    onSaved: () => {
      setEditDialogOpen(false);
      setAlterSelectedAccount(null);
      editForm.reset();
    },
    errorTitle: t("accounts.cannotDelete"),
    errorFallback: t("accounts.unknownError"),
  });

  const updateLedgerMutation = useSaveAction({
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
    invalidate: [[accountsListUrl], ["/api/ledger-accounts/parent-groups", selectedCompany?.id]],
    success: t("accounts.accountUpdated"),
    errorTitle: t("accounts.updateFailed"),
    errorFallback: t("accounts.unknownError"),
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
