/**
 * Controller hook for the All Daybook (TransactionJournal) page.
 *
 * Owns the filter state, the cross-company transactions query and its
 * pagination, the per-row hide toggles, the hide-amounts preference, the
 * voucher detail queries, the per-entry balance fetch and the company switch
 * used by "open in Daybook". Views read this model and render only.
 */
import { useEffect, useCallback, useState } from "react";
import { format, addDays } from "date-fns";
import { hasAnyOpenDialog } from "@/hooks/use-escape-back";
import { ensureCompanyForNavigation } from "@/lib/ensureCompanyForNavigation";
import { PeriodFilterValue } from "@/components/ui/period-filter";
import type { CompanyOption, JournalVoucher } from "./types";
import { daybookVoucherPreviewPath, type DaybookVoucherTarget } from "../daybook/DaybookVoucherPreview";
import { useTransactionJournalFilterState } from "./useTransactionJournalFilterState";
import { useTransactionJournalEntries } from "./useTransactionJournalEntries";
export { JOURNAL_PAGE_LIMIT } from "./useTransactionJournalEntries";

export interface CompanySummary {
  name: string;
  count: number;
  usdDr: number;
  usdCr: number;
  cfaDr: number;
  cfaCr: number;
}

export function useTransactionJournalModel(defaultCompanyId?: number) {
  const filterState = useTransactionJournalFilterState(defaultCompanyId);
  const {
    setLocation,
    selectCompany,
    selectedCompany,
    contextCompanies,
    toast,
    formatCashAmount,
    page,
    setPage,
    resetFilters,
    hasActiveFilters,
    periodFilter,
    selectedCos,
    voucherType,
    currency,
    optionalFilter,
    includeFactory,
    searchInput,
    search,
  } = filterState;
  const journalData = useTransactionJournalEntries(filterState);
  const {
    setPeriodFilter,
    setSelectedCos,
    setVoucherType,
    setCurrency,
    setOptionalFilter,
    setIncludeFactory,
    setSearchInput,
    setSearch,
    LIMIT,
    hideAmounts,
    toggleHideAmounts,
    hiddenRowIds,
    showHidden,
    setShowHidden,
    toggleHideRow,
    clearHiddenRows,
    data,
    error,
    isLoading,
    isFetching,
    refetch,
    voucherTypes,
  } = journalData;

  const ownerCompanyType = (companyId: number) =>
    selectedCompany?.id === companyId
      ? selectedCompany.companyType
      : contextCompanies.find((company) => company.id === companyId)?.companyType;
  const [previewTarget, setPreviewTarget] = useState<DaybookVoucherTarget | null>(null);
  const closePreview = () => setPreviewTarget(null);
  const openVoucherInDaybook = (voucher: JournalVoucher) => {
    if (voucher.id <= 0 || voucher.entryType === "offload") return;
    const target = { id: voucher.id, companyId: voucher.companyId };
    void openInCompany(target.companyId, daybookVoucherPreviewPath(target, ownerCompanyType(target.companyId)));
  };
  const openDetail = (voucher: JournalVoucher) => {
    if (voucher.id <= 0 || voucher.entryType === "offload") return;
    setPreviewTarget({ id: voucher.id, companyId: voucher.companyId });
  };
  const openPreviewOwnerDaybook = () => {
    if (!previewTarget) return;
    void openInCompany(
      previewTarget.companyId,
      daybookVoucherPreviewPath(previewTarget, ownerCompanyType(previewTarget.companyId))
    );
  };

  const handleSearch = useCallback(() => {
    setSearch(searchInput);
  }, [searchInput, setSearch]);

  const clearSearch = () => {
    setSearchInput("");
    setSearch("");
  };

  // ── Switch company and navigate ──
  // Await the shared CompanyProvider queue. Neither a delay nor a direct POST
  // can prove the selected company now matches the destination record.
  const openInCompany = async (companyId: number, path: string) => {
    const ready = await ensureCompanyForNavigation(companyId, selectedCompany, contextCompanies, selectCompany);
    if (!ready) {
      toast({ title: "Could not switch company", variant: "destructive" });
      return;
    }
    closePreview();
    const propertiesLogistics = ownerCompanyType(companyId) === "properties" && /^\/(offloads|containers)\//.test(path);
    setLocation(propertiesLogistics ? `/properties${path}` : path);
  };

  // Compare opens its own tab, but only after the current session has
  // completed the authorized switch. Close the placeholder on failure.
  const openComparisonInCompany = (companyId: number, path: string) => {
    if (selectedCompany?.id === companyId) {
      window.open(path, "_blank", "noopener,noreferrer");
      return;
    }
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      toast({ title: "Allow pop-ups to open the comparison", variant: "destructive" });
      return;
    }
    tab.opener = null;
    void (async () => {
      const ready = await ensureCompanyForNavigation(companyId, selectedCompany, contextCompanies, selectCompany);
      if (!ready) throw new Error("Company switch failed");
      tab.location.replace(path);
    })().catch(() => {
      tab.close();
      toast({ title: "Could not switch to the PO company", variant: "destructive" });
    });
  };

  const availableCompanies: CompanyOption[] = data?.companies || [];

  // ── Visible vouchers (filter hidden unless showHidden) ──
  const allVouchers = data?.vouchers || [];
  const visibleVouchers = showHidden ? allVouchers : allVouchers.filter((v) => !hiddenRowIds.has(v.id));

  // ── Keyboard date navigation: "-" = back 1 day, "Shift+=" = forward 1 day ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "textarea") return;
      if (tag === "input") {
        const inputType = (target as HTMLInputElement).type || "text";
        if (["text", "number", "email", "password", "search", "tel", "url"].includes(inputType)) return;
      }
      if (tag === "select") return;

      const dateFmt = "yyyy-MM-dd";
      if (hasAnyOpenDialog()) return;

      const isBack = e.key === "-" || e.code === "Minus";
      const isForward = (e.key === "+" && e.shiftKey) || (e.code === "Equal" && e.shiftKey) || e.key === "=";

      if (isBack) {
        e.preventDefault();
        setPeriodFilter((prev) => ({
          fromDate: prev.fromDate ? format(addDays(new Date(`${prev.fromDate}T00:00:00`), -1), dateFmt) : prev.fromDate,
          toDate: prev.toDate ? format(addDays(new Date(`${prev.toDate}T00:00:00`), -1), dateFmt) : prev.toDate,
          preset: "custom",
        }));
      } else if (isForward) {
        e.preventDefault();
        setPeriodFilter((prev) => ({
          fromDate: prev.fromDate ? format(addDays(new Date(`${prev.fromDate}T00:00:00`), 1), dateFmt) : prev.fromDate,
          toDate: prev.toDate ? format(addDays(new Date(`${prev.toDate}T00:00:00`), 1), dateFmt) : prev.toDate,
          preset: "custom",
        }));
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [setPeriodFilter]);

  // ── Summary aggregation ──
  const summaryByCompany = (data?.summary || []).reduce<Record<number, CompanySummary>>((acc, row) => {
    if (!acc[row.companyId]) {
      acc[row.companyId] = { name: row.companyName, count: 0, usdDr: 0, usdCr: 0, cfaDr: 0, cfaCr: 0 };
    }
    const entry = acc[row.companyId];
    entry.count += Number(row.voucherCount);
    if (row.currency === "USD") {
      entry.usdDr += parseFloat(row.totalDebits || "0");
      entry.usdCr += parseFloat(row.totalCredits || "0");
    } else {
      entry.cfaDr += parseFloat(row.totalDebits || "0");
      entry.cfaCr += parseFloat(row.totalCredits || "0");
    }
    return acc;
  }, {});

  const totalVouchers = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 0;

  const toggleCompanySelection = (companyId: number) =>
    setSelectedCos((prev) => (prev.includes(companyId) ? prev.filter((x) => x !== companyId) : [...prev, companyId]));

  /** Filter setters kept under their original names; setFilter resets pagination. */
  const applyPeriodFilter = (value: PeriodFilterValue) => setPeriodFilter(value);
  const applyVoucherType = (value: string) => setVoucherType(value);
  const applyCurrency = (value: string) => setCurrency(value);
  const applyOptionalFilter = (value: string) => setOptionalFilter(value);
  const toggleIncludeFactory = () => setIncludeFactory((v) => !v);

  const companySelection = { selectedCos, setSelectedCos, toggleCompanySelection, availableCompanies };
  return {
    // formatting
    formatCashAmount,
    // filters
    periodFilter,
    applyPeriodFilter,
    ...companySelection,
    voucherType,
    setVoucherType,
    applyVoucherType,
    currency,
    applyCurrency,
    optionalFilter,
    applyOptionalFilter,
    includeFactory,
    toggleIncludeFactory,
    searchInput,
    setSearchInput,
    search,
    handleSearch,
    clearSearch,
    resetFilters,
    hasActiveFilters,
    voucherTypes,
    // data + paging
    isLoading,
    error,
    isFetching,
    refetch,
    allVouchers,
    visibleVouchers,
    summaryByCompany,
    totalVouchers,
    totalPages,
    page,
    setPage,
    limit: LIMIT,
    // row visibility
    hideAmounts,
    toggleHideAmounts,
    hiddenRowIds,
    toggleHideRow,
    clearHiddenRows,
    showHidden,
    setShowHidden,
    // detail dialog
    previewTarget,
    activeCompanyId: selectedCompany?.id,
    openPreviewOwnerDaybook,
    closePreview,
    openDetail,
    openVoucherInDaybook,
    openInCompany,
    openComparisonInCompany,
    columnFilters: journalData.columnFilters,
  };
}

export type TransactionJournalModel = ReturnType<typeof useTransactionJournalModel>;
