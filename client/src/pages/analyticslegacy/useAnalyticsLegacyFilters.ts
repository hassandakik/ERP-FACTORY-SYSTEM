// Extracted from ./useAnalyticsLegacySalesData.ts
import { useEffect, useRef, useState } from "react";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { getDefaultPeriodValue, PeriodFilterValue } from "@/components/ui/period-filter";
import {
  Container as ContainerIcon,
  DollarSign,
  FileText,
  Landmark,
  type LucideIcon,
  Package,
  ShoppingCart,
  TrendingDown,
  Truck,
  Wallet,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import type { Account } from "./types";
import { API } from "@/lib/api/endpoints";
import { analyticsText } from "@/i18n/catalog/analytics";

export function useAnalyticsLegacyFilters() {
  const { formatDisplayDate } = useDateFormat();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const { formatAmount } = useCurrencyContext();
  const [, navigate] = useLocation();
  const { data: myErpPages } = useQuery<{ hiddenErpCostFields?: string[] }>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, true),
  });
  const [selectedPeriod, setSelectedPeriod] = useState("month");
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [detailsPeriod, setDetailsPeriod] = useState("all");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("all_time"));
  const [selectedLocationForDetails, setSelectedLocationForDetails] = useState<number | null>(null);
  const [expandedAccounts, setExpandedAccounts] = useState<Set<number>>(new Set());

  // Container report filters
  const [reportSupplierKeys, setReportSupplierKeys] = useState<string[]>([]);
  const [reportContainerStatus, setReportContainerStatus] = useState("Offloaded");
  const [reportAllCompanies, setReportAllCompanies] = useState("all");
  const [containerPeriodFilter, setContainerPeriodFilter] = useState<PeriodFilterValue>(() =>
    getDefaultPeriodValue("this_month")
  );
  const containerCompanyInitialized = useRef(false);
  useEffect(() => {
    if (!containerCompanyInitialized.current && selectedCompany?.id) {
      setReportAllCompanies(String(selectedCompany.id));
      containerCompanyInitialized.current = true;
    }
  }, [selectedCompany?.id]);

  // Derive P&L and Balance date filters from the global period filter
  const plStartDate = periodFilter.fromDate;
  const plEndDate = periodFilter.toDate;
  const balStartDate = periodFilter.fromDate;
  const balEndDate = periodFilter.toDate;

  // Factory sales analytics drilldowns
  const [expandedCustomerRows, setExpandedCustomerRows] = useState<Set<number>>(new Set());

  const [activeSection, setActiveSection] = useState("assets");
  useEscapeBack(activeSection !== "assets" ? () => setActiveSection("assets") : null, { priority: "layer" });

  const sidebarGroups: { label: string; items: { key: string; label: string; icon: LucideIcon }[] }[] = reportGroups();

  // Factory mode must use a factory-namespaced endpoint so account balances
  // follow the server-pinned factoryCompanyId instead of the shared ERP
  // currentCompanyId (which another browser tab can legitimately change).
  const analyticsAccountsPath = appMode === "factory" ? "/api/factory/analytics/accounts" : API.accounts.all.path;

  // Fetch all accounts (with optional date filter for balance sections).
  const {
    data: accounts = [],
    isLoading: accountsLoading,
    isLoadingError: accountsFailed,
    refetch: refetchAccounts,
  } = useQuery<Account[]>({
    queryKey: [analyticsAccountsPath, selectedCompany?.id, balStartDate, balEndDate],
    queryFn: async () => {
      const params = new URLSearchParams({ profile: "analytics" });
      if (balStartDate) params.append("startDate", balStartDate);
      if (balEndDate) params.append("endDate", balEndDate);
      const url = `${analyticsAccountsPath}?${params.toString()}`;
      const response = await apiRequest("GET", url);
      const payload: unknown = await response.json();
      if (Array.isArray(payload)) return payload as Account[];
      if (payload && typeof payload === "object" && "accounts" in payload) {
        const accountList = (payload as { accounts?: unknown }).accounts;
        if (Array.isArray(accountList)) return accountList as Account[];
      }
      return [];
    },
    enabled: !!selectedCompany,
  });
  return {
    formatDisplayDate,
    appMode,
    modeApiRequest,
    selectedCompany,
    toast,
    formatAmount,
    navigate,
    myErpPages,
    selectedPeriod,
    setSelectedPeriod,
    rangeStart,
    setRangeStart,
    rangeEnd,
    setRangeEnd,
    detailsPeriod,
    setDetailsPeriod,
    periodFilter,
    setPeriodFilter,
    selectedLocationForDetails,
    setSelectedLocationForDetails,
    expandedAccounts,
    setExpandedAccounts,
    reportSupplierKeys,
    setReportSupplierKeys,
    reportContainerStatus,
    setReportContainerStatus,
    reportAllCompanies,
    setReportAllCompanies,
    containerPeriodFilter,
    setContainerPeriodFilter,
    plStartDate,
    plEndDate,
    balStartDate,
    balEndDate,
    expandedCustomerRows,
    setExpandedCustomerRows,
    activeSection,
    setActiveSection,
    sidebarGroups,
    accounts,
    accountsLoading,
    accountsFailed,
    refetchAccounts,
  };
}

function reportGroups(): { label: string; items: { key: string; label: string; icon: LucideIcon }[] }[] {
  return [
    {
      label: analyticsText("analytics.accountBalances"),
      items: [
        { key: "assets", label: analyticsText("analytics.assets"), icon: Package },
        { key: "liabilities", label: analyticsText("analytics.liabilities"), icon: FileText },
        { key: "cash", label: analyticsText("analytics.cash"), icon: Wallet },
        { key: "loans-banks", label: analyticsText("analytics.loansBanks"), icon: Landmark },
        { key: "suppliers", label: analyticsText("analytics.suppliers"), icon: Truck },
      ],
    },
    {
      label: analyticsText("analytics.expenses"),
      items: [
        { key: "expenses", label: analyticsText("analytics.allExpenses"), icon: TrendingDown },
        { key: "direct-expenses", label: analyticsText("analytics.directExpenses"), icon: DollarSign },
        { key: "indirect-expenses", label: analyticsText("analytics.indirectExpenses"), icon: FileText },
      ],
    },
    {
      label: analyticsText("analytics.salesContainers"),
      items: [
        { key: "sales", label: analyticsText("analytics.salesAnalytics"), icon: ShoppingCart },
        { key: "containers", label: analyticsText("analytics.containerReport2"), icon: ContainerIcon },
      ],
    },
  ];
}
