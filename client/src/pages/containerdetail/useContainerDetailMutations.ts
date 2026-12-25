// Extracted from ./useContainerDetailModel.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { getErrorDetails } from "@shared/errorUtils";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { exportFileName } from "@/lib/exportFile";
import { containerExportItemRows } from "./containerExportItemRows";
import { exportContainerWithoutCost } from "./containerDetailExports";
import { useContainerDetailDataState } from "./useContainerDetailDataState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";
export const saleFormSchema = z.object({
  customerId: z.string().min(1, "Customer is required"),
  commission: z
    .string()
    .refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, "Commission must be non-negative"),
  commissionAccountId: z.string().optional(),
  saleDate: z.string().min(1, "Sale date is required"),
});

export function useContainerDetailMutations(
  idProp: { id?: string; forceErp?: boolean }["id"],
  forceErp: { id?: string; forceErp?: boolean }["forceErp"]
) {
  const { t } = useModuleTranslation(containersCatalog);
  const d = useContainerDetailDataState(idProp, forceErp);

  const handleExportContainer = async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    if (!navigator.onLine) {
      d.toast({
        title: t("containers.notAvailableOffline"),
        description: t("containers.exportsRequire"),
        variant: "destructive",
      });
      return;
    }
    try {
      const response = await fetch(`/api/containers/${d.containerId}/export`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Export failed");

      const rows = containerExportItemRows(data);

      const worksheet = utils.json_to_sheet(rows);
      const workbook = utils.book_new();
      utils.book_append_sheet(workbook, worksheet, "Container Items");
      await writeFile(workbook, exportFileName(`container ${data.container.containerNumber}`, "xlsx"));

      d.toast({ title: t("containers.exportSuccessful"), description: t("containers.containerData") });
    } catch (error) {
      d.toast({
        title: t("containers.exportFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
    }
  };

  const handleExportContainerNoCost = async () => {
    return await exportContainerWithoutCost({ toast: d.toast, containerId: d.containerId });
  };

  // Determine the back URL based on container status
  const backUrl =
    d.selectedCompany?.companyType === "properties"
      ? "/properties/containers"
      : d.containerData?.container?.status === "SOLD"
        ? "/sold-containers"
        : "/containers";

  const form = useForm<z.infer<typeof saleFormSchema>>({
    resolver: zodResolver(saleFormSchema),
    defaultValues: {
      customerId: "",
      commission: "0.00",
      commissionAccountId: "",
      saleDate: toIsoLocalDate(new Date()),
    },
  });

  // Delete PO mutation
  const deletePOMutation = useMutation({
    mutationFn: async (poId: number) => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      await apiRequest("DELETE", `/api/purchase-orders/${poId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/containers/${d.containerId}`] });
      void queryClient.invalidateQueries({ queryKey: ["/api/containers/active", d.selectedCompany?.id] });
      d.toast({ title: t("containers.purchaseOrderDeleted"), description: t("containers.purchaseOrder") });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      d.toast({
        title: t("containers.deletionFailed"),
        description: error.message || t("containers.failedDeletePurchase"),
        variant: "destructive",
      });
    },
  });

  // Delete Container mutation
  const deleteContainerMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      await apiRequest("DELETE", `/api/containers/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/containers/active", d.selectedCompany?.id] });
      d.toast({ title: t("containers.containerDeleted"), description: t("containers.containerAll") });
      d.setLocation(d.selectedCompany?.companyType === "properties" ? "/properties/containers" : "/containers");
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      d.toast({
        title: t("containers.deletionFailed"),
        description: error.message || t("containers.failedDelete"),
        variant: "destructive",
      });
    },
  });

  // Sync purchase voucher amounts (fixes $0 balance when items were imported after PO creation)
  const syncVoucherMutation = useMutation({
    mutationFn: async () => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/containers/${d.containerId}/sync-voucher`);
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [`/api/containers/${d.containerId}`] });
      d.toast({ title: t("containers.voucherSynced"), description: data.message || t("containers.purchaseVoucher") });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      d.toast({
        title: t("containers.syncFailed"),
        description: error.message || t("containers.failedSyncVoucher"),
        variant: "destructive",
      });
    },
  });
  return {
    d,
    handleExportContainer,
    handleExportContainerNoCost,
    backUrl,
    form,
    deletePOMutation,
    deleteContainerMutation,
    syncVoucherMutation,
  };
}
