import { formatNumber } from "@/lib/formatNumber";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { useOffloadDialogModel } from "./OffloadDialogModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog } from "@/i18n/catalog/offload";

export function OffloadCalculationSummary({
  m,
  totalBales,
}: {
  m: Pick<
    ReturnType<typeof useOffloadDialogModel>,
    "manualCharges" | "poChargesTotal" | "totalCharges" | "additionalCostPerBale"
  >;
  totalBales: number;
}) {
  const { t } = useModuleTranslation(offloadCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  if (!(m.totalCharges > 0 || totalBales > 0)) return null;
  return (
    <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("offload.summary")}</p>
      <div className="space-y-1.5 text-sm">
        {m.manualCharges > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t("offload.manualCharges")}</span>
            <span className="font-medium tabular-nums">{formatDisplayUsd(m.manualCharges, 0, 2)}</span>
          </div>
        )}
        {m.poChargesTotal > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t("offload.poChargesFreightDocs")}</span>
            <span className="font-medium tabular-nums">{formatDisplayUsd(m.poChargesTotal, 0, 2)}</span>
          </div>
        )}
        <div className="flex justify-between font-semibold border-t pt-2 mt-1">
          <span>{t("offload.totalCharges")}</span>
          <span className="tabular-nums" data-testid="text-total-charges">
            {formatDisplayUsd(m.totalCharges, 0, 2)}
          </span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>{t("offload.totalBales")}</span>
          <span className="tabular-nums" data-testid="text-total-bales">
            {formatNumber(totalBales)}
          </span>
        </div>
        <div className="flex justify-between font-semibold border-t pt-2 mt-1">
          <span>{t("offload.costAddedPerBale")}</span>
          <span className="tabular-nums" data-testid="text-cost-per-bale">
            {formatDisplayUsd(m.additionalCostPerBale, 0, 2)}
          </span>
        </div>
      </div>
    </div>
  );
}
