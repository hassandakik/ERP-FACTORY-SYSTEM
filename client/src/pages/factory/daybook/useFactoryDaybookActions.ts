// Extracted from ./useFactoryDaybookModel.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { FACTORY_DAYBOOK_STATE_KEY, loadFactoryDaybookState, saveFactoryDaybookState } from "./daybookUiState";
import { factoryDaybookExportActions } from "./factoryDaybookExportActions";
import { useFactoryDaybookFiltersModel } from "./useFactoryDaybookFiltersModel";
import { API } from "@/lib/api/endpoints";

export function useFactoryDaybookActions(transactionsActive: boolean) {
  const fd = useFactoryDaybookFiltersModel(transactionsActive);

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
  const { savedScrollY } = fd;
  useEffect(() => {
    const scrollY = savedScrollY;
    if (!scrollY) return;
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollY, behavior: "instant" as ScrollBehavior });
    });
  }, [savedScrollY]);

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

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function persistScroll() {
      clearTimeout(timer);
      timer = undefined;
      const saved = loadFactoryDaybookState();
      if (saved) saveFactoryDaybookState({ ...saved, scrollY: scrollYRef.current });
    }
    const handleScroll = () => {
      scrollYRef.current = window.scrollY;
      if (timer === undefined) timer = setTimeout(persistScroll, 150);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("pagehide", persistScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("pagehide", persistScroll);
      if (timer !== undefined) persistScroll();
      const path = window.location.pathname;
      if (!/^\/(?:factory|properties)\/(?:daybook|vouchers)(?:\/|$)/.test(path)) {
        try {
          sessionStorage.removeItem(FACTORY_DAYBOOK_STATE_KEY);
        } catch {
          /* Storage is optional. */
        }
      }
    };
  }, [scrollYRef]);

  const { handleExportToExcel, handleExportDetailedToExcel } = factoryDaybookExportActions(fd);

  // ── Mutations ─────────────────────────────────────────────────────────────
  const editMutation = useMutation({
    mutationFn: async ({ entryId, data }: { entryId: number; data: unknown }) => {
      const res = await factoryApiRequest("PUT", `/api/factory/daybook/${entryId}`, data);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/vouchers"] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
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
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/vouchers"] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      if (result.fxPaymentCancelled) {
        void queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-agent-wallets"] });
        void queryClient.invalidateQueries({ queryKey: ["fx-agent-eur-statement"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
        void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
        void queryClient.invalidateQueries({ queryKey: ["/api/accounts/voucher-sidebar"] });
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
