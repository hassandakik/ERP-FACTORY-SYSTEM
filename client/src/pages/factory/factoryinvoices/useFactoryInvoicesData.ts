import { useSaveAction } from "@/hooks/use-save-action";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryInvoices.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTablePrefs } from "@/hooks/use-table-prefs";
import { useToast } from "@/hooks/use-toast";
import { useCallback, useRef, useState } from "react";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getApiRequest } from "@/lib/factoryApi";
import { useLocation } from "wouter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { invalidateCustomerBalances, keyStartsWith, queryClient } from "@/lib/queryClient";
import type { Customer, CustomerOrder, StatusFilter } from "./types";
import type { AuthMe, FactoryMyAccess } from "@shared/apiTypes";
import type { EditableShippingField, InvoiceColumnKey } from "./InvoiceOrderRow";
import { downloadFromUrl } from "@/lib/exportFile";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

const useView = scopedHistoryViewState("factory-invoices");
// All permitted invoice columns are visible unless the user chooses to hide them.
const INVOICE_OPTIONAL_COLUMNS: { key: InvoiceColumnKey; label: string }[] = [
  {
    key: "loading",
    get label() {
      return factorySalesText("factory-sales.loading3");
    },
  },
  {
    key: "proforma",
    get label() {
      return factorySalesText("factory-sales.proforma");
    },
  },
  {
    key: "container",
    get label() {
      return factorySalesText("factory-sales.container2");
    },
  },
  {
    key: "bookingInfo",
    get label() {
      return factorySalesText("factory-sales.bookingInfo");
    },
  },
  {
    key: "agent",
    get label() {
      return factorySalesText("factory-sales.agent");
    },
  },
  {
    key: "destination",
    get label() {
      return factorySalesText("factory-sales.destination2");
    },
  },
  {
    key: "notes",
    get label() {
      return factorySalesText("factory-sales.notes");
    },
  },
  {
    key: "date",
    get label() {
      return factorySalesText("factory-sales.date");
    },
  },
  {
    key: "status",
    get label() {
      return factorySalesText("factory-sales.status");
    },
  },
  {
    key: "bales",
    get label() {
      return factorySalesText("factory-sales.bales2");
    },
  },
  {
    key: "weight",
    get label() {
      return factorySalesText("factory-sales.weight");
    },
  },
  {
    key: "remaining",
    get label() {
      return factorySalesText("factory-sales.remaining2");
    },
  },
  {
    key: "extras",
    get label() {
      return factorySalesText("factory-sales.extras");
    },
  },
  {
    key: "total",
    get label() {
      return factorySalesText("factory-sales.total");
    },
  },
];

function resolveInvoiceColumnAccess(
  myAccess: FactoryMyAccess | undefined,
  companyId: number | undefined,
  authUser: AuthMe | undefined
) {
  const accessReady = Boolean(myAccess?.companyId === companyId && myAccess?.hasFactoryAccess);
  const isAdmin = accessReady && myAccess?.fullAccess === true;
  const showBookingInfo =
    accessReady &&
    ["admin", "owner", "developer"].includes(String(authUser?.currentRole || authUser?.role || "").toLowerCase());
  const hidden: string[] =
    accessReady && myAccess ? myAccess.hiddenCostFields : ["hide_invoicing_proforma_col", "hide_invoicing_totals_usd"];
  const hideProformaCol = !isAdmin || hidden.includes("hide_invoicing_proforma_col");
  const hideTotalsUsd = hidden.includes("hide_invoicing_totals_usd");
  return { isAdmin, showBookingInfo, hideProformaCol, hideTotalsUsd };
}

