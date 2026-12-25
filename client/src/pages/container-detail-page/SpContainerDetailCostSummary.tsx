import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./SpContainerDetailView.tsx
import type { SpContainerDetail } from "@/pages/containers/types";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

export function SpContainerDetailCostSummary({
  baseCostAfterDiscount,
  discountTotal,
  spc,
  chargesTotal,
  totalQty,
}: {
  baseCostAfterDiscount: number;
  discountTotal: number;
  spc: SpContainerDetail;
  chargesTotal: number;
  totalQty: number;
}) {
  const { t, tNode } = useModuleTranslation(containerDetailPageCatalog);
  const fmt2 = useDisplayUsdFormatter();
  return (
    <div className="rounded-lg border bg-card p-4 space-y-2 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t("container-detail-page.summary")}
      </p>
      <div className="flex justify-between">
        <span>{t("container-detail-page.itemsTotal")}</span>
        <span>{fmt2(baseCostAfterDiscount)}</span>
      </div>
      {discountTotal > 0 && (
        <div className="flex justify-between text-destructive-soft-foreground">
          <span>{tNode("container-detail-page.discount", { discountPct: spc.discountPct })}</span>
          <span>-{fmt2(discountTotal)}</span>
        </div>
      )}
      {chargesTotal !== 0 && (
        <div className="flex justify-between">
          <span>{t("container-detail-page.chargesTotal")}</span>
          <span>{fmt2(chargesTotal)}</span>
        </div>
      )}
      <div className="flex justify-between">
        <span>{t("container-detail-page.totalQty")}</span>
        <span>{formatNumber(totalQty, { maximumFractionDigits: 3 })}</span>
      </div>
      <div className="flex justify-between border-t pt-2 font-bold">
        <span>{t("container-detail-page.grandTotalRecorded")}</span>
        <span>{fmt2(spc.invoiceTotalUsd)}</span>
      </div>
    </div>
  );
}
