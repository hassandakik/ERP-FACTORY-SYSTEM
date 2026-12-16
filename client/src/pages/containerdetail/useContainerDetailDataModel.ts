// Extracted from ./useContainerDetailModel.tsx: container queries, mutations and dialog state.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useContainerDetailDataState } from "./useContainerDetailDataState";
import { zodResolver } from "@/lib/form-resolver";
import { emptyFreightCharge, freightChargeSchema } from "./components/ContainerDetailFreightDialog";
import { API } from "@/lib/api/endpoints";

export type PaymentFormValues = { paymentDate: string; amount: string; method: string; reference: string };

export function useContainerDetailDataModel({
  idProp,
  forceErp,
}: {
  idProp: { id?: string; forceErp?: boolean }["id"];
  forceErp: { id?: string; forceErp?: boolean }["forceErp"];
}) {
  const dataState = useContainerDetailDataState(idProp, forceErp);
  const {
    formatDisplayDate,
    containerId,
    showOffloadDialog,
    setShowOffloadDialog,
    showSellDialog,
    setShowSellDialog,
    pendingDelete,
    setPendingDelete,
    toast,
    recordChanges,
    setLocation,
    selectedCompany,
    formatAmount,
    isSupplierPartner,
    handlePrint,
    isDeveloper,
    containerData,
    isLoading,
    containerError,
    retryContainer,
    spContainerData,
    spDetailLoading,
    showSpOffloadDialog,
    setShowSpOffloadDialog,
    suppliers,
    customers,
    incomeAccounts,
    containerSale,
    docsData,
    showUploadDialog,
    setShowUploadDialog,
    showFreightDialog,
    setShowFreightDialog,
    showPaymentDialog,
    setShowPaymentDialog,
    uploadDocTypeId,
    setUploadDocTypeId,
    uploadFile,
    setUploadFile,
    fileInputRef,
    showPriceImportDialog,
    setShowPriceImportDialog,
    priceImportPreview,
    setPriceImportPreview,
    priceImportParsing,
    priceImportError,
    setPriceImportError,
    priceImportFileRef,
    pricePreviewMutation,
    priceApplyMutation,
    handlePriceImportFile,
    uploadDocMutation,
  } = dataState;

  type FreightFormValues = {
    vendorName: string;
    freightAmount: string;
    currency: string;
    dueDate: string;
    notes: string;
  };

  const freightForm = useForm<FreightFormValues>({
    resolver: zodResolver(freightChargeSchema),
    mode: "onTouched",
    defaultValues: emptyFreightCharge(),
  });

  const addFreightMutation = useMutation({
    mutationFn: async (data: FreightFormValues) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/factory/containers/${containerId}/freight`, data);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path, containerId, "freight"] });
      setShowFreightDialog(false);
      freightForm.reset();
      toast({ title: "Freight charge added" });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: "Failed", description: e.message, variant: "destructive" });
    },
  });

  return {
    formatDisplayDate,
    containerId,
    showOffloadDialog,
    setShowOffloadDialog,
    showSellDialog,
    setShowSellDialog,
    pendingDelete,
    setPendingDelete,
    toast,
    recordChanges,
    setLocation,
    selectedCompany,
    formatAmount,
    isSupplierPartner,
    handlePrint,
    isDeveloper,
    containerData,
    isLoading,
    containerError,
    retryContainer,
    spContainerData,
    spDetailLoading,
    showSpOffloadDialog,
    setShowSpOffloadDialog,
    suppliers,
    customers,
    incomeAccounts,
    containerSale,
    docsData,
    showUploadDialog,
    setShowUploadDialog,
    showFreightDialog,
    setShowFreightDialog,
    showPaymentDialog,
    setShowPaymentDialog,
    uploadDocTypeId,
    setUploadDocTypeId,
    uploadFile,
    setUploadFile,
    fileInputRef,
    showPriceImportDialog,
    setShowPriceImportDialog,
    priceImportPreview,
    setPriceImportPreview,
    priceImportParsing,
    priceImportError,
    setPriceImportError,
    priceImportFileRef,
    pricePreviewMutation,
    priceApplyMutation,
    handlePriceImportFile,
    uploadDocMutation,
    freightForm,
    addFreightMutation,
  };
}
