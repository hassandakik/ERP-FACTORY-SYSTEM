import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

import { sumLinkedAmounts } from "@shared/linkedPurchaseOrderAmounts";
import { useContainerDetailMutations, saleFormSchema } from "./useContainerDetailMutations";

/** Row returned by the container price-import preview endpoint. */
export interface ContainerPriceImportPreviewRow {
  barcode: string;
  itemName: string | null;
  lineItemIds?: number[];
  status: "invalid" | "invalid_price" | "not_found" | "not_in_container" | "no_change" | "will_update";
  currentRate: number | null;
  newRate: number | null;
}

type SaleFormValues = z.infer<typeof saleFormSchema>;
type ContainerDetailData = ReturnType<typeof useContainerDetailMutations>["d"]["containerData"];
type LinkedContainerTrade = NonNullable<NonNullable<ContainerDetailData>["linkedTrade"]>;

function linkedSaleTotals(received: NonNullable<LinkedContainerTrade["received"]>, commission: string) {
  const containerCost = sumLinkedAmounts([received.landedCost ?? "0", received.localChargeTotal ?? "0"]);
  const totalAmount = containerCost === null ? null : sumLinkedAmounts([containerCost, commission || "0"]);
  if (containerCost === null || totalAmount === null) throw new Error("Enter exact USD cents");
  return { containerCost, totalAmount };
}

function linkedContainerSalePayload(
  linked: LinkedContainerTrade,
  containerId: string | undefined,
  data: SaleFormValues
) {
  if (!linked.destinationView || !linked.received || !linked.saleAvailable)
    throw new Error("Verified receiving company sale required");
  const { containerCost, totalAmount } = linkedSaleTotals(linked.received, data.commission);
  return {
    containerId: Number(containerId),
    customerId: Number(data.customerId),
    saleDate: data.saleDate,
    containerCost,
    commission: data.commission || "0",
    commissionAccountId: data.commissionAccountId ? Number(data.commissionAccountId) : undefined,
    totalAmount,
    currency: "USD",
    linkedTrade: { tradeId: linked.id, expectedVersion: linked.version, receiptId: linked.received.id },
  };
}

function containerSalePayload(
  containerData: ContainerDetailData,
  containerId: string | undefined,
  data: SaleFormValues
) {
  const containerCost = parseFloat(containerData?.container.grandTotal || "0");
  const commission = parseFloat(data.commission);
  const totalAmount = containerCost + commission;
  return {
    containerId: parseInt(containerId ?? ""),
    customerId: parseInt(data.customerId),
    saleDate: data.saleDate,
    containerCost: containerCost.toString(),
    commission: data.commission,
    commissionAccountId: data.commissionAccountId ? parseInt(data.commissionAccountId) : undefined,
    totalAmount: totalAmount.toString(),
  };
}

