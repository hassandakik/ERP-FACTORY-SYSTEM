import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import type { ClientErrorLike } from "@/lib/clientError";
/**
 * Controller hook for the Factory Daybook page.
 *
 * Holds every piece of state, query, mutation and handler the page had inline.
 * The page shell and its child views are pure presentation over this model, so
 * filtering, permissions, session persistence, exports and the voucher/cost
 * mutations all keep their original semantics in one place.
 */
import { type MouseEvent as ReactMouseEvent } from "react";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { DaybookEntry } from "./types";
import { VOUCHER_TX_TYPES } from "./daybookUtils";
import { useFactoryDaybookActions } from "./useFactoryDaybookActions";
import { API } from "@/lib/api/endpoints";

export interface CondensedRow {
  date: string;
  txType: string;
  currencyCode: string;
  count: number;
  totalAmountCurrency: number;
  fxRateToUsd: string | null;
  totalAmountUsd: number;
  key: string;
  entries: DaybookEntry[];
}

const CONTAINER_COST_TX_TYPES = new Set(["OFFLOAD_RAW_STOCK", "FREIGHT", "COMMISSION", "DUTY", "OTHER_CHARGE"]);

export function useFactoryDaybookModel(transactionsActive: boolean) {
  const factoryDaybookActions = useFactoryDaybookActions(transactionsActive);
  const { fd, clearFilters, handleExportToExcel, handleExportDetailedToExcel, editMutation, voidMutation } =
    factoryDaybookActions;

  const deleteMutation = useFactoryDaybookDelete(fd);

  const isCostEditable = (entry: DaybookEntry) => canEditCost(entry, fd.isAdminOrOwner);
  const costEditMutation = useRecordChangeMutation({
    mutationFn: async ({ entryId, newAmount, reason }: { entryId: number; newAmount: string; reason: string }) => {
      const res = await factoryApiRequest("PATCH", `/api/factory/daybook/${entryId}/cost-edit`, { newAmount, reason });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to update cost");
      }
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      fd.setCostEditEntry(null);
      fd.setCostEditAmount("");
      fd.setCostEditReason("");
      fd.toast({ title: "Cost updated", description: data.message || "Container costs recalculated and cascaded." });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      fd.toast({ title: "Cost edit failed", description: e.message, variant: "destructive" });
    },
  });

  const openEditDialog = (entry: DaybookEntry) => {
    fd.setEditEntry(entry);
    fd.setEditDescription(entry.description);
    fd.setEditAmountCurrency(entry.amountCurrency);
    fd.setEditAmountUsd(entry.amountUsd);
    fd.setEditTxDate(entry.txDate);
    fd.setEditReason("");
  };

  const handleEntryClick = (entry: DaybookEntry, e: ReactMouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (entry.txType === "BALE_TRANSFER") fd.navigate(`${fd.routePrefix}/bale-transfers`);
  };

  const editSourceRecord = (entry: DaybookEntry) => {
    if (entry.txType === "BALE_STOCK_ENTRY") return;
    if (entry.txType === "INVOICE" && entry.referenceId) {
      fd.navigate(`${fd.routePrefix}/sales/invoices/${entry.referenceId}`);
      return;
    }
    if (entry.txType === "BALE_SALE" && entry.referenceId) {
      fd.navigate(`${fd.routePrefix}/pos?edit=${entry.referenceId}`);
      return;
    }
    const tab = VOUCHER_TX_TYPES[entry.txType];
    if (tab && entry.referenceId) fd.navigate(`${fd.routePrefix}/vouchers?edit=${entry.referenceId}&tab=${tab}`);
  };

  const handleEditSubmit = () => {
    if (!fd.editEntry || !fd.editReason.trim()) return;
    const isVoucherBacked = fd.editEntry.referenceTable === "vouchers" || fd.editEntry.id < 0;
    editMutation.mutate({
      entryId: fd.editEntry.id,
      data: {
        description: fd.editDescription,
        ...(!isVoucherBacked && { amountCurrency: fd.editAmountCurrency, amountUsd: fd.editAmountUsd }),
        ...(fd.editTxDate !== fd.editEntry.txDate && { txDate: fd.editTxDate }),
        reason: fd.editReason.trim(),
      },
    });
  };

  const periodControls = {
    periodFilter: fd.periodFilter,
    setPeriodFilter: fd.setPeriodFilter,
    stepPeriod: fd.stepPeriod,
  };
  return {
    // identity / permissions
    wrapAdminAction: fd.wrapAdminAction,
    AdminDialog: fd.AdminDialog,
    isAdminOrOwner: fd.isAdminOrOwner,
    showAmounts: fd.showAmounts,
    exportProjection: fd.exportProjection,
    navigate: fd.navigate,
    formatDisplayDate: fd.formatDisplayDate,
    formatDisplayTime: fd.formatDisplayTime,
    // filters
    ...periodControls,
    txTypeFilter: fd.txTypeFilter,
    setTxTypeFilter: fd.setTxTypeFilter,
    availableTxTypes: fd.availableTxTypes,
    setTypeMenuOpen: fd.setTypeMenuOpen,
    statusFilter: fd.statusFilter,
    setStatusFilter: fd.setStatusFilter,
    searchQuery: fd.searchQuery,
    setSearchQuery: fd.setSearchQuery,
    hasActiveFilters: fd.hasActiveFilters,
    clearFilters,
    columnHeaders: fd.columnHeaders,
    // data
    isLoading: fd.isLoading,
    isError: fd.isError,
    error: fd.error,
    refetch: fd.refetch,
    filteredEntries: fd.filteredEntries,
    condensedRows: fd.condensedRows,
    expandedRowKey: fd.expandedRowKey,
    setExpandedRowKey: fd.setExpandedRowKey,
    // exports
    isExportingDetailed: fd.isExportingDetailed,
    handleExportToExcel,
    handleExportDetailedToExcel,
    // dialogs
    editEntry: fd.editEntry,
    setEditEntry: fd.setEditEntry,
    editDescription: fd.editDescription,
    setEditDescription: fd.setEditDescription,
    editAmountCurrency: fd.editAmountCurrency,
    setEditAmountCurrency: fd.setEditAmountCurrency,
    editAmountUsd: fd.editAmountUsd,
    setEditAmountUsd: fd.setEditAmountUsd,
    editTxDate: fd.editTxDate,
    setEditTxDate: fd.setEditTxDate,
    editReason: fd.editReason,
    setEditReason: fd.setEditReason,
    handleEditSubmit,
    openEditDialog,
    viewEntry: fd.viewEntry,
    setViewEntry: fd.setViewEntry,
    voidEntry: fd.voidEntry,
    setVoidEntry: fd.setVoidEntry,
    deleteEntry: fd.deleteEntry,
    setDeleteEntry: fd.setDeleteEntry,
    costEditEntry: fd.costEditEntry,
    setCostEditEntry: fd.setCostEditEntry,
    costEditAmount: fd.costEditAmount,
    setCostEditAmount: fd.setCostEditAmount,
    costEditReason: fd.costEditReason,
    setCostEditReason: fd.setCostEditReason,
    isCostEditable,
    // mutations
    editMutation,
    voidMutation,
    deleteMutation,
    costEditMutation,
    // row behaviour
    handleEntryClick,
    editSourceRecord,
  };
}