export function useFactoryInvoicesData() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { formatDisplayDate } = useDateFormat();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [statusFilter, setStatusFilter] = useView<StatusFilter>("statusFilter", "LOADING");
  const [customerFilter, setCustomerFilter] = useView<string>("customerFilter", "all");
  const [searchTerm, setSearchTerm] = useView("searchTerm", "");
  const [showMoreFilters, setShowMoreFilters] = useView("showMoreFilters", false);
  const [fromDate, setFromDate] = useView("fromDate", "");
  const [toDate, setToDate] = useView("toDate", "");
  const [changingCustomerOrderId, setChangingCustomerOrderId] = useState<number | null>(null);
  const [newCustomerId, setNewCustomerId] = useState<string>("");
  const [expandedCustomers, setExpandedCustomers] = useView("expandedCustomers", new Set<number>());
  const [showHidden, setShowHidden] = useView("showHidden", false);

  // ── Drag-to-reorder state ──────────────────────────────────────────────────
  // Keyed by statusFilter+customerFilter+showHidden so each tab view keeps its
  // own independent order.  We store an array of customerId values in the
  // desired display order.
  const [customGroupOrders, setCustomGroupOrders] = useState<Map<string, number[]>>(new Map());
  const dragIdxRef = useRef<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  const toggleCustomer = (customerId: number) => {
    setExpandedCustomers((prev) => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  };

  // Server-named downloads through the shared helper: auth cookies are sent and
  // server errors surface as a toast instead of a blank tab.
  const downloadExport = useCallback(
    async (url: string, fallbackName: string) => {
      try {
        await downloadFromUrl(url, { fileName: fallbackName });
      } catch (e) {
        toast({
          title: factorySalesText("factory-sales.exportFailed"),
          description: getErrorDetails(e).message || factorySalesText("factory-sales.pleaseTryAgain"),
          variant: "destructive",
        });
      }
    },
    [toast]
  );

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const recordChanges = useExistingRecordChangeAccess();
  const { data: authUser } = useQuery<AuthMe>({ queryKey: [API.auth.me.path], staleTime: 5 * 60000 });
  const { isAdmin, showBookingInfo, hideProformaCol, hideTotalsUsd } = resolveInvoiceColumnAccess(
    myAccess,
    selectedCompany?.id,
    authUser
  );

  // Use the existing durable table-preferences storage, scoped to the signed-in
  // user and company so shared devices do not share presentation settings.
  const { prefs: tablePrefs, setPrefs: setTablePrefs } = useTablePrefs(
    `factory-invoices:user:${authUser?.id ?? "pending"}`,
    { companyId: authUser?.currentCompanyId ?? null }
  );
  const allowedInvoiceColumns = INVOICE_OPTIONAL_COLUMNS.filter(
    ({ key }) =>
      (key !== "proforma" || !hideProformaCol) &&
      ((key !== "bookingInfo" && key !== "agent") || showBookingInfo) &&
      (key !== "total" || !hideTotalsUsd)
  );
  const isColumnVisible = (key: InvoiceColumnKey): boolean =>
    allowedInvoiceColumns.some((column) => column.key === key) && tablePrefs.columns?.[key] !== false;
  const visibleOptionalColumns = allowedInvoiceColumns.filter(({ key }) => isColumnVisible(key)).length;
  const setColumnVisible = (key: InvoiceColumnKey, visible: boolean) => {
    if (!allowedInvoiceColumns.some((column) => column.key === key)) return;
    setTablePrefs((previous) => ({
      ...previous,
      columns: { ...previous.columns, [key]: visible },
    }));
  };

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const queryParams = new URLSearchParams({ includeTripExtras: "1" });
  if (customerFilter !== "all") queryParams.set("customerId", customerFilter);
  if (showHidden) queryParams.set("showHidden", "1");
  const queryString = queryParams.toString();

  const {
    data: allOrders = [],
    isLoading,
    isError,
  } = useQuery<CustomerOrder[]>({
    queryKey: companyQueryKey(
      `/api/factory/customer-orders${queryString ? `?${queryString}` : ""}`,
      selectedCompany?.id,
      customerFilter,
      showHidden,
      selectedCompany?.role ?? null
    ),
    enabled: Boolean(selectedCompany?.id),
    // Repricing can invalidate this list while its page is unmounted.
    refetchOnMount: true,
    placeholderData: () => undefined,
  });

  const changeCustomerMutation = useMutation({
    mutationFn: async ({ orderId, customerId }: { orderId: number; customerId: number }) => {
      const response = await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/change-customer`, {
        customerId,
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-sales.customerChanged"), description: t("factory-sales.loadingAndBalesPreserved") });
      setChangingCustomerOrderId(null);
      setNewCustomerId("");
      setCustomerFilter("all");
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      invalidateCustomerBalances();
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.cannotChangeCustomer") }),
  });

  // Update the canonical order record, not a display-only copy. All linked
  // factory pages get invalidated so they read the latest shipping metadata.
  const shippingFieldMutation = useMutation({
    mutationFn: async ({ orderId, field, value }: { orderId: number; field: EditableShippingField; value: string }) => {
      const response = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/assign-container`, {
        [field]: value,
      });
      return response.json();
    },
    onSuccess: (_saved, { orderId, field, value }) => {
      // Update cached list/detail rows immediately, even if the browser still
      // has the GET response in its short HTTP cache.
      queryClient.setQueriesData({ predicate: keyStartsWith(API.factory.customerOrders.path) }, (cached: unknown) => {
        const applyEdit = (order: CustomerOrder) =>
          order.id === orderId ? { ...order, [field]: value || null } : order;
        if (Array.isArray(cached)) return cached.map((item) => applyEdit(item as CustomerOrder));
        if (cached && typeof cached === "object" && "id" in cached) return applyEdit(cached as CustomerOrder);
        return cached;
      });
      for (const prefix of [
        API.factory.customerOrders.path,
        "/api/factory/shipping-container",
        "/api/factory/invoice-container-tracking",
        "/api/factory/invoices",
      ]) {
        void queryClient.invalidateQueries({ predicate: keyStartsWith(prefix) });
      }
      toast({ title: t("factory-sales.containerDetailsUpdated"), description: t("factory-sales.changesSavedToThe") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.couldNotSaveContainer") }),
  });

  const hideMutation = useSaveAction({
    mutationFn: async ({ orderId, isHidden }: { orderId: number; isHidden: boolean }) => {
      const res = await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/hidden`, { isHidden });
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    errorTitle: t("factory-sales.updateFailed"),
  });
  return {
    allOrders,
    allowedInvoiceColumns,
    changeCustomerMutation,
    changingCustomerOrderId,
    customGroupOrders,
    customerFilter,
    customers,
    downloadExport,
    dragIdxRef,
    dropIdx,
    expandedCustomers,
    formatDisplayDate,
    fromDate,
    hideMutation,
    hideTotalsUsd,
    isAdmin,
    isColumnVisible,
    isError,
    isLoading,
    modeApiRequest,
    navigate,
    newCustomerId,
    recordChanges,
    searchTerm,
    setChangingCustomerOrderId,
    setColumnVisible,
    setCustomGroupOrders,
    setCustomerFilter,
    setDropIdx,
    setFromDate,
    setNewCustomerId,
    setSearchTerm,
    setShowHidden,
    setShowMoreFilters,
    setStatusFilter,
    setTablePrefs,
    setToDate,
    shippingFieldMutation,
    showHidden,
    showMoreFilters,
    statusFilter,
    toDate,
    toast,
    toggleCustomer,
    visibleOptionalColumns,
  };
}
