// Extracted from ./DaybookModel.ts
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { canonicalApiUrl, companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { isBlockingQueryError } from "@/lib/abortError";
import type { OffloadListItem, DaybookRow, DaybookUser } from "./daybook/types";
import { usePaginatedDaybookVouchers } from "./daybook/usePaginatedDaybookVouchers";
import { compareDaybookRows, editVoucherFormValues, filterDaybookVouchers } from "./daybookRowOrdering";
import { useDaybookFiltersModel } from "./DaybookFiltersModel";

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
    setVoucherPage,
    setDaybookRowLimit,
    DAYBOOK_PAGE_SIZE,
  ]);
}

function useDaybookOffloads(f: FiltersModel) {
  const offloadsUrl = useMemo(
    () =>
      canonicalApiUrl("/api/offloads", {
        startDate: f.periodFilter.fromDate,
        endDate: f.periodFilter.toDate,
      }),
    [f.periodFilter.fromDate, f.periodFilter.toDate]
  );
  const { data: offloads = [] } = useQuery<OffloadListItem[]>({
    queryKey: companyDataKey(offloadsUrl, f.selectedCompany?.id, "daybook-offloads"),
    queryFn: async ({ signal }) => {
      const response = await fetch(offloadsUrl, { credentials: "include", signal });
      if (!response.ok) throw new Error("Failed to load offloads");
      return response.json();
    },
    enabled: !!f.selectedCompany && f.selectedCompany.companyType !== "retail",
    ...frontendQueryPolicies.operational,
  });
  return offloads;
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
  voucherPageResponse: PaginatedVouchers["response"],
  voucherSummary: PaginatedVouchers["summary"]
) {
  // Summary amounts/counts come from the same company-scoped, filtered voucher API.
  // Legacy list responses have no global summary, so their fallback is explicitly page-scoped.
  return useMemo(() => {
    const loadedValue = filteredVouchers.reduce((sum, voucher) => sum + (Number(voucher.totalAmount) || 0), 0);
    return {
      vouchers: voucherPageResponse?.total ?? filteredVouchers.length,
      value: voucherSummary?.totalAmount ?? loadedValue,
      active: voucherSummary?.active ?? filteredVouchers.filter((voucher) => !voucher.optional).length,
      optional: voucherSummary?.optional ?? filteredVouchers.filter((voucher) => voucher.optional).length,
      scope: voucherSummary ? "Selected filters" : "Loaded page",
    };
  }, [filteredVouchers, voucherPageResponse?.total, voucherSummary]);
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
  } = usePaginatedDaybookVouchers({
    companyId: f.selectedCompany?.id,
    retail: f.selectedCompany?.companyType === "retail" && user?.role !== "POS",
    fromDate: f.periodFilter.fromDate,
    toDate: f.periodFilter.toDate,
    filters: f.filters,
    page: f.voucherPage,
    pageSize: f.VOUCHER_PAGE_SIZE,
  });

  // A cancelled request is not a failure, and a failed refetch that left the
  // previous page on screen is not worth a full-table error either.
  const daybookErrorMessage = isBlockingQueryError(isError ? error : null, vouchers.length > 0)
    ? error instanceof Error
      ? error.message
      : "Failed to load transactions"
    : null;

  useDaybookPageReset(f);

  const offloads = useDaybookOffloads(f);

  const filteredVouchers = useMemo(() => {
    return filterDaybookVouchers(vouchers, f.filters);
  }, [vouchers, f.filters]);

  const allRows: DaybookRow[] = useMemo(() => {
    // Offloads are shown when: (a) no type filter ("all"), or (b) "Offload" is
    // explicitly selected. Filtering by any other voucher type hides offloads so
    // they don't bleed through and confuse a filtered view.
    const includeOffloads = f.selectedCompany?.companyType !== "retail" && (f.filters.voucherType === "all" || f.filters.voucherType === "Offload");
    const rows: DaybookRow[] = [
      ...filteredVouchers.map((v) => ({ _type: "voucher" as const, data: v })),
      ...(f.voucherPage === 1 && includeOffloads ? offloads.map((o) => ({ _type: "offload" as const, data: o })) : []),
    ];
    return rows.sort((a, b) => compareDaybookRows(a, b, f.filters.voucherType, f.filters.sortOrder));
  }, [f.filters.voucherType, f.filters.sortOrder, filteredVouchers, f.voucherPage, offloads, f.selectedCompany?.companyType]);

  const overviewStats = useDaybookOverviewStats(filteredVouchers, voucherPageResponse, voucherSummary);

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
    isLoading,
    refetchVouchers,
    loadAllVouchers,
    daybookErrorMessage,
    overviewStats,
    visibleRows,
  };
}
