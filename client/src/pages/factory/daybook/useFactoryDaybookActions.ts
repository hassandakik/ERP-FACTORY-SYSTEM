// Extracted from ./useFactoryDaybookModel.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { fetchAllDaybookEntries } from "@/lib/daybookPaginationClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import type { DaybookEntry } from "./types";
import { FACTORY_DAYBOOK_STATE_KEY, saveFactoryDaybookState } from "./daybookUiState";
import { exportFactoryDaybookDetailed, exportFactoryDaybookSummary } from "./factoryDaybookExports";
import { useFactoryDaybookFiltersModel } from "./useFactoryDaybookFiltersModel";

export function useFactoryDaybookActions() {
  const fd = useFactoryDaybookFiltersModel();

  const clearFilters = () => {
    fd.setPeriodFilter(getDefaultPeriodValue("today"));
    fd.setTxTypeFilter("ALL");
    fd.setCurrencyFilter("ALL");
    fd.setStatusFilter("all");
    fd.setSearchQuery("");
    fd.setMinAmount("");
    fd.setMaxAmount("");
    fd.columnHeaders.clear();
  };

  // ── Session persistence: restore scroll position on mount ─────────────────
  // Filter/period state is now restored directly in the useState initializers
  // above (see initialDaybookStateRef) so the query doesn't fire twice on
  // mount — once for the "today" default, then again for the restored range.
  const { initialDaybookStateRef } = fd;
  useEffect(() => {
    const scrollY = initialDaybookStateRef.current?.scrollY || 0;
    if (!scrollY) return;
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollY, behavior: "instant" as ScrollBehavior });
    });
  }, [initialDaybookStateRef]);

  // ── Session persistence: save on every state change ───────────────────────
  const {
    periodFilter,
    txTypeFilter,
    currencyFilter,
    statusFilter,
    searchQuery,
    minAmount,
    maxAmount,
    sortOrder,
    scrollYRef,
  } = fd;
  useEffect(() => {
    saveFactoryDaybookState({
      periodFilter: periodFilter,
      txTypeFilter: txTypeFilter,
      currencyFilter: currencyFilter,
      statusFilter: statusFilter,
      searchQuery: searchQuery,
      minAmount: minAmount,
      maxAmount: maxAmount,
      sortOrder: sortOrder,
      scrollY: scrollYRef.current,
    });
  }, [
    periodFilter,
    txTypeFilter,
    currencyFilter,
    statusFilter,
    searchQuery,
    minAmount,
    maxAmount,
    sortOrder,
    scrollYRef,
  ]);

  // ── Session persistence: track scroll ────────────────────────────────────
  useEffect(() => {
    const handleScroll = () => {
      scrollYRef.current = window.scrollY;
      try {
        const raw = sessionStorage.getItem(FACTORY_DAYBOOK_STATE_KEY);
        if (raw) {
          const state = JSON.parse(raw);
          state.scrollY = window.scrollY;
          sessionStorage.setItem(FACTORY_DAYBOOK_STATE_KEY, JSON.stringify(state));
        }
      } catch {
        // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [scrollYRef]);

  // ── Session persistence: clear on unmount if leaving daybook flow ─────────
  useEffect(() => {
    return () => {
      const path = window.location.pathname;
      const isDaybookFlow =
        path.includes("/factory/daybook") ||
        path.includes("/factory/vouchers") ||
        path.includes("/properties/daybook") ||
        path.includes("/properties/vouchers");
      if (!isDaybookFlow) sessionStorage.removeItem(FACTORY_DAYBOOK_STATE_KEY);
    };
  }, []);

  const warnNothingToExport = () => {
    fd.toast({
      title: "No data to export",
      description: "No entries found for the current filters.",
      variant: "destructive",
    });
  };

  // ── Excel export: summary ─────────────────────────────────────────────────
  const handleExportToExcel = async () => {
    let exportEntries: DaybookEntry[];
    try {
      exportEntries = (await fetchAllDaybookEntries(new URLSearchParams(fd.queryParams))).filter(
        (entry) => entry.txType !== "WORKER_EDITED"
      ) as DaybookEntry[];
    } catch (error) {
      fd.toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "The complete filtered daybook could not be loaded.",
        variant: "destructive",
      });
      return;
    }
    if (exportEntries.length === 0) {
      warnNothingToExport();
      return;
    }
    const { fileName, rowCount } = await exportFactoryDaybookSummary(exportEntries, fd.formatDisplayDate);
    fd.toast({
      title: "Export successful",
      description: `Downloaded ${fileName} with ${rowCount} entries.`,
    });
  };

  // ── Excel export: detailed (with voucher debit/credit entries) ────────────
  const handleExportDetailedToExcel = async () => {
    fd.setIsExportingDetailed(true);
    try {
      const exportEntries = (await fetchAllDaybookEntries(new URLSearchParams(fd.queryParams))).filter(
        (entry) => entry.txType !== "WORKER_EDITED"
      ) as DaybookEntry[];
      if (exportEntries.length === 0) {
        warnNothingToExport();
        return;
      }
      const { fileName, rowCount } = await exportFactoryDaybookDetailed(exportEntries, fd.formatDisplayDate);
      fd.toast({ title: "Export successful", description: `Downloaded ${fileName} with ${rowCount} entries.` });
    } catch {
      fd.toast({ title: "Export failed", description: "An error occurred while exporting.", variant: "destructive" });
    } finally {
      fd.setIsExportingDetailed(false);
    }
  };

  // ── Mutations ─────────────────────────────────────────────────────────────
  const editMutation = useMutation({
    mutationFn: async ({ entryId, data }: { entryId: number; data: unknown }) => {
      const res = await factoryApiRequest("PUT", `/api/factory/daybook/${entryId}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/factory/daybook"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts/all"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/vouchers"] });
      fd.setEditEntry(null);
      fd.setEditReason("");
      fd.toast({ title: "Entry updated", description: "Description synced to source record." });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      fd.toast({ title: "Update failed", description: e.message, variant: "destructive" });
    },
  });

  const voidMutation = useMutation({
    mutationFn: async (entryId: number) => {
      const res = await factoryApiRequest("DELETE", `/api/factory/daybook/entry/${entryId}/void`);
      return res.json();
    },
    onSuccess: (result: { fxPaymentCancelled?: boolean }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/factory/daybook"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts/all"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/workers"] });
      if (result.fxPaymentCancelled) {
        queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-agent-wallets"] });
        queryClient.invalidateQueries({ queryKey: ["fx-agent-eur-statement"] });
        queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
        queryClient.invalidateQueries({ queryKey: ["/api/ledger-accounts"] });
        queryClient.invalidateQueries({ queryKey: ["/api/accounts/voucher-sidebar"] });
      }
      fd.setVoidEntry(null);
      fd.toast(
        result.fxPaymentCancelled
          ? { title: "FX payment deleted", description: "EUR restored; USD posting and FX gain/loss reversed." }
          : { title: "Voucher voided", description: "All accounting entries have been reversed." }
      );
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      fd.toast({ title: "Void failed", description: e.message, variant: "destructive" });
    },
  });
  return { fd, clearFilters, handleExportToExcel, handleExportDetailedToExcel, editMutation, voidMutation };
}
