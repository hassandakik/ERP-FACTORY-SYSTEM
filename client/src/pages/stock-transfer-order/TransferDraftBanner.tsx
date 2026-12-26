import { Button } from "@/components/ui/button";
import { voidAsync } from "@/lib/voidAsync";
import { type Model } from "./StockTransferOrderView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

export function TransferDraftBanner({ model }: { model: Model }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { hasDraft, editVoucherId, editDataLoaded, discardDraft, restoreDraft } = model;
  if (!hasDraft) return null;
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-md border border-warning-soft-border bg-warning-soft px-4 py-2 text-sm"
      data-testid="banner-draft-restore"
    >
      <span className="text-warning-soft-foreground">{t("stock-transfer-order.youHaveAnUnsaved")}</span>
      <div className="flex gap-2 shrink-0">
        <Button size="sm" variant="outline" onClick={voidAsync(discardDraft)} data-testid="button-discard-draft">
          {t("stock-transfer-order.discard")}
        </Button>
        <Button
          size="sm"
          disabled={!!editVoucherId && !editDataLoaded}
          onClick={voidAsync(restoreDraft)}
          data-testid="button-restore-draft"
        >
          {t("stock-transfer-order.restoreDraft")}
        </Button>
      </div>
    </div>
  );
}