export function useContainerDetailModel({ id: idProp, forceErp }: { id?: string; forceErp?: boolean }) {
  const mutations = useContainerDetailMutations(idProp, forceErp);
  const {
    d,
    paymentForm,
    addPaymentMutation,
    handleExportContainer,
    handleExportContainerNoCost,
    backUrl,
    form,
    deletePOMutation,
    deleteContainerMutation,
    syncVoucherMutation,
  } = mutations;

  // Reverse Offload mutation
  const reverseOffloadMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      await apiRequest("POST", `/api/containers/${id}/reverse-offload`, {});
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/containers/${d.containerId}`] });
      void queryClient.invalidateQueries({ queryKey: ["/api/containers/active", d.selectedCompany?.id] });
      d.toast({
        title: "Offload Reversed",
        description: "Container status restored to IN_TRANSIT",
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      d.toast({
        title: "Reverse Failed",
        description: error.message || "Failed to reverse offload",
        variant: "destructive",
      });
    },
  });

  // Sell Container mutation
  const sellContainerMutation = useMutation({
    mutationFn: async (data: z.infer<typeof saleFormSchema>) => {
      const linked = d.containerData?.linkedTrade;
      if (linked) {
        await apiRequest("POST", API.containerSales.root.path, linkedContainerSalePayload(linked, d.containerId, data));
        return;
      }
      await apiRequest("POST", "/api/container-sales", containerSalePayload(d.containerData, d.containerId, data));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/container-sales", d.selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: [`/api/containers/${d.containerId}`] });
      void queryClient.invalidateQueries({ queryKey: ["/api/containers/active", d.selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: ["/api/containers/sold", d.selectedCompany?.id] });
      d.toast({
        title: "Container Sold",
        description: "Container sale has been recorded successfully",
      });
      d.setShowSellDialog(false);
      form.reset();
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      d.toast({
        title: "Sale Failed",
        description: error.message || "Failed to record container sale",
        variant: "destructive",
      });
    },
  });

  const handleDeletePO = async (poId: number, _poNumber: string) => {
    d.setPendingDelete(() => () => deletePOMutation.mutate(poId));
  };

  const handleDeleteContainer = async () => {
    d.setPendingDelete(() => () => deleteContainerMutation.mutate(parseInt(d.containerId ?? "")));
  };

  const handleSellSubmit = async (data: z.infer<typeof saleFormSchema>) => {
    sellContainerMutation.mutate(data);
  };

  const saleCustomer = d.customers.find((c) => c.id === d.containerSale?.customerId);

  return {
    formatDisplayDate: d.formatDisplayDate,
    containerId: d.containerId,
    showOffloadDialog: d.showOffloadDialog,
    setShowOffloadDialog: d.setShowOffloadDialog,
    showSellDialog: d.showSellDialog,
    setShowSellDialog: d.setShowSellDialog,
    pendingDelete: d.pendingDelete,
    setPendingDelete: d.setPendingDelete,
    setLocation: d.setLocation,
    formatAmount: d.formatAmount,
    isSupplierPartner: d.isSupplierPartner,
    isDeveloper: d.isDeveloper,
    containerData: d.containerData,
    isLoading: d.isLoading,
    containerError: d.containerError,
    retryContainer: d.retryContainer,
    spContainerData: d.spContainerData,
    spDetailLoading: d.spDetailLoading,
    showSpOffloadDialog: d.showSpOffloadDialog,
    setShowSpOffloadDialog: d.setShowSpOffloadDialog,
    suppliers: d.suppliers,
    customers: d.customers,
    incomeAccounts: d.incomeAccounts,
    containerSale: d.containerSale,
    docsData: d.docsData,
    showUploadDialog: d.showUploadDialog,
    setShowUploadDialog: d.setShowUploadDialog,
    showFreightDialog: d.showFreightDialog,
    setShowFreightDialog: d.setShowFreightDialog,
    showPaymentDialog: d.showPaymentDialog,
    setShowPaymentDialog: d.setShowPaymentDialog,
    uploadDocTypeId: d.uploadDocTypeId,
    setUploadDocTypeId: d.setUploadDocTypeId,
    uploadFile: d.uploadFile,
    setUploadFile: d.setUploadFile,
    fileInputRef: d.fileInputRef,
    showPriceImportDialog: d.showPriceImportDialog,
    setShowPriceImportDialog: d.setShowPriceImportDialog,
    priceImportPreview: d.priceImportPreview,
    setPriceImportPreview: d.setPriceImportPreview,
    priceImportParsing: d.priceImportParsing,
    priceImportError: d.priceImportError,
    setPriceImportError: d.setPriceImportError,
    priceImportFileRef: d.priceImportFileRef,
    pricePreviewMutation: d.pricePreviewMutation,
    priceApplyMutation: d.priceApplyMutation,
    handlePriceImportFile: d.handlePriceImportFile,
    uploadDocMutation: d.uploadDocMutation,
    freightForm: d.freightForm,
    addFreightMutation: d.addFreightMutation,
    paymentForm,
    addPaymentMutation,
    handleExportContainer,
    handleExportContainerNoCost,
    backUrl,
    form,
    deletePOMutation,
    deleteContainerMutation,
    syncVoucherMutation,
    reverseOffloadMutation,
    sellContainerMutation,
    handleDeletePO,
    handleDeleteContainer,
    handleSellSubmit,
    handlePrint: d.handlePrint,
    saleCustomer,
    canChangeExistingRecords: d.recordChanges.allowed,
    canCreate: d.recordChanges.canCreate,
  } as const;
}
