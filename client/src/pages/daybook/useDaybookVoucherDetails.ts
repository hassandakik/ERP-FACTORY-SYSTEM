// Extracted from ./DaybookFiltersModel.ts
import { daybookEntriesUrl } from "@shared/goldenCoastDaybookIds";
import { defined } from "@shared/defined";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import type {
  LedgerAccount,
  BankAccount,
  Employee,
  DaybookViewEntriesResponse,
  ViewVoucherEntry,
  Voucher,
} from "./types";
import { entryBalanceUrl, selectBalanceDisplayEntries, selectCashAccountId } from "./voucherBalanceSelection";
import type { useDaybookFiltersState } from "./useDaybookFiltersState";
import { daybookText } from "@/i18n/catalog/daybook";

function entriesOf(raw: DaybookViewEntriesResponse | undefined): ViewVoucherEntry[] {
  if (!raw) return [];
  return Array.isArray(raw) ? raw : raw.entries || [];
}

async function fetchEntryBalances(
  displayEntries: ReturnType<typeof selectBalanceDisplayEntries>
): Promise<Record<number, string>> {
  const results: Record<number, string> = {};
  await Promise.all(
    displayEntries.map(async (entry) => {
      if (entry.bookBalance != null) {
        results[entry.id] = entry.bookBalance;
        return;
      }
      const url = entryBalanceUrl(entry);
      if (!url) return;
      try {
        const res = await fetch(url, { credentials: "include", cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          results[entry.id] = d.balance?.toString() || "0";
        }
      } catch {
        // Failure here is non-fatal and the surrounding flow continues deliberately.
      }
    })
  );
  return results;
}

export function useDaybookVoucherDetails({
  setBalanceRefreshKey,
  purchaseOrderData,
  setPoSupplierBalance,
  balanceRefreshKey,
  selectedVoucher,
  selectedCompany,
  viewDialogOpen,
  expandedVoucherId,
  setPurchaseOrderData,
  setSelectedDialogRow,
}: Pick<
  ReturnType<typeof useDaybookFiltersState>,
  | "setBalanceRefreshKey"
  | "purchaseOrderData"
  | "setPoSupplierBalance"
  | "balanceRefreshKey"
  | "selectedVoucher"
  | "selectedCompany"
  | "viewDialogOpen"
  | "expandedVoucherId"
  | "setPurchaseOrderData"
  | "setSelectedDialogRow"
>) {
  const refreshBalances = () => setBalanceRefreshKey((k) => k + 1);

  useEffect(() => {
    if (!purchaseOrderData?.supplierId) {
      setPoSupplierBalance(null);
      return;
    }
    fetch(`/api/suppliers/${purchaseOrderData.supplierId}/balance`, { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPoSupplierBalance(d?.balance?.toString() ?? null))
      .catch(() => setPoSupplierBalance(null));
  }, [purchaseOrderData?.supplierId, balanceRefreshKey, setPoSupplierBalance]);

  const { viewVoucherEntriesRaw, viewEntriesLoading, viewVoucherEntries, names } = useOpenVoucherEntries(
    selectedCompany?.id,
    selectedVoucher,
    viewDialogOpen
  );

  const expandedEntriesUrl = expandedVoucherId ? daybookEntriesUrl(expandedVoucherId) : "";
  const { data: expandedEntriesRaw, isLoading: expandedLoading } = useQuery<DaybookViewEntriesResponse>({
    queryKey: expandedVoucherId
      ? companyDataKey(expandedEntriesUrl, selectedCompany?.id, "daybook-expanded-entries")
      : [],
    enabled: !!expandedVoucherId,
    ...frontendQueryPolicies.live,
  });
  const expandedEntries: ViewVoucherEntry[] = useMemo(() => entriesOf(expandedEntriesRaw), [expandedEntriesRaw]);

  const isStockTransferVoucher = !!(
    selectedVoucher &&
    (selectedVoucher.voucherType === "Stock Transfer" ||
      selectedVoucher.voucherType === "StockTransfer" ||
      selectedVoucher.voucherType === "Transfer")
  );
  const {
    data: voucherRevisions = [],
    isLoading: revisionsLoading,
    isError: revisionsError,
    error: revisionsErrorDetail,
    refetch: retryVoucherRevisions,
  } = useQuery({
    queryKey:
      selectedVoucher && isStockTransferVoucher && viewDialogOpen
        ? companyDataKey(
            `/api/stock-transfers/by-voucher/${selectedVoucher.id}/revisions`,
            selectedCompany?.id,
            "daybook-transfer-revisions"
          )
        : [],
    queryFn: async () => loadVoucherRevisions(selectedVoucher),
    enabled: !!selectedVoucher && isStockTransferVoucher && viewDialogOpen,
    retry: 1,
  });

  useEffect(() => {
    setPurchaseOrderData(
      !viewVoucherEntriesRaw || Array.isArray(viewVoucherEntriesRaw) ? null : viewVoucherEntriesRaw.purchaseOrder
    );
  }, [viewVoucherEntriesRaw, setPurchaseOrderData]);

  const cashAccountId = useMemo(
    () => selectCashAccountId(selectedVoucher, viewVoucherEntries),
    [selectedVoucher, viewVoucherEntries]
  );

  const [cashAccountBalance, setCashAccountBalance] = useState("0");
  const [entryBalances, setEntryBalances] = useState<Record<number, string>>({});
  // Incremented after any mutation that changes account balances, forcing a re-fetch.
  // Reset balance state immediately when the viewed voucher changes so stale
  // values from the previous voucher don't flash while the new fetch is in flight.
  useEffect(() => {
    setCashAccountBalance("0");
    setEntryBalances({});
  }, [selectedVoucher?.id]);

  useEffect(() => {
    if (!cashAccountId || !viewDialogOpen) return;
    const sourceBalance =
      selectedVoucher?.sourceModule === "GC_OFFLOAD_CHARGE_VIEW"
        ? viewVoucherEntries.find((entry) => Number(entry.creditAmount) > 0)?.bookBalance
        : undefined;
    if (sourceBalance != null) {
      setCashAccountBalance(sourceBalance);
      return;
    }
    fetch(`/api/accounts/ledger/${cashAccountId}/balance?balanceBasis=book`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setCashAccountBalance(data?.balance?.toString() || "0"))
      .catch(() => {
        // The cash balance is informational; the dialog keeps its previous value on failure.
      });
  }, [cashAccountId, viewDialogOpen, balanceRefreshKey, selectedVoucher?.sourceModule, viewVoucherEntries]);

  useEffect(() => {
    if (!viewDialogOpen || !selectedVoucher) {
      setEntryBalances({});
      return;
    }
    const vt = selectedVoucher.voucherType;

    const displayEntries = selectBalanceDisplayEntries(vt, viewVoucherEntries);

    void fetchEntryBalances(displayEntries).then(setEntryBalances);
  }, [viewDialogOpen, selectedVoucher, viewVoucherEntries, balanceRefreshKey]);

  useEffect(() => {
    setSelectedDialogRow(null);
  }, [viewDialogOpen, setSelectedDialogRow]);
  return {
    ...names,
    refreshBalances,
    viewEntriesLoading,
    viewVoucherEntries,
    expandedLoading,
    expandedEntries,
    isStockTransferVoucher,
    voucherRevisions,
    revisionsLoading,
    revisionsError,
    revisionsErrorDetail,
    retryVoucherRevisions,
    cashAccountBalance,
    entryBalances,
  };
}

async function loadVoucherRevisions(selectedVoucher: Voucher | null) {
  const response = await apiRequest(
    "GET",
    `/api/stock-transfers/by-voucher/${defined(selectedVoucher, "selected voucher").id}/revisions`
  );
  if (!response.ok) throw new Error(daybookText("daybook.couldNotLoadRevision"));
  const data = await response.json();
  return Array.isArray(data) ? data : (data?.revisions ?? []);
}

function useEntryNameFallbacks(companyId: number | undefined, entries: ViewVoucherEntry[]) {
  const missing = entries.filter((entry) => !entry.accountName || entry.accountName === "Unknown Account");
  const { data: ledgerAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyDataKey(API.ledgerAccounts.list.path, companyId),
    enabled: !!companyId && missing.some((entry) => !!entry.ledgerAccountId),
    ...frontendQueryPolicies.reference,
  });
  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({
    queryKey: companyDataKey(API.bankAccounts.list.path, companyId),
    enabled: !!companyId && missing.some((entry) => !!entry.bankAccountId),
    ...frontendQueryPolicies.reference,
  });
  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: companyDataKey(API.employees.list.path, companyId),
    enabled: !!companyId && missing.some((entry) => !!entry.employeeId),
    ...frontendQueryPolicies.reference,
  });

  return { ledgerAccounts, bankAccounts, employees };
}

function useOpenVoucherEntries(
  companyId: number | undefined,
  selectedVoucher: Voucher | null,
  viewDialogOpen: boolean
) {
  const viewEntriesUrl = selectedVoucher ? daybookEntriesUrl(selectedVoucher.id) : "";
  const { data: viewVoucherEntriesRaw, isLoading: viewEntriesLoading } = useQuery<DaybookViewEntriesResponse>({
    queryKey: selectedVoucher ? companyDataKey(viewEntriesUrl, companyId, "daybook-view-entries") : [],
    enabled: !!selectedVoucher && viewDialogOpen,
    ...frontendQueryPolicies.live,
  });

  const viewVoucherEntries: ViewVoucherEntry[] = useMemo(
    () => entriesOf(viewVoucherEntriesRaw),
    [viewVoucherEntriesRaw]
  );

  const names = useEntryNameFallbacks(companyId, viewDialogOpen && selectedVoucher ? viewVoucherEntries : []);
  return { viewVoucherEntriesRaw, viewEntriesLoading, viewVoucherEntries, names };
}
