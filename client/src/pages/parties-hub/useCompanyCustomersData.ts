// Extracted from ./useCompanyCustomersState.tsx
import { defined } from "@shared/defined";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { customersApi } from "@/api/customersApi";
import { fetchRetailCustomerHistory } from "../pos/retailApi";
import type { RetailCustomerHistory } from "../pos/retailTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useEffect, useState } from "react";
import { useErpRecordChangeAccess as useExistingRecordChangeAccess } from "@/erp-core";
import { erpCompanyDataKey, invalidateErpDataFamilies } from "@/erp-core/erpData";
import { type Customer, insertCustomerSchema } from "@shared/schema";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";
import { API } from "@/lib/api/endpoints";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { partiesHubText as t } from "@/i18n/catalog/parties-hub";

export const formSchema = insertCustomerSchema.extend({
  legalName: z.string().min(1, "Legal name is required"),
});

export function useCompanyCustomersData() {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const { formatAmount: formatHistoricalBaseAmount } = useCurrencyContext(); // Display-only conversion; ledger data remains USD.
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const recordChanges = useExistingRecordChangeAccess();
  const {
    filters: { searchQuery, hideZero },
    setFilter,
    resetFilters,
    hasActiveFilters,
  } = usePaginatedFilterState<{ searchQuery: string; hideZero: boolean }>({
    // Retail customers are often first created with zero balance at checkout;
    // show them in Parties immediately, while preserving the optional Hide Zero control.
    createInitialFilters: () => ({ searchQuery: "", hideZero: selectedCompany?.companyType !== "retail" }),
    storageKey: selectedCompany?.id
      ? `${selectedCompany.companyType === "retail" ? "erp-retail-customers-filters-v1" : "erp-customers-filters-v1"}:${selectedCompany.id}`
      : undefined,
  });
  const [statementCustomer, setStatementCustomer] = useState<
    (Customer & { balance: number; balanceSide: string }) | null
  >(null);

  const statementUrl = `/api/customers/${statementCustomer?.id ?? "no-customer"}/transactions`;
  const { data: ledgerTxns = [], isLoading: txnsLoading } = useQuery({
    queryKey: erpCompanyDataKey(statementUrl, selectedCompany?.id),
    queryFn: () => apiRequest("GET", statementUrl).then((r) => r.json()),
    enabled: selectedCompany?.id != null && statementCustomer?.id != null,
  });

  // Paid retail sales do not generate customer receivables, but they are
  // still linked purchases. Show them separately from the account ledger.
  const {
    data: retailHistory,
    isLoading: retailHistoryLoading,
    isError: retailHistoryError,
  } = useQuery<RetailCustomerHistory>({
    queryKey: ["retail-accounting-customer-history", selectedCompany?.id, statementCustomer?.id],
    queryFn: () => fetchRetailCustomerHistory(defined(statementCustomer, "statement customer").id, 100),
    enabled: selectedCompany?.companyType === "retail" && Boolean(statementCustomer?.id),
    staleTime: 15_000,
  });
  const {
    data: customers = [],
    isLoading,
    isError: customersError,
    refetch: refetchCustomers,
  } = useQuery<(Customer & { balance: number; balanceSide: string })[]>({
    queryKey: erpCompanyDataKey("/api/customers/stats", selectedCompany?.id),
    enabled: !!selectedCompany?.id,
  });

  const form = useCompanyCustomerForm(selectedCompany?.id);

  const createMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (data: z.infer<typeof formSchema>) => {
      return await customersApi.create(data);
    },
    onSuccess: () => {
      toast({ title: t("parties-hub.created"), description: t("parties-hub.customerCreated") });
      void invalidateErpDataFamilies(queryClient, [
        API.customers.list.path,
        API.accounts.all.path,
        API.ledgerAccounts.list.path,
      ]);
      setIsCreateOpen(false);
      form.reset({
        companyId: selectedCompany?.id || 0,
        legalName: "",
        phone: "",
        openingBalance: "0",
        openingBalanceSide: "Dr",
      });
    },
    onError: (error: Error) => {
      if (error.name === "OfflineQueued") {
        setIsCreateOpen(false);
        form.reset({
          companyId: selectedCompany?.id || 0,
          legalName: "",
          phone: "",
          openingBalance: "0",
          openingBalanceSide: "Dr",
        });
        // The queue is the only source of pending records. No temporary
        // customer ID is added to the live account picker.
        return;
      }
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("parties-hub.saveFailed"), description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: Partial<z.infer<typeof formSchema>> & { id: number }) => {
      return await customersApi.update(data.id, data);
    },
    onSuccess: () => {
      toast({ title: t("parties-hub.updated"), description: t("parties-hub.customerUpdated") });
      void invalidateErpDataFamilies(queryClient, [
        API.customers.list.path,
        API.accounts.all.path,
        API.ledgerAccounts.list.path,
      ]);
      setIsEditOpen(false);
      setEditingCustomer(null);
      form.reset({
        companyId: selectedCompany?.id || 0,
        legalName: "",
        phone: "",
        openingBalance: "0",
        openingBalanceSide: "Dr",
      });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("parties-hub.updateFailed"), description: error.message, variant: "destructive" });
    },
  });
  return {
    selectedCompany,
    formatHistoricalBaseAmount,
    isCreateOpen,
    setIsCreateOpen,
    isEditOpen,
    setIsEditOpen,
    editingCustomer,
    setEditingCustomer,
    recordChanges,
    searchQuery,
    hideZero,
    setFilter,
    resetFilters,
    hasActiveFilters,
    statementCustomer,
    setStatementCustomer,
    ledgerTxns,
    txnsLoading,
    retailHistory,
    retailHistoryLoading,
    retailHistoryError,
    customers,
    isLoading,
    customersError,
    refetchCustomers,
    form,
    createMutation,
    updateMutation,
  };
}

function useCompanyCustomerForm(companyId: number | undefined) {
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      companyId: companyId || 0,
      legalName: "",
      phone: "",
      openingBalance: "0",
      openingBalanceSide: "Dr",
    },
  });

  useEffect(() => {
    if (companyId) {
      form.reset({
        companyId: companyId,
        legalName: "",
        phone: "",
        openingBalance: "0",
        openingBalanceSide: "Dr",
      });
    }
  }, [companyId, form]);

  return form;
}
