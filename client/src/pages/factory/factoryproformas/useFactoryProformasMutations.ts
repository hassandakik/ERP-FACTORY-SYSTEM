import { interfaceLocale } from "@/lib/format/formatSettings";
import type { RequestDelegate } from "@/lib/factoryApiHelpers";
// Extracted from ./useFactoryProformasModel.ts to keep that module under the source-size cap.
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { keyStartsWith, queryClient } from "@/lib/queryClient";
import { useFactoryProformasDataModel } from "./useFactoryProformasDataModel";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFactoryProformasMutations({
  customerId,
  inlineQtyValue,
  invalidateCustomerProformas,
  modeApiRequest,
  setAddLineProformaId,
  setCatalogSearch,
  setCatalogSelectedItem,
  setDestinationProforma,
  setDestinationValue,
  setEditingLine,
  setInlineQtyLineId,
  setIsAddLineOpen,
  setNewLine,
  setRenameValue,
  setRenamingProforma,
  setTransferProforma,
  setTransferTargetCustomerId,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryProformasDataModel>>,
  | "customerId"
  | "inlineQtyValue"
  | "invalidateCustomerProformas"
  | "modeApiRequest"
  | "setAddLineProformaId"
  | "setCatalogSearch"
  | "setCatalogSelectedItem"
  | "setDestinationProforma"
  | "setDestinationValue"
  | "setEditingLine"
  | "setInlineQtyLineId"
  | "setIsAddLineOpen"
  | "setNewLine"
  | "setRenameValue"
  | "setRenamingProforma"
  | "setTransferProforma"
  | "setTransferTargetCustomerId"
  | "toast"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const toggleActiveMutation = useRecordChangeMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      return await modeApiRequest("PUT", `/api/factory/customer-proformas/${id}`, { isActive });
    },
    onSuccess: (_, vars) => {
      toast({ title: vars.isActive ? t("factory-sales.proformaActivated") : t("factory-sales.proformaDeactivated") });
      void invalidateCustomerProformas();
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      const msg = error.message || "";
      const isStockError = msg.includes("insufficient") || msg.includes("free stock") || msg.includes("needs");
      toast({
        title: isStockError ? t("factory-sales.cannotActivateInsufficientStoc") : t("factory-sales.error"),
        description: isStockError ? t("factory-sales.oneOrMoreArticles") : msg.slice(0, 200),
        variant: "destructive",
      });
    },
  });

  const deleteProformaMutation = useRecordChangeMutation({
    mutationFn: async (id: number) => {
      return await modeApiRequest("DELETE", `/api/factory/customer-proformas/${id}`);
    },
    onSuccess: () => {
      toast({ title: t("factory-sales.deleted"), description: t("factory-sales.proformaDeleted") });
      void invalidateCustomerProformas();
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.deleteFailed") }),
  });

  // Header-only update: linking an older proforma must never save/reprice its lines.
  const assignDestinationMutation = useRecordChangeMutation({
    mutationFn: async ({ id, destination }: { id: number; destination: string }) => {
      const response = await modeApiRequest("PUT", `/api/factory/customer-proformas/${id}`, { destination });
      return response.json();
    },
    onSuccess: () => {
      void invalidateCustomerProformas();
      toast({
        title: t("factory-sales.destinationLinked"),
        description: t("factory-sales.onlyTheProformaDestination"),
      });
      setDestinationProforma(null);
      setDestinationValue("");
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.failedToAssignDestination") }),
  });

  const renameProformaMutation = useRecordChangeMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      return await modeApiRequest("PUT", `/api/factory/customer-proformas/${id}`, { name });
    },
    onSuccess: () => {
      toast({ title: t("factory-sales.renamed"), description: t("factory-sales.proformaRenamedSuccessfully") });
      void invalidateCustomerProformas();
      setRenamingProforma(null);
      setRenameValue("");
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.renameFailed") }),
  });

  const transferProformaMutation = useRecordChangeMutation({
    mutationFn: async ({ id, targetCustomerId }: { id: number; targetCustomerId: number }) => {
      const res = await modeApiRequest("PATCH", `/api/factory/customer-proformas/${id}/transfer`, {
        targetCustomerId,
      });
      return (await res.json()) as { targetCustomerName?: string };
    },
    onSuccess: (data: { targetCustomerName?: string }) => {
      toast({
        title: t("factory-sales.proformaTransferred"),
        description: t("factory-sales.proformaMovedTo", { targetCustomerName: String(data.targetCustomerName) }),
      });
      void invalidateCustomerProformas();
      // Both the source and destination customer may have new balances.
      // Refresh the list and any open statement immediately in this tab.
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customers.path) });
      setTransferProforma(null);
      setTransferTargetCustomerId("");
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.transferFailed") }),
  });

  const addLineMutation = useRecordChangeMutation({
    mutationFn: createAddLineRequest({ modeApiRequest }),
    onSuccess: () => {
      toast({ title: t("factory-sales.added"), description: t("factory-sales.lineAdded") });
      void invalidateCustomerProformas();
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/customer-price-lists/${customerId}`, customerId] });
      setIsAddLineOpen(false);
      setAddLineProformaId(null);
      setNewLine({ articleCode: "", productName: "", quantity: "", pricePerBale: "" });
      setCatalogSelectedItem(null);
      setCatalogSearch("");
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });

  const editLineMutation = useRecordChangeMutation({
    mutationFn: async (data: {
      id: number;
      pricePerBale: string;
      productName: string;
      quantity: string;
      weightPerBaleKg: string;
    }) => {
      return await modeApiRequest("PUT", `/api/factory/customer-proforma-lines/${data.id}`, {
        pricePerBale: data.pricePerBale,
        productName: data.productName,
        quantity: data.quantity,
        weightPerBaleKg: data.weightPerBaleKg !== "" ? data.weightPerBaleKg : undefined,
      });
    },
    onSuccess: () => {
      toast({ title: t("factory-sales.updated"), description: t("factory-sales.lineUpdated") });
      void invalidateCustomerProformas();
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/customer-price-lists/${customerId}`, customerId] });
      setEditingLine(null);
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.updateFailed") }),
  });

  const deleteLineMutation = useRecordChangeMutation({
    mutationFn: async (id: number) => {
      return await modeApiRequest("DELETE", `/api/factory/customer-proforma-lines/${id}`);
    },
    onSuccess: () => {
      toast({ title: t("factory-sales.deleted"), description: t("factory-sales.lineDeleted") });
      void invalidateCustomerProformas();
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.deleteFailed") }),
  });

  const inlineQtyMutation = useRecordChangeMutation({
    mutationFn: async ({ id, quantity }: { id: number; quantity: number }) => {
      await modeApiRequest("PUT", `/api/factory/customer-proforma-lines/${id}`, { quantity });
    },
    onSuccess: () => {
      void invalidateCustomerProformas();
      setInlineQtyLineId(null);
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("factory-sales.updateFailed"), description: error.message, variant: "destructive" });
      setInlineQtyLineId(null);
    },
  });

  const commitInlineQty = (lineId: number) => {
    const qty = parseInt(inlineQtyValue);
    if (!isNaN(qty) && qty >= 1) {
      inlineQtyMutation.mutate({ id: lineId, quantity: qty });
    } else {
      setInlineQtyLineId(null);
    }
  };

  const formatProformaDate = (createdAt: string | null, updatedAt: string | null): { label: string; value: string } => {
    const created = createdAt ? new Date(createdAt) : null;
    const updated = updatedAt ? new Date(updatedAt) : null;
    const fmt = (d: Date) =>
      d.toLocaleDateString(interfaceLocale(), { day: "numeric", month: "short", year: "numeric" });
    if (updated && created && updated.getTime() - created.getTime() > 60_000) {
      return { label: t("factory-sales.edited"), value: fmt(updated) };
    }
    if (created) {
      return { label: t("factory-sales.created"), value: fmt(created) };
    }
    return { label: "", value: "" };
  };
  return {
    addLineMutation,
    assignDestinationMutation,
    commitInlineQty,
    deleteLineMutation,
    deleteProformaMutation,
    editLineMutation,
    formatProformaDate,
    inlineQtyMutation,
    renameProformaMutation,
    toggleActiveMutation,
    transferProformaMutation,
  };
}

function createAddLineRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async (data: {
    proformaId: number;
    articleCode: string;
    productName: string;
    quantity: number;
    pricePerBale: string;
  }) => {
    return await modeApiRequest("POST", "/api/factory/customer-proforma-lines", data);
  };
}
