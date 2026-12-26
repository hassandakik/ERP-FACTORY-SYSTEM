/**
 * Controller hook for the All Daybook (TransactionJournal) page.
 *
 * Owns the filter state, the cross-company transactions query and its
 * pagination, the per-row hide toggles, the hide-amounts preference, the
 * voucher detail queries, the per-entry balance fetch and the company switch
 * used by "open in Daybook". Views read this model and render only.
 */
import { useCallback, useState } from "react";
import { ensureCompanyForNavigation } from "@/lib/ensureCompanyForNavigation";
import { PeriodFilterValue } from "@/components/ui/period-filter";
import type { CompanyOption, JournalVoucher, SummaryRow } from "./types";
import { daybookVoucherPreviewPath, type DaybookVoucherTarget } from "../daybook/DaybookVoucherPreview";
import { useTransactionJournalFilterState } from "./useTransactionJournalFilterState";
import { useTransactionJournalEntries } from "./useTransactionJournalEntries";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";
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
  const { t } = useModuleTranslation(transactionJournalCatalog);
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
      toast({ title: t("transaction-journal.couldNotSwitchCompany"), variant: "destructive" });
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
      toast({ title: t("transaction-journal.allowPopUpsTo"), variant: "destructive" });
      return;
    }
    tab.opener = null;
    void (async () => {
      const ready = await ensureCompanyForNavigation(companyId, selectedCompany, contextCompanies, selectCompany);
      if (!ready) throw new Error(t("transaction-journal.companySwitchFailed"));
      tab.location.replace(path);
    })().catch(() => {
      tab.close();
      toast({ title: t("transaction-journal.couldNotSwitchTo"), variant: "destructive" });
    });
  };

  const availableCompanies: CompanyOption[] = data?.companies || [];

  // ── Visible vouchers (filter hidden unless showHidden) ──
  const allVouchers = data?.vouchers || [];
  const visibleVouchers = showHidden ? allVouchers : allVouchers.filter((v) => !hiddenRowIds.has(v.id));

  // ── Summary aggregation ──
  const summaryByCompany = (data?.summary || []).reduce<Record<number, CompanySummary>>(
    (acc, row) => addToCompanySummary(acc, row),
    {}
  );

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

function addToCompanySummary(acc: Record<number, CompanySummary>, row: SummaryRow) {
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
}
