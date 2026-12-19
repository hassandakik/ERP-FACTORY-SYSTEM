// Extracted from ./useTransactionJournalModel.ts
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useToast } from "@/hooks/use-toast";
import { usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";
import { createTransactionJournalFilters, type TransactionJournalFilters } from "./filterState";

export function useTransactionJournalFilterState(defaultCompanyId?: number) {
  const [, setLocation] = useLocation();
  const { selectCompany, selectedCompany, companies: contextCompanies } = useCompany();
  const { toast } = useToast();
  const { formatCashAmount } = useCurrencyContext();

  // ── Filter state ──
  // Every filter change resets pagination and the whole set persists for the
  // session, so re-entering the page lands on the same view.
  const {
    filters: journalFilters,
    page,
    setPage,
    setFilter,
    resetFilters,
    hasActiveFilters,
  } = usePaginatedFilterState<TransactionJournalFilters>({
    createInitialFilters: () => ({
      ...createTransactionJournalFilters(),
      selectedCos: defaultCompanyId == null ? [] : [defaultCompanyId],
    }),
    storageKey: `${defaultCompanyId == null ? "erp" : "properties"}-transaction-journal-filters-v3:${selectedCompany?.id ?? "pending"}`,
  });
  const { periodFilter, selectedCos, voucherType, currency, optionalFilter, includeFactory, searchInput, search } =
    journalFilters;
  const { headerFilters } = journalFilters;
  return {
    setLocation,
    selectCompany,
    selectedCompany,
    contextCompanies,
    toast,
    formatCashAmount,
    page,
    setPage,
    setFilter,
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
    headerFilters,
  };
}
