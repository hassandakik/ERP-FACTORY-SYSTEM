// Extracted from ./DaybookModel.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { isBlockingQueryError } from "@/lib/abortError";
import type { DaybookRow, DaybookUser } from "./daybook/types";
import { usePaginatedDaybookVouchers } from "./daybook/usePaginatedDaybookVouchers";
import { editVoucherFormValues, filterDaybookVouchers } from "./daybookRowOrdering";
import { useDaybookFiltersModel } from "./DaybookFiltersModel";
import { API } from "@/lib/api/endpoints";

type FiltersModel = ReturnType<typeof useDaybookFiltersModel>;

/** Back to page 1 and the first row window whenever the company, period or filters change. */
function useDaybookPageReset(f: FiltersModel) {
  const { setVoucherPage, setDaybookRowLimit, DAYBOOK_PAGE_SIZE, selectedCompany, periodFilter, filters } = f;
  useEffect(() => {
    setVoucherPage(1);
    setDaybookRowLimit(DAYBOOK_PAGE_SIZE);
  }, [
    selectedCompany?.id,
    periodFilter.fromDate,
    periodFilter.toDate,
    filters.voucherType,
    filters.searchQuery,
    filters.sortOrder,
    filters.minAmount,
    filters.maxAmount,
    filters.statusFilter,
    filters.costCenterId,
    filters.showHistoricalOtw,
    f.headerFilterQuery,
    setVoucherPage,
    setDaybookRowLimit,
    DAYBOOK_PAGE_SIZE,
  ]);
}

/** Loads the voucher being edited into the edit form once its entries arrive. */
function useEditFormInitialisation(f: FiltersModel) {
  const { voucherToEdit, voucherEntries, entriesLoading, editFormInitialized, editForm, setEditFormInitialized } = f;
  useEffect(() => {
    if (voucherToEdit && voucherEntries.length > 0 && !entriesLoading && !editFormInitialized) {
      editForm.reset(editVoucherFormValues(voucherToEdit, voucherEntries));
      setEditFormInitialized(true);
    }
  }, [voucherToEdit, voucherEntries, entriesLoading, editFormInitialized, editForm, setEditFormInitialized]);
}

type PaginatedVouchers = ReturnType<typeof usePaginatedDaybookVouchers>;

function useDaybookOverviewStats(
  filteredVouchers: PaginatedVouchers["vouchers"],
  voucherSummary: PaginatedVouchers["summary"]
) {
  // Summary amounts/counts come from the same company-scoped, filtered voucher API.
  // Legacy list responses have no global summary, so their fallback is explicitly page-scoped.
  return useMemo(() => {
    const loadedValue = filteredVouchers.reduce((sum, voucher) => sum + (Number(voucher.totalAmount) || 0), 0);
    return {
      vouchers: voucherSummary?.total ?? filteredVouchers.length,
      value: voucherSummary?.totalAmount ?? loadedValue,
      active: voucherSummary?.active ?? filteredVouchers.filter((voucher) => !voucher.optional).length,
      optional: voucherSummary?.optional ?? filteredVouchers.filter((voucher) => voucher.optional).length,
      scope: voucherSummary ? "Selected filters" : "Loaded page",
    };
  }, [filteredVouchers, voucherSummary]);
}

export function useDaybookRows(user: { user: { user?: DaybookUser | null }["user"] }["user"]) {
  const f = useDaybookFiltersModel({ user });

  useEditFormInitialisation(f);

  const [accountNameCache] = useState<Record<number, string>>({});
  const {
    response: voucherPageResponse,
    summary: voucherSummary,
    vouchers,
    isLoading,
    isError,
    error,
    refetch: refetchVouchers,
    loadAllVouchers,
    rows: loadedPageRows,
    queryUrl,
    loadAllRows,
  } = usePaginatedDaybookVouchers({
    companyId: f.selectedCompany?.id,
    retail: f.selectedCompany?.companyType === "retail" && !hasRolePermission(user?.role, "pos.terminal"),
    fromDate: f.periodFilter.fromDate,
    toDate: f.periodFilter.toDate,
    filters: f.filters,
    hideHistoricalOtw:
      (f.selectedCompany?.companyType === "erp" || f.selectedCompany?.companyType === "properties") &&
      !f.filters.showHistoricalOtw,
    page: f.voucherPage,
    pageSize: f.VOUCHER_PAGE_SIZE,
    headerFilters: f.headerFilterQuery,
  });
  const pageRows = loadedPageRows ?? vouchers.map((data) => ({ _type: "voucher" as const, data }));
  const completeRowsQuery = useQuery({
    queryKey: [API.daybook.root.path, "complete-condensed", f.selectedCompany?.id, queryUrl],
    queryFn: ({ signal }) => loadAllRows(signal),
    enabled: Boolean(f.selectedCompany?.id) && f.viewMode === "condensed",
  });
  const sourceRows = useMemo(
    () => (f.viewMode === "condensed" ? (completeRowsQuery.data ?? []) : pageRows),
    [completeRowsQuery.data, f.viewMode, pageRows]
  );

  // A cancelled request is not a failure, and a failed refetch that left the
  // previous page on screen is not worth a full-table error either.
  const daybookErrorMessage = isBlockingQueryError(isError ? error : null, vouchers.length > 0)
    ? error instanceof Error
      ? error.message
      : "Failed to load transactions"
    : null;

  useDaybookPageReset(f);

  const filteredVouchers = useMemo(() => {
    return filterDaybookVouchers(vouchers, f.filters);
  }, [vouchers, f.filters]);

  const allRows: DaybookRow[] = useMemo(() => {
    const allowedVoucherIds = new Set(filteredVouchers.map((voucher) => voucher.id));
    if (f.viewMode === "condensed") return sourceRows;
    return sourceRows.filter((row) => row._type === "offload" || allowedVoucherIds.has(row.data.id));
  }, [f.viewMode, filteredVouchers, sourceRows]);

  const overviewStats = useDaybookOverviewStats(filteredVouchers, voucherSummary);

  const visibleRows = useMemo(
    () =>
      allRows.filter(
        (r) =>
          f.showHidden || !f.hiddenRowIds.has(r._type === "voucher" ? `voucher-${r.data.id}` : `offload-${r.data.id}`)
      ),
    [allRows, f.hiddenRowIds, f.showHidden]
  );
  return {
    f,
    accountNameCache,
    voucherPageResponse,
    isLoading: isLoading || (f.viewMode === "condensed" && completeRowsQuery.isLoading),
    refetchVouchers,
    loadAllVouchers,
    queryUrl,
    daybookErrorMessage:
      f.viewMode === "condensed" && completeRowsQuery.error instanceof Error
        ? completeRowsQuery.error.message
        : daybookErrorMessage,
    overviewStats,
    visibleRows,
  };
}
