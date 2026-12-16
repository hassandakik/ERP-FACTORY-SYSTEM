// Extracted from ./FactoryCustomers.tsx to keep that module under the source-size cap.
import { downloadBlob } from "@/lib/downloadBlob";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useSingleFlightAction } from "@/hooks/use-single-flight-action";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useTablePrefs } from "@/hooks/use-table-prefs";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Customer } from "./types";
import { exportFileName } from "@/lib/exportFile";
import { useCustomerDirectoryProjection } from "./useCustomerDirectoryProjection";
import { API } from "@/lib/api/endpoints";
import { loadCompleteStructuredList, type CompleteStructuredList } from "@/lib/completeStructuredList";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { factoryCustomerColumns } from "./factoryCustomerColumns";

export function useFactoryCustomersState() {
  const { toast } = useToast();
  const { execute: executeSave, pending: saving } = useSingleFlightAction();
  const { formatCashAmount } = useCurrencyContext();
  const [, navigate] = useLocation();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const { prefs, setPrefs } = useTablePrefs("factory-customers", { companyId: selectedCompany?.id });

  const pageSize = prefs.pageSize ?? 25;
  const [search, setSearch] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);
  const [showDeleted] = useState(false);
  const [showZeroBalance, setShowZeroBalance] = useState(false);
  const [balanceFilter, setBalanceFilter] = useState<"all" | "Dr" | "Cr">("all");
  const showBalanceColumn = prefs.columns?.balance !== false;
  const showActionsColumn = prefs.columns?.actions !== false;
  const setColumnVisible = (column: "balance" | "actions", visible: boolean) => {
    setPrefs({ columns: { ...prefs.columns, [column]: visible } });
  };
  const [formData, setFormData] = useState({
    legalName: "",
    phone: "",
    openingBalance: "",
    openingBalanceSide: "Dr",
    paymentTermsDays: "" as string,
  });

  const {
    data: customerList,
    isLoading,
    isError,
    error,
    refetch: refetchCustomers,
  } = useQuery<CompleteStructuredList<Customer>>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id, "complete"),
    enabled: Boolean(selectedCompany?.id),
    queryFn: ({ signal }) =>
      loadCompleteStructuredList<Customer>(
        async (page, limit) =>
          (await factoryApiRequest("GET", `${API.factory.customers.path}?page=${page}&limit=${limit}`)).json(),
        { signal }
      ),
  });
  const customers = useMemo(() => customerList?.rows ?? [], [customerList]);
  const customersComplete = customerList?.complete === true;

  const createMutation = useCreateMutation(toast, setIsCreateOpen, () => resetForm());

  const updateMutation = useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: number;
      data: { legalName: string; phone: string | null; paymentTermsDays: number | null };
    }) => {
      return await factoryApiRequest("PUT", `/api/factory/customers/${id}`, data);
    },
    onSuccess: () => {
      toast({ title: "Updated", description: "Customer updated" });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      setEditingCustomer(null);
      resetForm();
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return await factoryApiRequest("DELETE", `/api/factory/customers/${id}`, {});
    },
    onSuccess: () => {
      toast({ title: "Customer deleted", description: "You can restore them from the deleted customers list." });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/customers/deleted"] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      setDeletingCustomer(null);
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    },
  });

  const { data: deletedCustomers = [] } = useQuery<Customer[]>({
    queryKey: companyQueryKey("/api/factory/customers/deleted", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id) && showDeleted,
  });

  const restoreMutation = useMutation({
    mutationFn: async (id: number) => {
      return await factoryApiRequest("POST", `/api/factory/customers/${id}/restore`, {});
    },
    onSuccess: () => {
      toast({ title: "Customer restored", description: "The customer is now active again." });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/customers/deleted"] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Restore failed", description: error.message, variant: "destructive" });
    },
  });

  const resetForm = () => {
    setFormData({ legalName: "", phone: "", openingBalance: "", openingBalanceSide: "Dr", paymentTermsDays: "" });
  };

  const openCreate = () => {
    resetForm();
    setIsCreateOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditingCustomer(customer);
    setFormData({
      legalName: customer.legalName,
      phone: customer.phone || "",
      openingBalance: customer.openingBalance || "",
      openingBalanceSide: customer.openingBalanceSide || "Dr",
      paymentTermsDays: customer.paymentTermsDays != null ? String(customer.paymentTermsDays) : "",
    });
  };

  const handleCreate = () => {
    if (!formData.legalName.trim() || saving || createMutation.isPending) return;
    const days = formData.paymentTermsDays ? parseInt(formData.paymentTermsDays) : undefined;
    void executeSave(() =>
      createMutation.mutateAsync({
        legalName: formData.legalName.trim(),
        phone: formData.phone.trim() || undefined,
        openingBalance: formData.openingBalance || undefined,
        openingBalanceSide: formData.openingBalanceSide || undefined,
        paymentTermsDays: days || undefined,
      })
    ).catch(() => {
      // Existing mutation.onError provides feedback.
    });
  };

  const handleUpdate = () => {
    if (!editingCustomer || !formData.legalName.trim() || saving || updateMutation.isPending) return;
    const days = formData.paymentTermsDays ? parseInt(formData.paymentTermsDays) : null;
    void executeSave(() =>
      updateMutation.mutateAsync({
        id: editingCustomer.id,
        data: {
          legalName: formData.legalName.trim(),
          phone: formData.phone.trim() || null,
          paymentTermsDays: days,
        },
      })
    ).catch(() => {
      // Existing mutation.onError provides feedback.
    });
  };

  const { visibleCustomers, zeroBalanceCount, totalDebit, totalCredit } = useCustomerDirectoryProjection(
    customers,
    search,
    showZeroBalance,
    balanceFilter
  );
  // Rules only for a complete list; they run after the toolbar and before the client pages.
  const columnRules = useToolbarColumnRules(
    customersComplete ? visibleCustomers : [],
    factoryCustomerColumns,
    `factory-customers:${selectedCompany?.id ?? "none"}`,
    "factory-customers",
    "Customers"
  );
  const shownCustomers = customersComplete ? columnRules.filteredRows : visibleCustomers;
  const { page: safePage, setPage, totalPages, paginate } = useClientTablePagination(shownCustomers.length, pageSize);
  const pagedCustomers = paginate(shownCustomers);
  const netBalance = totalDebit - totalCredit;

  const exportVisibleCustomers = () => {
    // Export the current client-side view without touching accounting data.
    // Escape spreadsheet formulas in user-provided text to avoid CSV injection.
    const csvCell = (value: string | number) => {
      const raw = String(value ?? "");
      const safe = /^[\s]*[=+@-]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = [
      ["Customer Name", "Code", "Phone", "Balance", "Balance Type"],
      ...shownCustomers.map((customer) => [
        customer.legalName,
        customer.code,
        customer.phone ?? "",
        customer.balance == null ? "" : String(customer.balance),
        customer.balanceSide?.toUpperCase() === "CR"
          ? "Credit"
          : customer.balanceSide?.toUpperCase() === "DR"
            ? "Debit"
            : "",
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadBlob(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      exportFileName("factory customers", "csv")
    );
  };
  const customerRequests = { createMutation, deleteMutation, refetchCustomers, restoreMutation };
  return {
    balanceFilter,
    columnRules,
    ...customerRequests,
    customers,
    deletedCustomers,
    deletingCustomer,
    editingCustomer,
    error,
    exportVisibleCustomers,
    formData,
    formatCashAmount,
    handleCreate,
    handleUpdate,
    isCreateOpen,
    isError,
    isLoading,
    navigate,
    netBalance,
    openCreate,
    openEdit,
    pageSize,
    pagedCustomers,
    prefs,
    recordChanges,
    resetForm,
    safePage,
    saving,
    search,
    setBalanceFilter,
    setColumnVisible,
    setDeletingCustomer,
    setEditingCustomer,
    setFormData,
    setIsCreateOpen,
    setPage,
    setPrefs,
    setSearch,
    setShowZeroBalance,
    showActionsColumn,
    showBalanceColumn,
    showDeleted,
    showZeroBalance,
    totalCredit,
    totalDebit,
    totalPages,
    updateMutation,
    shownCustomers,
    visibleCustomers,
    zeroBalanceCount,
  };
}

function useCreateMutation(
  toast: ReturnType<typeof useToast>["toast"],
  setIsCreateOpen: React.Dispatch<React.SetStateAction<boolean>>,
  resetForm: () => void
) {
  return useMutation({
    mutationFn: async (data: {
      legalName: string;
      phone?: string;
      openingBalance?: string;
      openingBalanceSide?: string;
      paymentTermsDays?: number;
    }) => {
      return await factoryApiRequest("POST", API.factory.customers.path, data);
    },
    onSuccess: () => {
      toast({ title: "Created", description: "Customer created" });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      setIsCreateOpen(false);
      resetForm();
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });
}
