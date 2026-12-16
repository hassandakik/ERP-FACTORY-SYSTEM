// Extracted from ./FactoryInvoiceCreate.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { invalidateCustomerBalances, keyStartsWith, queryClient } from "@/lib/queryClient";
import { useCallback, useEffect } from "react";
import type { OrderBale } from "./FactoryInvoiceCreateTypes";
import { useFactoryInvoiceCreateData } from "./useFactoryInvoiceCreateData";
import { API } from "@/lib/api/endpoints";

export function useFactoryInvoiceCreateState() {
  const factoryInvoiceCreateData = useFactoryInvoiceCreateData();
  const {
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
  } = factoryInvoiceCreateData;

  const relinkVouchersMutation = useMutation({
    mutationFn: async () => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/charges/relink-vouchers`, {});
      return await res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      toast({ title: data.linked > 0 ? "Ledger entries created" : "Nothing to relink", description: data.message });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Linking failed", description: error.message, variant: "destructive" });
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: async () => {
      await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/finalize`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      invalidateCustomerBalances(customerId ?? undefined);
      toast({ title: "Invoice finalized", description: "Invoice has been created successfully" });
      setShowFinalizeDialog(false);
      navigate(`/factory/sales/invoices/${orderId}`);
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      setShowFinalizeDialog(false);
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Finalize failed", description: error.message, variant: "destructive" });
    },
  });

  // PATCH the orderDate on the server when the user edits it for an existing order
  const updateDateMutation = useMutation({
    mutationFn: async (newDate: string) => {
      const res = await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/date`, { orderDate: newDate });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Failed to update date");
      }
      return res.json();
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Error updating date", description: error.message, variant: "destructive" });
    },
  });

  const handleDateChange = useCallback(
    (newDate: string) => {
      setOrderDate(newDate);
      if (orderId && newDate) {
        updateDateMutation.mutate(newDate);
      }
    },
    [orderId, updateDateMutation, setOrderDate]
  );

  const repriceMutation = useMutation({
    mutationFn: async () => {
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/reprice`);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Failed to apply prices");
      }
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      toast({ title: "Prices updated", description: `Applied current prices to ${data.repriced} bale(s)` });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    },
  });

  const handleCustomerChange = useCallback(
    (value: string) => {
      setSelectedCustomerId(value);
      setOrderId(null);
    },
    [setSelectedCustomerId, setOrderId]
  );

  useEffect(() => {
    if (customerId && selectedCompany?.id && activeProforma && orderDate && !orderId) {
      createOrderMutation.mutate({
        companyId: selectedCompany.id,
        customerId,
        orderDate,
        proformaIdUsed: activeProforma.id,
      });
    }
  }, [activeProforma, createOrderMutation, customerId, orderDate, orderId, selectedCompany]);

  const handleScan = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== "Enter" || !scanCode.trim() || !orderId || !selectedLocationId) return;
      e.preventDefault();
      addBaleMutation.mutate({ scanCode: scanCode.trim(), locationId: parseInt(selectedLocationId) });
    },
    [scanCode, orderId, selectedLocationId, addBaleMutation]
  );

  const handleAddCharge = useCallback(() => {
    if (!chargeAmount || !orderId) return;
    const name = chargeType === "FREIGHT" ? "Freight" : chargeName.trim();
    if (!name) return;
    addChargeMutation.mutate({
      name,
      amount: parseFloat(chargeAmount),
      chargeType,
      ...(chargeLedgerAccountId ? { ledgerAccountId: parseInt(chargeLedgerAccountId) } : {}),
    });
  }, [chargeAmount, chargeName, chargeType, chargeLedgerAccountId, orderId, addChargeMutation]);

  const bales = orderDetail?.bales || [];
  const charges = orderDetail?.charges || [];

  const groupedBales = bales.reduce<
    Record<
      string,
      {
        articleCode: string;
        productName: string;
        bales: OrderBale[];
        totalWeight: number;
        totalPrice: number;
        pricePerBale: number;
      }
    >
  >((acc, bale) => {
    const key = bale.articleCode;
    if (!acc[key]) {
      acc[key] = {
        articleCode: bale.articleCode,
        productName: bale.productName,
        bales: [],
        totalWeight: 0,
        totalPrice: 0,
        pricePerBale: parseFloat(bale.pricePerBale || "0"),
      };
    }
    acc[key].bales.push(bale);
    acc[key].totalWeight += parseFloat(bale.weight || "0");
    acc[key].totalPrice += parseFloat(bale.totalPrice || "0");
    return acc;
  }, {});

  const subtotal = bales.reduce((sum, b) => sum + parseFloat(b.totalPrice || "0"), 0);
  const freightCharges = charges
    .filter((c) => c.chargeType === "FREIGHT")
    .reduce((sum, c) => sum + parseFloat(c.amount || "0"), 0);
  const otherCharges = charges
    .filter((c) => c.chargeType !== "FREIGHT")
    .reduce((sum, c) => sum + parseFloat(c.amount || "0"), 0);
  const grandTotal = subtotal + freightCharges + otherCharges;

  const scanInputClass =
    scanFlash === "success"
      ? "ring-2 ring-green-500 bg-success-soft transition-all"
      : scanFlash === "error"
        ? "ring-2 ring-red-500 bg-destructive-soft transition-all"
        : "";
  return {
    activeProforma,
    addBaleMutation,
    addChargeMutation,
    bales,
    chargeAmount,
    chargeLedgerAccountId,
    chargeName,
    chargeType,
    charges,
    customerId,
    customers,
    finalizeMutation,
    freightCharges,
    grandTotal,
    groupedBales,
    handleAddCharge,
    handleCustomerChange,
    handleDateChange,
    handleScan,
    ledgerAccounts,
    locations,
    orderDate,
    orderDetail,
    orderId,
    otherCharges,
    proformaSummaries,
    relinkVouchersMutation,
    removeBaleMutation,
    removeChargeMutation,
    repriceMutation,
    scanCode,
    scanInputClass,
    scannerRef,
    selectedCustomerId,
    selectedLocationId,
    setChargeAmount,
    setChargeLedgerAccountId,
    setChargeName,
    setChargeType,
    setScanCode,
    setSelectedLocationId,
    setShowFinalizeDialog,
    showFinalizeDialog,
    subtotal,
  };
}
