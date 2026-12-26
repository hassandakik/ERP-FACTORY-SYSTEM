// Extracted from ./LedgerVouchers.tsx
import { useState, useEffect } from "react";
import { useLocation, useRoute } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { PeriodFilterValue } from "@/components/ui/period-filter";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot, companyReadAbortError } from "@/lib/companyCacheScope";
import type { AuthMe } from "@shared/apiTypes";
import { readLedgerVoucherPeriod } from "./ledgerVoucherHeaders";
import { getInitialPeriodValue, type LedgerVouchersData } from "./LedgerVouchersHelpers";
import { API } from "@/lib/api/endpoints";
import { voucherListsText } from "@/i18n/catalog/voucher-lists";

export function useLedgerVouchersState() {
  const [, navigate] = useLocation();
  const [, erpParams] = useRoute("/ledger-vouchers/:accountId/:year/:month");
  const [, propertiesParams] = useRoute("/properties/ledger-vouchers/:accountId/:year/:month");
  const params = propertiesParams ?? erpParams;
  const routePrefix = propertiesParams ? "/properties" : "";
  const { formatAmount } = useCurrencyContext();
  const { formatShortDate } = useDateFormat();

  const { selectedCompany } = useCompany();
  const identity = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const actor = identity.data;
  const companyId = selectedCompany?.id;
  const readScope = JSON.stringify([actor?.id, actor?.role, actor?.currentRole, companyId]);
  const accountId = params?.accountId ? parseInt(params.accountId) : null;
  const year = params?.year ? parseInt(params.year) : null;
  const month = params?.month ? parseInt(params.month) : null;

  useEscapeToParent();

  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(() => getInitialPeriodValue(year, month));

  useEffect(() => {
    if (year && month) {
      const monthDate = new Date(year, month - 1, 1);
      setPeriodFilter({
        fromDate: format(startOfMonth(monthDate), "yyyy-MM-dd"),
        toDate: format(endOfMonth(monthDate), "yyyy-MM-dd"),
        preset: "custom",
      });
    }
  }, [year, month]);

  const { data, isLoading, isError, refetch } = useQuery<LedgerVouchersData>({
    queryKey: [
      "/api/reports/ledger-vouchers",
      accountId,
      year,
      month,
      periodFilter.fromDate,
      periodFilter.toDate,
      readScope,
      routePrefix,
    ],
    queryFn: async ({ signal }) => loadLedgerVouchers({ companyId, accountId, year, month, periodFilter, signal }),
    enabled: !!actor && !!companyId && !!accountId && !!year && !!month,
  });

  const handleVoucherClick = (voucherId: number) => {
    window.open(`${routePrefix}/voucher-detail/${voucherId}`, "_blank");
  };
  return {
    navigate,
    readScope,
    routePrefix,
    formatAmount,
    formatShortDate,
    accountId,
    year,
    month,
    periodFilter,
    setPeriodFilter,
    data,
    isLoading: identity.isLoading || isLoading,
    isError: identity.isError || isError,
    refetch: () => (identity.isError ? identity.refetch() : refetch()),
    handleVoucherClick,
  };
}

async function loadLedgerVouchers({
  companyId,
  accountId,
  year,
  month,
  periodFilter,
  signal,
}: {
  companyId: number | undefined;
  accountId: number | null;
  year: number | null;
  month: number | null;
  periodFilter: PeriodFilterValue;
  signal: AbortSignal;
}) {
  if (!companyId || !accountId || !year || !month)
    throw new Error(voucherListsText("voucher-lists.invalidLedgerMonthScope"));
  const snapshot = captureCompanyReadSnapshot();
  if (snapshot.companyId !== companyId) throw companyReadAbortError();
  assertCompanyReadSnapshot(snapshot);
  const searchParams = new URLSearchParams({
    startDate: periodFilter.fromDate,
    endDate: periodFilter.toDate,
  });
  const response = await fetch(`/api/reports/ledger-vouchers/${accountId}/${year}/${month}?${searchParams}`, {
    credentials: "include",
    signal,
  });
  if (!response.ok) throw new Error(voucherListsText("voucher-lists.failedToFetchLedger"));
  const body: unknown = await response.json();
  assertCompanyReadSnapshot(snapshot);
  return readLedgerVoucherPeriod(body, {
    companyId,
    accountId,
    year,
    month,
    startDate: periodFilter.fromDate,
    endDate: periodFilter.toDate,
  });
}
