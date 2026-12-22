// Extracted from ./FactoryLocationInventoryModel.tsx to keep that module under the source-size cap.
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { queryClient } from "@/lib/queryClient";
import type { Customer } from "./types";
import { buildActiveInventoryData } from "./activeInventory";
import { useFactoryLocationInventoryViewState } from "./useFactoryLocationInventoryViewState";
import { API } from "@/lib/api/endpoints";

export function useFactoryLocationInventoryStockData() {
  const factoryLocationInventoryViewState = useFactoryLocationInventoryViewState();
  const {
    selectedCompany,
    proformaMode,
    showZeroStock,
    hideZeroAvailable,
    finalizeOpen,
    inventoryData,
    inventoryLoading,
    bookInventoryData,
    bookInventoryLoading,
    bookInventoryError,
    availableInventoryData,
    catalogBaleProducts,
    ...passthrough
  } = factoryLocationInventoryViewState;

  const { data: catalogCategories = [] } = useQuery<Array<{ id: number; name: string }>>({
    queryKey: companyQueryKey(API.factory.categories.path, selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(API.factory.categories.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch categories");
      return res.json();
    },
    enabled: proformaMode || showZeroStock,
  });

  const activeInventoryData = useMemo(
    () =>
      buildActiveInventoryData({
        proformaMode,
        showZeroStock,
        hideZeroAvailable,
        availableInventoryData,
        inventoryData: proformaMode ? inventoryData : bookInventoryData,
        catalogBaleProducts,
        catalogCategories,
      }),
    [
      proformaMode,
      showZeroStock,
      hideZeroAvailable,
      availableInventoryData,
      inventoryData,
      bookInventoryData,
      catalogBaleProducts,
      catalogCategories,
    ]
  );

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id),
    enabled: finalizeOpen && Boolean(selectedCompany?.id),
  });
  return {
    ...passthrough,
    activeInventoryData,
    customers,
    finalizeOpen,
    hideZeroAvailable,
    inventoryData,
    proformaMode,
    showZeroStock,
    inventoryLoading: proformaMode ? inventoryLoading : bookInventoryLoading || inventoryLoading,
    bookInventoryError: !proformaMode && bookInventoryError,
  };
}

export function useFactoryLocationInventoryCreateCustomer({
  modeApiRequest,
  setNewCustomerName,
  setSelectedCustomerId,
  setShowCreateCustomer,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryStockData>>,
  "modeApiRequest" | "setNewCustomerName" | "setSelectedCustomerId" | "setShowCreateCustomer" | "toast"
>) {
  const createCustomerMutation = useRecordChangeMutation({
    mutationFn: async (data: { legalName: string }) => {
      return await modeApiRequest("POST", API.factory.customers.path, data);
    },
    onSuccess: (newCustomer: Response) => {
      toast({ title: "Customer created" });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      const newCustomerId = "id" in newCustomer ? newCustomer.id : undefined;
      setSelectedCustomerId(String(newCustomerId));
      setShowCreateCustomer(false);
      setNewCustomerName("");
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });
  return { createCustomerMutation };
}
