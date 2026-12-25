import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";

/** Linked-receipt status and current landed-cost adjustment notes above the offload lines. */
export function OffloadDetailReceiptNotes({ offload }: { offload: OffloadDetailData }) {
  const { t, tNode } = useModuleTranslation(offloadDetailCatalog);
  return (
    <>
      {offload.goldenCoastOffload && (
        <p className="text-sm text-muted-foreground">{t("offload-detail.goldenCoastGoods")}</p>
      )}
      {offload.linkedReceipt && (
        <p className="text-sm text-muted-foreground">
          {offload.optional
            ? offload.linkedReceiptHold
              ? t("offload-detail.linkedReceiptSuspended")
              : t("offload-detail.linkedReceipt")
            : offload.linkedReceiptCorrectionAvailable || offload.linkedReceiptHoldAvailable
              ? t("offload-detail.linkedGoodsReceipt")
              : t("offload-detail.linkedGoodsReceiptSuspend")}
        </p>
      )}
      {Number(offload.managementCostDelta ?? 0) !== 0 && (
        <p className="text-sm">
          {tNode("offload-detail.currentLandedCost", { managementCostDelta: offload.managementCostDelta })}
        </p>
      )}
    </>
  );
}