export type FactoryDaybookModel = ReturnType<typeof useFactoryDaybookModel>;

function useFactoryDaybookDelete(fd: ReturnType<typeof useFactoryDaybookActions>["fd"]) {
  const deleteMutation = useRecordChangeMutation({
    mutationFn: async (entryId: number) => {
      const res = await factoryApiRequest("DELETE", `/api/factory/daybook/entry/${entryId}`);
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || "Daybook deletion / reversal failed");
      return result;
    },
    onSuccess: (result: { reversed?: boolean; replayed?: boolean }) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      if (result.reversed) {
        void queryClient.invalidateQueries({ queryKey: ["/api/factory/staff-tracking/production-bonuses/payments"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/weekly-payments"] });
        void queryClient.invalidateQueries({
          queryKey: ["/api/factory/production-target-bonuses/weekly-reconciliation"],
        });
        void queryClient.invalidateQueries({ queryKey: ["/api/factory/vouchers"] });
        void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
        fd.toast({
          title: result.replayed ? "Bonus already reversed" : "Bonus payment removed and reversed",
          description:
            "Cash / Bank and Deposit Expense were offset. Original and reversal vouchers remain in audit history; this bonus cannot be paid again.",
        });
      } else {
        fd.toast({ title: "Entry deleted", description: "The daybook entry has been permanently removed." });
      }
      fd.setDeleteEntry(null);
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      fd.toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    },
  });
  return deleteMutation;
}
function canEditCost(entry: DaybookEntry, admin: unknown) {
  if (!admin) return false;
  if (!CONTAINER_COST_TX_TYPES.has(entry.txType)) return false;
  if (entry.id < 0) return false; // synthetic/voucher rows
  if (entry.referenceTable === "vouchers") return false;
  return true;
}
