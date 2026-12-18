// Extracted from ./FactoryPendingInvoices.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useQuery, useMutation } from "@tanstack/react-query";
import { StatusBadge } from "@/components/StatusBadge";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useLocation } from "wouter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import { queryClient, keyStartsWith } from "@/lib/queryClient";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { readCompleteOrderSummary, type CompleteOrderList } from "@/lib/readCompleteOrderSummary";
import { usePendingInvoiceColumnRules } from "./usePendingInvoiceColumnRules";

/** One status's complete order summary directory; the URL is also its cache-key prefix. */
function orderSummaryQuery(status: string, companyId: number | undefined, role: string | null) {
  const url = `${API.factory.customerOrders.path}?status=${status}&profile=summary&pageSize=250`;
  return {
    queryKey: companyQueryKey(url, companyId, "complete-directory", role),
    queryFn: ({ signal }: { signal: AbortSignal }) => readCompleteOrderSummary<CustomerOrder>(url, signal),
    enabled: Boolean(companyId),
    placeholderData: () => undefined,
  };
}

interface CustomerOrder {
  id: number;
  companyId: number;
  customerId: number;
  orderDate: string;
  status: string;
  invoiceNumber?: string;
  subtotalBales: string;
  freightAmount: string;
  otherChargesTotal: string;
  grandTotal: string;
  totalQtyBales: number;
  totalWeightKg: string;
  customerName: string;
  containerNumber?: string | null;
  proformaName?: string | null;
  containerNotes?: string | null;
}

export function useFactoryPendingInvoicesState() {
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const { formatDisplayDate } = useDateFormat();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [statusFilter, setStatusFilter] = useState<string>("PENDING_VERIFIED");
  const { toast } = useToast();
  const downloadExport = async (url: string, fileName: string) => {
    try {
      await downloadFromUrl(url, { fileName });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const isAdmin =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true && myAccess.fullAccess === true;

  const companyRole = selectedCompany?.role ?? null;
  const {
    data: pendingList,
    isLoading: pendingLoading,
    isError: pendingError,
    refetch: refetchPending,
  } = useQuery<CompleteOrderList<CustomerOrder>>(
    orderSummaryQuery("PENDING_VERIFICATION", selectedCompany?.id, companyRole)
  );

  const {
    data: verifiedList,
    isLoading: verifiedLoading,
    isError: verifiedError,
    refetch: refetchVerified,
  } = useQuery<CompleteOrderList<CustomerOrder>>(orderSummaryQuery("VERIFIED", selectedCompany?.id, companyRole));

  const {
    data: finalizedList,
    isLoading: finalizedLoading,
    isError: finalizedError,
    refetch: refetchFinalized,
  } = useQuery<CompleteOrderList<CustomerOrder>>(orderSummaryQuery("FINALIZED", selectedCompany?.id, companyRole));

  const deleteMutation = useMutation({
    mutationFn: async (orderId: number) => {
      const res = await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}`);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Failed to delete");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Deleted", description: "Invoice deleted successfully." });
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    },
  });

  const pendingOrders = pendingList?.rows ?? [];
  const verifiedOrders = verifiedList?.rows ?? [];
  const finalizedOrders = finalizedList?.rows ?? [];
  const listComplete = !!pendingList?.complete && !!verifiedList?.complete && !!finalizedList?.complete;
  const allOrders = [...pendingOrders, ...verifiedOrders, ...finalizedOrders];
  const isLoading = pendingLoading || verifiedLoading || finalizedLoading;
  const hasLoadError = pendingError || verifiedError || finalizedError;
  const resolveFilteredOrders = () => statusFilter === "ALL"
    ? allOrders
    : statusFilter === "PENDING_VERIFIED"
      ? allOrders.filter((o) => o.status === "PENDING_VERIFICATION" || o.status === "VERIFIED")
      : allOrders.filter((o) => o.status === statusFilter);
  const filteredOrders =
    resolveFilteredOrders();

  const ready = listComplete && !isLoading && !hasLoadError;
  const columnRules = usePendingInvoiceColumnRules(filteredOrders, statusFilter, ready);
  const shownOrders = ready ? columnRules.filteredRows : filteredOrders;

  const getStatusBadge = (status: string) => (
    <StatusBadge
      status={status === "PENDING_VERIFICATION" ? "pending" : status}
      label={status === "PENDING_VERIFICATION" ? "Pending" : undefined}
      showIcon={false}
    />
  );

  const filters: { key: string; label: string; count: number }[] = [
    { key: "PENDING_VERIFIED", label: "Pending + Verified", count: pendingOrders.length + verifiedOrders.length },
    { key: "FINALIZED", label: "Finalized", count: finalizedOrders.length },
    { key: "ALL", label: "All", count: allOrders.length },
  ];
  return {
    navigate,
    formatDisplayDate,
    statusFilter,
    setStatusFilter,
    downloadExport,
    isAdmin,
    refetchPending,
    refetchVerified,
    refetchFinalized,
    deleteMutation,
    allOrders,
    isLoading,
    hasLoadError,
    filteredOrders: shownOrders,
    columnRules,
    listComplete,
    getStatusBadge,
    filters,
  };
}
