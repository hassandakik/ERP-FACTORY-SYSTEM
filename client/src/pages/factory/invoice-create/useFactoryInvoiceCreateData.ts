// Extracted from ./useFactoryInvoiceCreateState.ts
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useEffect, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import type { Customer, Location, OrderDetail, Proforma } from "./FactoryInvoiceCreateTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";
// The draft's own record (bales and charges): the list URL in the cache key would load every order.
async function fetchOrderDetail(orderId: number | null): Promise<OrderDetail> {
  const response = await fetch(`/api/factory/customer-orders/${orderId}`, { credentials: "include" });
  if (!response.ok)
    throw new Error(
      (await response.json().catch(() => ({}))).message || factorySalesText("factory-sales.failedToLoadOrder")
    );
  return response.json();
}

function useDraftOrderDetail(companyId: number | undefined, orderId: number | null) {
  const orderQueryKey = companyQueryKey(API.factory.customerOrders.path, companyId, orderId);
  const { data: orderDetail } = useQuery<OrderDetail>({
    queryKey: orderQueryKey,
    queryFn: () => fetchOrderDetail(orderId),
    enabled: Boolean(companyId) && !!orderId,
  });
  return { orderQueryKey, orderDetail };
}

export function useFactoryInvoiceCreateData() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const search = useSearch();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);

  // Read ?orderId= from URL so "Continue Editing" on a reverted draft resumes correctly
  // In wouter v3, useLocation() returns pathname only — query string comes from useSearch()
  const urlOrderId = (() => {
    const v = new URLSearchParams(search).get("orderId");
    return v ? parseInt(v) : null;
  })();

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [orderDate, setOrderDate] = useState(() => toIsoLocalDate(new Date()));
  const [chargeLedgerAccountId, setChargeLedgerAccountId] = useState<string>("");
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [orderId, setOrderId] = useState<number | null>(urlOrderId);
  const [scanCode, setScanCode] = useState("");
  const [scanFlash, setScanFlash] = useState<"success" | "error" | null>(null);
  const [showFinalizeDialog, setShowFinalizeDialog] = useState(false);
  const [chargeName, setChargeName] = useState("");
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeType, setChargeType] = useState("FREIGHT");
  const scannerRef = useRef<HTMLInputElement>(null);
  const lastCompanyRef = useRef(selectedCompany?.id);
  useEffect(() => {
    if (lastCompanyRef.current === selectedCompany?.id) return;
    const hadPreviousCompany = Boolean(lastCompanyRef.current);
    lastCompanyRef.current = selectedCompany?.id;
    // Initial company hydration must not discard ?orderId= deep links.
    if (!hadPreviousCompany) return;
    setSelectedCustomerId("");
    setChargeLedgerAccountId("");
    setSelectedLocationId("");
    setOrderId(null);
    setScanCode("");
    setShowFinalizeDialog(false);
    setChargeName("");
    setChargeAmount("");
    setScanFlash(null);
  }, [selectedCompany?.id]);

  const customerId = selectedCustomerId ? parseInt(selectedCustomerId) : null;

  const { orderQueryKey, orderDetail } = useDraftOrderDetail(selectedCompany?.id, orderId);

  // ── Sync state from loaded existing order (URL ?orderId=) ──────────────────
  useEffect(() => {
    if (!orderDetail) return;
    // Populate customer selector
    if (orderDetail.customerId && !selectedCustomerId) {
      setSelectedCustomerId(String(orderDetail.customerId));
    }
    // Populate date from the stored order date (NOT today)
    if (orderDetail.orderDate) {
      setOrderDate(orderDetail.orderDate.substring(0, 10));
    }
  }, [orderDetail, selectedCustomerId]);

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: companyQueryKey(API.locations.list.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const { data: ledgerAccounts = [] } = useQuery<{ id: number; name: string; code: string }[]>({
    queryKey: companyQueryKey(API.ledgerAccounts.pickerWithHidden.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: proformaSummaries = [] } = useQuery<Array<Omit<Proforma, "lines"> & { lineCount: number }>>({
    queryKey: companyQueryKey(
      `/api/factory/customer-proformas?customerId=${customerId}&profile=summary`,
      selectedCompany?.id
    ),
    enabled: Boolean(selectedCompany?.id) && !!customerId,
  });

  const activeProformaSummary = proformaSummaries.find((proforma) => proforma.isActive) || null;
  const { data: activeProforma = null } = useQuery<Proforma>({
    queryKey: companyQueryKey("/api/factory/customer-proformas/detail", selectedCompany?.id, activeProformaSummary?.id),
    queryFn: createQueryFn({ activeProformaSummary, t }),
    enabled: Boolean(selectedCompany?.id) && !!activeProformaSummary?.id,
  });

  const createOrderMutation = useMutation({
    mutationFn: async (data: { companyId: number; customerId: number; orderDate: string; proformaIdUsed: number }) => {
      const res = await modeApiRequest("POST", API.factory.customerOrders.path, data);
      return await res.json();
    },
    onSuccess: (data) => {
      setOrderId(data.id);
      toast({ title: t("factory-sales.draftOrderCreated"), description: t("factory-sales.youCanNowStart") });
      setTimeout(() => scannerRef.current?.focus(), 100);
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });

  const addBaleMutation = useMutation({
    mutationFn: async (data: { scanCode: string; locationId: number }) => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/bales`, data);
      return await res.json();
    },
    onSuccess: () => {
      setScanFlash("success");
      setTimeout(() => setScanFlash(null), 500);
      void queryClient.invalidateQueries({ queryKey: orderQueryKey });
      setScanCode("");
      scannerRef.current?.focus();
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      setScanFlash("error");
      setTimeout(() => setScanFlash(null), 500);
      setScanCode("");
      scannerRef.current?.focus();
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("factory-sales.scanError"), description: error.message, variant: "destructive" });
    },
  });

  const removeBaleMutation = useMutation({
    mutationFn: async (baleId: number) => {
      await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}/bales/${baleId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orderQueryKey });
      toast({ title: t("factory-sales.baleRemoved") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.removeFailed") }),
  });

  const addChargeMutation = useMutation({
    mutationFn: async (data: { name: string; amount: number; chargeType: string; ledgerAccountId?: number }) => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/charges`, data);
      return await res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: orderQueryKey });
      setChargeName("");
      setChargeAmount("");
      setChargeLedgerAccountId("");
      if (data?.warning) {
        toast({ title: t("factory-sales.chargeAddedLedgerEntry"), description: data.warning, variant: "destructive" });
      } else {
        toast({ title: t("factory-sales.chargeAdded") });
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });

  const removeChargeMutation = useMutation({
    mutationFn: async (chargeId: number) => {
      await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}/charges/${chargeId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orderQueryKey });
      toast({ title: t("factory-sales.chargeRemoved") });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.deleteFailed") }),
  });
  return {
    toast,
    selectedCompany,
    navigate,
    modeApiRequest,
    selectedCustomerId,
    setSelectedCustomerId,
    orderDate,
    setOrderDate,
    chargeLedgerAccountId,
    setChargeLedgerAccountId,
    selectedLocationId,
    setSelectedLocationId,
    orderId,
    setOrderId,
    scanCode,
    setScanCode,
    scanFlash,
    showFinalizeDialog,
    setShowFinalizeDialog,
    chargeName,
    setChargeName,
    chargeAmount,
    setChargeAmount,
    chargeType,
    setChargeType,
    scannerRef,
    customerId,
    orderDetail,
    customers,
    locations,
    ledgerAccounts,
    proformaSummaries,
    activeProforma,
    createOrderMutation,
    addBaleMutation,
    removeBaleMutation,
    addChargeMutation,
    removeChargeMutation,
  };
}

function createQueryFn({
  activeProformaSummary,
  t,
}: {
  activeProformaSummary: (Omit<Proforma, "lines"> & { lineCount: number }) | null;
  t: typeof factorySalesText;
}) {
  return async () => {
    const response = await fetch(`/api/factory/customer-proformas/${activeProformaSummary?.id}`, {
      credentials: "include",
    });
    if (!response.ok) throw new Error(t("factory-sales.failedToLoadProforma"));
    return response.json();
  };
}
