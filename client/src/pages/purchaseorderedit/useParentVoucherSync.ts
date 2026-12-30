import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { purchaseOrderPaths } from "@/lib/api/purchaseOrderPaths";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog, purchaseordereditText } from "@/i18n/catalog/purchaseorderedit";
import type { PurchaseOrder } from "./types";
/** Whether a parent voucher was found and what it now holds. */
const parentSyncMessage = (data: { found?: boolean; intercoTotal?: unknown; message?: string } | undefined) => ({
  title: data?.found
    ? purchaseordereditText("purchaseorderedit.parentJvSynced")
    : purchaseordereditText("purchaseorderedit.noParentJvFound"),
  description:
    data?.message ??
    (data?.found
      ? purchaseordereditText("purchaseorderedit.updatedTo", { intercoTotal: String(data?.intercoTotal) })
      : purchaseordereditText("purchaseorderedit.noIntercoParentVoucher")),
  variant: data?.found ? ("default" as const) : ("destructive" as const),
});

export function useParentVoucherSync(poId: number | null, po: PurchaseOrder | undefined) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  const syncParentJvMutation = useSaveAction({
    mutationFn: async () => {
      const response = await apiRequest("POST", purchaseOrderPaths.syncParentVoucher(poId), {});
      return response.json();
    },
    invalidate: [[purchaseOrderPaths.one(poId)], [API.vouchers.root.path], [API.daybook.root.path]],
    success: (data) => parentSyncMessage(data),
    onSaved: () => {
      if (po?.containerId) {
        void queryClient.invalidateQueries({ queryKey: [purchaseOrderPaths.container(po.containerId)] });
        void queryClient.invalidateQueries({ queryKey: [purchaseOrderPaths.containerSyncVoucher(po.containerId)] });
      }
    },
    errorTitle: t("purchaseorderedit.syncFailed"),
    errorFallback: t("purchaseorderedit.failedToSyncParent"),
  });
  return syncParentJvMutation;
}
