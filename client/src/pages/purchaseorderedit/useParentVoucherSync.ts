import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { PURCHASE_ORDER_PATHS } from "@/lib/api/purchaseOrderPaths";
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
      const response = await apiRequest("POST", PURCHASE_ORDER_PATHS.syncParentVoucher(poId), {});
      return response.json();
    },
    invalidate: [[PURCHASE_ORDER_PATHS.order(poId)], [API.vouchers.root.path], [API.daybook.root.path]],
    success: (data) => parentSyncMessage(data),
    onSaved: () => {
      if (po?.containerId) {
        void queryClient.invalidateQueries({ queryKey: [PURCHASE_ORDER_PATHS.container(po.containerId)] });
        void queryClient.invalidateQueries({ queryKey: [PURCHASE_ORDER_PATHS.containerSyncVoucher(po.containerId)] });
      }
    },
    errorTitle: t("purchaseorderedit.syncFailed"),
    errorFallback: t("purchaseorderedit.failedToSyncParent"),
  });
  return syncParentJvMutation;
}
