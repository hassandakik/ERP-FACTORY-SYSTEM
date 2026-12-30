// Extracted from ./ViewEntryModal.tsx: state, queries and handlers for ViewEntryModal.
import { currencyAmountPrefix } from "@shared/currencyCatalog";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { companyDataKey } from "@/lib/frontendDataArchitecture";
import {
  FACTORY_BALANCE_VOUCHER_TYPES,
  fetchFactoryVoucherCurrentBalances,
  type FactoryVoucherCurrentBalances,
} from "./entry-views/voucherBalances";
import type { DaybookEntry } from "./types";
import type {
  ContainerDetail,
  ContainerImportDetail,
  LoadingOrder,
  MixBatchDetail,
  MixBatchSource,
  PayrollSummary,
  SupplierBalance,
  VoucherViewEntry,
} from "./entry-views/types";
import { apiNumber } from "./entry-views/types";
import { parseBalesMeta, getFactoryTxTypeBadge } from "./daybookUtils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

// Stable empty default: `= []` is a new array each render while the query is disabled (not voucher-backed),
// and the balance effect below depends on it and resets state with a new {} — an endless re-render loop.
const NO_VIEW_ENTRIES: VoucherViewEntry[] = [];

export function useViewEntryModalModel({
  entry,
}: {
  entry: {
    entry: DaybookEntry;
    onClose: () => void;
    onNavigate: (path: string) => void;
    formatDisplayDate: (d: string) => string;
  }["entry"];
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { selectedCompany } = useCompany();
  const { formatAmount: formatCurrentLedgerBalance } = useCurrencyContext();
  const entryKind = classifyEntry(entry);
  const {
    isVoucherBacked,
    isContainerImport,
    isPayrollPayment,
    isMixBatchCreated,
    isLoadingCreated,
    isOffloadRawStock,
    isCommission,
    isOtherCharge,
  } = entryKind;

  const metaContainerId = readMetaContainerId(entry);

  const viewEntriesPath = `/api/vouchers/${entry.referenceId}/view-entries`;
  const viewEntriesQuery = useQuery<VoucherViewEntry[] | { entries?: VoucherViewEntry[] }>({
    queryKey: companyDataKey(viewEntriesPath, selectedCompany?.id, "factory-daybook-view"),
    enabled: isVoucherBacked && !!entry.referenceId && !!selectedCompany?.id,
    // A voucher may have been revised since it was last viewed.
    staleTime: 0,
    refetchOnMount: "always",
  });
  const rawViewEntries = viewEntriesQuery.data;
  const viewEntries = Array.isArray(rawViewEntries) ? rawViewEntries : (rawViewEntries?.entries ?? NO_VIEW_ENTRIES);

  const containerQuery = useQuery<ContainerImportDetail>({
    queryKey: [`/api/factory/containers/${entry.referenceId}`],
    enabled: isContainerImport,
  });

  const { data: supplierBalance } = useQuery<SupplierBalance>({
    queryKey: [`/api/factory/suppliers/${containerQuery.data?.supplierId}/balance`],
    enabled: isContainerImport && !!containerQuery.data?.supplierId,
  });

  const payrollQuery = useQuery<PayrollSummary>({
    queryKey: [`/api/factory/payroll/${entry.referenceId}/summary`],
    enabled: isPayrollPayment,
  });

  const { mixBatchQuery, mixSourcesQuery } = useMixBatchQueries(entry.referenceId, isMixBatchCreated);

  const loadingOrderQuery = useQuery<LoadingOrder>({
    queryKey: [`/api/factory/customer-orders/${entry.referenceId}`],
    enabled: isLoadingCreated,
    // Only while this detail dialog is open: keep scanned bales and totals live.
    refetchInterval: isLoadingCreated ? 2_500 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });

  const metaContainerQuery = useQuery<ContainerDetail>({
    queryKey: [`/api/factory/containers/${metaContainerId}`],
    enabled: (isOffloadRawStock || isCommission) && !!metaContainerId,
  });

  const otherChargeQuery = useQuery<ContainerDetail>({
    queryKey: [`/api/factory/containers/${entry.referenceId}`],
    enabled: isOtherCharge && !!entry.referenceId,
  });
  // Current posted account balances, shared with ERP Daybook's book-balance basis. Company and voucher IDs are
  // in the query identity so switching companies or vouchers never displays a balance from another selection.
  const isBalanceVoucher = FACTORY_BALANCE_VOUCHER_TYPES.has(entry.txType);
  const buildUseQueryInput = (): import("@tanstack/react-query").UseQueryOptions<FactoryVoucherCurrentBalances> => ({
    queryKey: companyDataKey(
      `/api/factory/daybook/voucher-balances/${entry.referenceId}`,
      selectedCompany?.id,
      entry.txType,
      viewEntries.map((e) => [
        e.id,
        e.ledgerAccountId,
        e.bankAccountId,
        e.customerId,
        e.employeeId,
        e.supplierId,
        e.factorySupplierId,
        e.debitAmount,
        e.creditAmount,
      ])
    ),
    queryFn: ({ signal }) => fetchFactoryVoucherCurrentBalances(entry.txType, viewEntries, signal),
    enabled: isVoucherBacked && !!selectedCompany?.id && isBalanceVoucher && viewEntries.length > 0,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  });
  const {
    data: currentBalances,
    isPending: currentBalancesPending,
    isFetching: currentBalancesFetching,
  } = useQuery<FactoryVoucherCurrentBalances>(buildUseQueryInput());
  const sourceBalance = currentBalances?.sourceBalance ?? null;
  const { balancesLoading, entryBalances } = resolveEntryBalances(
    currentBalances,
    isBalanceVoucher,
    currentBalancesPending,
    currentBalancesFetching
  );
  const displayCurrentBalance = (balance: string | null | undefined) =>
    balancesLoading
      ? t("factory-books.loading")
      : balance == null
        ? t("factory-books.unavailable")
        : formatCurrentLedgerBalance(balance);

  const { data: mixBatchSources = [] } = mixSourcesQuery;
  const bales = parseBalesMeta(entry);
  const { amt, sym, totalDebit } = calculateEntryTotals(entry, viewEntries);
  const totalCredit = viewEntries.reduce((s, e) => s + apiNumber(e.creditAmount), 0);

  const { variant: badgeVariant, className: badgeClass } = getFactoryTxTypeBadge(entry.txType);

  const failure = readFailure([
    viewEntriesQuery,
    containerQuery,
    payrollQuery,
    mixBatchQuery,
    mixSourcesQuery,
    loadingOrderQuery,
    metaContainerQuery,
    otherChargeQuery,
  ]);

  return {
    ...failure,
    ...entryKind,
    metaContainerId,
    viewEntries,
    containerDetail: containerQuery.data,
    supplierBalance,
    payrollSummary: payrollQuery.data,
    mixBatchDetail: mixBatchQuery.data,
    mixBatchSources,
    loadingOrder: loadingOrderQuery.data,
    metaContainerDetail: metaContainerQuery.data,
    otherChargeContainerDetail: otherChargeQuery.data,
    sourceBalance,
    entryBalances,
    displayCurrentBalance,
    bales,
    amt,
    sym,
    totalDebit,
    totalCredit,
    badgeVariant,
    badgeClass,
  };
}

export type ViewEntryModalModel = ReturnType<typeof useViewEntryModalModel>;

function classifyEntry(entry: DaybookEntry) {
  const isBaleStockEntry = entry.txType === "BALE_STOCK_ENTRY";
  const isBaleRemoval = entry.txType === "BALE_REMOVAL";
  const isPayrollPayment = entry.txType === "PAYROLL_PAYMENT" && !!entry.referenceId;
  const isMixBatchCreated =
    (entry.txType === "MIX_BATCH_CREATED" || entry.txType === "MIX_BATCH_TOPUP") && !!entry.referenceId;
  return {
    isVoucherBacked: entry.referenceTable === "vouchers" && !!entry.referenceId,
    isBaleStockEntry,
    isBaleRemoval,
    hasBalesMeta: isBaleStockEntry || isBaleRemoval,
    isContainerImport: entry.txType === "CONTAINER_IMPORT" && !!entry.referenceId,
    isPayrollPayment,
    isMixBatchCreated,
    isLoadingCreated: entry.txType === "LOADING_CREATED" && !!entry.referenceId,
    isOffloadRawStock: entry.txType === "OFFLOAD_RAW_STOCK",
    isCommission: entry.txType === "COMMISSION",
    isWasteDisposal: entry.txType === "WASTE_DISPOSAL",
    isOtherCharge: entry.txType === "OTHER_CHARGE",
  };
}

function calculateEntryTotals(entry: DaybookEntry, viewEntries: VoucherViewEntry[]) {
  const amt = parseFloat(entry.amountCurrency || "0");
  const sym = currencyAmountPrefix(entry.currencyCode);

  const totalDebit = viewEntries.reduce((s, e) => s + apiNumber(e.debitAmount), 0);
  return { amt, sym, totalDebit };
}

function resolveEntryBalances(
  currentBalances: FactoryVoucherCurrentBalances | undefined,
  isBalanceVoucher: boolean,
  currentBalancesPending: boolean,
  currentBalancesFetching: boolean
) {
  const entryBalances = currentBalances?.entryBalances ?? {};
  const balancesLoading = isBalanceVoucher && (currentBalancesPending || currentBalancesFetching);
  return { balancesLoading, entryBalances };
}

function readMetaContainerId(entry: DaybookEntry): number | undefined {
  try {
    return JSON.parse(entry.metaJson || "{}").containerId;
  } catch {
    return undefined;
  }
}

function useMixBatchQueries(mixBatchId: DaybookEntry["referenceId"], enabled: boolean) {
  const mixBatchQuery = useQuery<MixBatchDetail>({
    queryKey: [`/api/factory/mix-batches/${mixBatchId}`],
    enabled,
  });

  const mixSourcesQuery = useQuery<MixBatchSource[]>({
    queryKey: [`/api/factory/mix-batches/${mixBatchId}/sources`],
    enabled,
  });
  return { mixBatchQuery, mixSourcesQuery };
}

/** Without this a failed read looks like one that never finishes. */
function readFailure(queries: Pick<UseQueryResult, "isError" | "data" | "refetch">[]) {
  const failed = queries.filter((query) => query.isError && query.data === undefined);
  return { detailsFailed: failed.length > 0, retryDetails: () => failed.forEach((query) => void query.refetch()) };
}
