// Extracted from ./useAccountsLegacyModel.ts: account, bank and WhatsApp-rule dialog state and mutations.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { insertBankAccountSchema, updateLedgerAccountSchema } from "@shared/schema";
import type { InsertBankAccount, UpdateLedgerAccount } from "@shared/schema";
import { useAccountsLegacyDialogsState } from "./useAccountsLegacyDialogsState";
import { API } from "@/lib/api/endpoints";

export function useAccountsLegacyDialogsModel() {
  const dialogsState = useAccountsLegacyDialogsState();
  const {
    selectedCompany,
    toast,
    recordChanges,
    canCreateBankAccount,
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
    accountToEdit,
    setAccountToEdit,
    supplierToEdit,
    setSupplierToEdit,
    customerToEdit,
    setCustomerToEdit,
    employeeToEdit,
    setEmployeeToEdit,
    bankToEdit,
    setBankToEdit,
    pendingDelete,
    setPendingDelete,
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
  const bankForm = useForm<Omit<InsertBankAccount, "companyId">>({
    resolver: zodResolver(insertBankAccountSchema.omit({ companyId: true })),
  });
  const editForm = useForm<Omit<UpdateLedgerAccount, "id" | "companyId">>({
    resolver: zodResolver(updateLedgerAccountSchema.omit({ id: true, companyId: true })),
  });

  const deleteLedgerMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/ledger-accounts/${id}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? "Delete failed");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Account deleted" });
      setAlterSelectedAccount(null);
      editForm.reset();
      void queryClient.invalidateQueries({ queryKey: [accountsListUrl] });
      void queryClient.invalidateQueries({ queryKey: ["/api/ledger-accounts/parent-groups", selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Cannot delete", description: err?.message ?? "Unknown error", variant: "destructive" });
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
      toast({ title: "Account updated successfully" });
      void queryClient.invalidateQueries({ queryKey: [accountsListUrl] });
      void queryClient.invalidateQueries({ queryKey: ["/api/ledger-accounts/parent-groups", selectedCompany?.id] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  const updateBankMutation = useMutation({
    mutationFn: async (data: { id: number } & Record<string, unknown>) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const { id, ...rest } = data;
      const res = await apiRequest("PUT", `/api/bank-accounts/${id}`, rest);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? "Update failed");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Bank account updated" });
      setBankToEdit(null);
      bankForm.reset();
      void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [accountsListUrl] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  const deleteBankMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/bank-accounts/${id}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? "Delete failed");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Bank account deleted" });
      setBankToEdit(null);
      bankForm.reset();
      void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [accountsListUrl] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  const createBankMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", API.bankAccounts.list.path, {
        ...data,
        companyId: selectedCompany?.id,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? "Create failed");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Bank account created" });
      setBankToEdit(null);
      bankForm.reset();
      void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [accountsListUrl] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Create failed", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  return {
    selectedCompany,
    toast,
    recordChanges,
    canCreateBankAccount,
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
    accountToEdit,
    setAccountToEdit,
    supplierToEdit,
    setSupplierToEdit,
    customerToEdit,
    setCustomerToEdit,
    employeeToEdit,
    setEmployeeToEdit,
    bankToEdit,
    setBankToEdit,
    pendingDelete,
    setPendingDelete,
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
    bankForm,
    editForm,
    deleteLedgerMutation,
    updateLedgerMutation,
    updateBankMutation,
    deleteBankMutation,
    createBankMutation,
  };
}
