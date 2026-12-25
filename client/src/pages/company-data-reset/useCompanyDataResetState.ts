// Extracted from ./CompanyDataReset.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import type { Company, LedgerAccount } from "@shared/schema";
import { API } from "@/lib/api/endpoints";
import { companyDataResetText as t } from "@/i18n/catalog/company-data-reset";

export function useCompanyDataResetState() {
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
  const [selectedAccountIds, setSelectedAccountIds] = useState<number[]>([]);
  const [clearStockOpeningBalances, setClearStockOpeningBalances] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [undoDialogOpen, setUndoDialogOpen] = useState(false);

  const { data: companies = [], isLoading: loadingCompanies } = useQuery<Company[]>({
    queryKey: [API.companies.list.path],
  });

  const { data: accounts = [], isLoading: loadingAccounts } = useQuery<LedgerAccount[]>({
    queryKey: [API.ledgerAccounts.list.path, selectedCompanyId],
    enabled: !!selectedCompanyId,
  });

  // All ledger accounts - suppliers are stored separately in the suppliers table
  const allLedgerAccounts = accounts;

  const resetMutation = useMutation({
    mutationFn: async () => {
      return modeApiRequest("POST", "/api/admin/company-data-reset", {
        companyId: parseInt(selectedCompanyId),
        accountIds: selectedAccountIds,
        clearStockOpeningBalances,
      });
    },
    onSuccess: () => {
      toast({ title: t("company-data-reset.resetComplete"), description: t("company-data-reset.selectedDataCleared") });
      setSelectedAccountIds([]);
      setClearStockOpeningBalances(false);
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("company-data-reset.resetFailed"), description: error.message, variant: "destructive" });
    },
  });

  const undoMutation = useMutation({
    mutationFn: async () => {
      return modeApiRequest("POST", "/api/admin/undo-company-reset", {
        companyId: parseInt(selectedCompanyId),
      });
    },
    onSuccess: async (res) => {
      const data = (await res.json()) as { vouchersRestored?: number };
      toast({
        title: t("company-data-reset.undoComplete"),
        description: t("company-data-reset.restoredVouchers", { vouchersRestored: String(data.vouchersRestored || 0) }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("company-data-reset.undoFailed"), description: error.message, variant: "destructive" });
    },
  });

  const handleUndo = () => {
    setUndoDialogOpen(true);
  };

  const confirmUndo = () => {
    setUndoDialogOpen(false);
    undoMutation.mutate();
  };

  const toggleAccount = (accountId: number) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId) ? prev.filter((id) => id !== accountId) : [...prev, accountId]
    );
  };

  const selectAll = () => {
    setSelectedAccountIds(allLedgerAccounts.map((a) => a.id));
  };

  const clearSelection = () => {
    setSelectedAccountIds([]);
  };

  const handleReset = () => {
    setConfirmDialogOpen(true);
  };

  const confirmReset = () => {
    setConfirmDialogOpen(false);
    resetMutation.mutate();
  };
  return {
    selectedCompanyId,
    setSelectedCompanyId,
    selectedAccountIds,
    clearStockOpeningBalances,
    setClearStockOpeningBalances,
    confirmDialogOpen,
    setConfirmDialogOpen,
    undoDialogOpen,
    setUndoDialogOpen,
    loadingCompanies,
    companies,
    loadingAccounts,
    allLedgerAccounts,
    resetMutation,
    undoMutation,
    handleUndo,
    confirmUndo,
    toggleAccount,
    selectAll,
    clearSelection,
    handleReset,
    confirmReset,
  };
}
