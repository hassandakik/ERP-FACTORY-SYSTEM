// Extracted from ./useJournalFormState.ts
import { useEditSourceQuery } from "@/hooks/use-edit-source-query";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useAppMode, useModePrefix } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import type {
  Account,
  BankAccount,
  Customer,
  Employee,
  FactorySupplierBasic,
  FixedAsset,
  JournalFormProps,
  JournalVoucherToEdit,
  LedgerAccount,
  Supplier,
} from "./types";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";

export function useJournalFormSetup(props: JournalFormProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { voucherIdToEdit, isPOS } = props;
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const isFactoryCompany = selectedCompany?.companyType === "factory";
  const isFactoryMode = appMode === "factory";
  const modePrefix = useModePrefix();
  const [, setLocation] = useLocation();
  const { formatAmount, selectedCurrency: preferredCurrency } = useCurrencyContext();
  const [transactionRate, setTransactionRate] = useState<number | null>(null);
  const [journalEffectiveDate, setJournalEffectiveDate] = useState("");
  const [waPendingPrompt, setWaPendingPrompt] = useState<WhatsAppPromptState>(null);
  const [accountPickersNeeded, setAccountPickersNeeded] = useState(() => !!voucherIdToEdit);
  const hydratedVoucherIdRef = useRef<number | null>(null);

  const { data: bankAccounts = [], isFetched: bankAccountsFetched } = useQuery<BankAccount[]>({
    queryKey: [API.bankAccounts.list.path, selectedCompany?.id],
  });
  const { data: ledgerAccounts = [], isFetched: ledgerAccountsFetched } = useQuery<LedgerAccount[]>({
    queryKey: ["/api/ledger-accounts?profile=voucher-picker", selectedCompany?.id],
  });
  const { data: suppliers = [], isFetched: suppliersFetched } = useQuery<Supplier[]>({
    queryKey: [API.suppliers.list.path, selectedCompany?.id],
    enabled: accountPickersNeeded && !!selectedCompany,
    staleTime: 5 * 60 * 1000,
  });
  const { data: factorySuppliersList = [] } = useQuery<FactorySupplierBasic[]>({
    queryKey: [API.factory.suppliers.path, selectedCompany?.id],
    enabled: isFactoryCompany,
  });
  const { data: customers = [], isFetched: customersFetched } = useQuery<Customer[]>({
    queryKey: [API.customers.list.path, selectedCompany?.id],
    enabled: accountPickersNeeded && !!selectedCompany,
    staleTime: 5 * 60 * 1000,
  });
  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: [API.employees.list.path, selectedCompany?.id],
  });
  const { data: fixedAssets = [] } = useQuery<FixedAsset[]>({
    queryKey: ["/api/fixed-assets", selectedCompany?.id],
  });
  const { data: sidebarAccounts = [] } = useQuery<Account[]>({
    queryKey: ["/api/accounts/voucher-sidebar", selectedCompany?.id],
  });

  const [liveAccountSearch, setLiveAccountSearch] = useState("");
  const [debouncedAccountSearch, setDebouncedAccountSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedAccountSearch(liveAccountSearch), 300);
    return () => clearTimeout(timer);
  }, [liveAccountSearch]);

  const { data: supplierSearchResults = [] } = useQuery<Supplier[]>({
    queryKey: [API.suppliers.list.path, "live-search", debouncedAccountSearch, selectedCompany?.id],
    enabled: debouncedAccountSearch.length >= 2 && !!selectedCompany,
    staleTime: 30 * 1000,
    queryFn: async () => {
      const response = await fetch(`/api/suppliers?search=${encodeURIComponent(debouncedAccountSearch)}&limit=50`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(t("vouchers.failedToSearchSuppliers"));
      return response.json();
    },
  });
  const { data: customerSearchResults = [] } = useQuery<Customer[]>({
    queryKey: [API.customers.list.path, "live-search", debouncedAccountSearch, selectedCompany?.id],
    enabled: debouncedAccountSearch.length >= 2 && !!selectedCompany,
    staleTime: 30 * 1000,
    queryFn: async () => {
      const response = await fetch(`/api/customers?search=${encodeURIComponent(debouncedAccountSearch)}&limit=50`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(t("vouchers.failedToSearchCustomers"));
      return response.json();
    },
  });
  const { data: voucherToEdit } = useEditSourceQuery<JournalVoucherToEdit | undefined>({
    queryKey: [API.vouchers.root.path, voucherIdToEdit],
    enabled: !!voucherIdToEdit,
    queryFn: async () => loadVoucherToEdit(voucherIdToEdit),
  });
  return {
    voucherIdToEdit,
    isPOS,
    toast,
    selectedCompany,
    appMode,
    modeApiRequest,
    isFactoryMode,
    modePrefix,
    setLocation,
    formatAmount,
    preferredCurrency,
    transactionRate,
    setTransactionRate,
    journalEffectiveDate,
    setJournalEffectiveDate,
    waPendingPrompt,
    setWaPendingPrompt,
    setAccountPickersNeeded,
    hydratedVoucherIdRef,
    bankAccounts,
    bankAccountsFetched,
    ledgerAccounts,
    ledgerAccountsFetched,
    suppliers,
    suppliersFetched,
    factorySuppliersList,
    customers,
    customersFetched,
    employees,
    fixedAssets,
    sidebarAccounts,
    setLiveAccountSearch,
    supplierSearchResults,
    customerSearchResults,
    voucherToEdit,
  };
}

async function loadVoucherToEdit(voucherIdToEdit: number | null) {
  const response = await fetch(`/api/vouchers/${voucherIdToEdit}`);
  if (!response.ok) throw new Error(vouchersText("vouchers.failedToFetchVoucher"));
  const voucher = (await response.json()) as JournalVoucherToEdit;
  return {
    ...voucher,
    notes: voucher.notes ?? voucher.description ?? null,
  };
}
