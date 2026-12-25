// Extracted from ./BatchDetail.tsx
import { Boxes } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import { Progress } from "@/components/ui/progress";
import { formatNumber } from "@/lib/formatNumber";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { useBatchDetailState } from "./useBatchDetailState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { batchDetailCatalog } from "@/i18n/catalog/batch-detail";

export function BatchDetailInfoCard({
  batch,
  formatDisplayDate,
  totalWeight,
  usedWeight,
  remainingWeight,
  costPerKg,
  usagePercent,
}: {
  batch: NonNullable<ReturnType<typeof useBatchDetailState>["batch"]>;
  formatDisplayDate: (date: Date | string) => string;
  totalWeight: number;
  usedWeight: number;
  remainingWeight: number;
  costPerKg: number;
  usagePercent: number;
}) {
  const { t, tNode } = useModuleTranslation(batchDetailCatalog);
  const displayAmount = useDisplayUsdFormatter();
  const costPerKgText = (value: number | string) => displayAmount(value, 4);
  return (
    <Card data-testid="card-batch-info">
      <CardHeader>
        <BatchNameSection batch={batch} formatDisplayDate={formatDisplayDate} />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-muted-foreground">{t("batch-detail.totalWeightText")}</p>
            <p className="text-lg font-mono font-semibold" data-testid="text-total-weight">
              {tNode("batch-detail.kg", { totalWeight: formatNumber(totalWeight) })}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("batch-detail.usedWeight")}</p>
            <p className="text-lg font-mono font-semibold" data-testid="text-used-weight">
              {tNode("batch-detail.kgText", { usedWeight: formatNumber(usedWeight) })}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("batch-detail.remaining")}</p>
            <p className="text-lg font-mono font-semibold" data-testid="text-remaining-weight">
              {tNode("batch-detail.kgNote", { remainingWeight: formatNumber(remainingWeight) })}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("batch-detail.recordedCostKg")}</p>
            <p className="text-lg font-mono font-semibold" data-testid="text-cost-per-kg">
              {costPerKgText(costPerKg)}
            </p>
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              {tNode("batch-detail.utilizationKg", {
                usedWeight: <span className="font-mono font-medium text-foreground">{formatNumber(usedWeight)}</span>,
                totalWeight: formatNumber(totalWeight),
              })}
            </span>
            <span>{usagePercent.toFixed(0)}%</span>
          </div>
          <Progress
            aria-label={t("batch-detail.utilization")}
            value={usagePercent}
            className="h-2"
            data-testid="progress-utilization"
          />
        </div>
      </CardContent>
    </Card>
  );
}

function BatchNameSection({
  batch,
  formatDisplayDate,
}: {
  batch: NonNullable<ReturnType<typeof useBatchDetailState>["batch"]>;
  formatDisplayDate: (date: Date | string) => string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-center gap-3 flex-wrap">
        <Boxes className="h-5 w-5 text-muted-foreground" />
        <CardTitle data-testid="text-batch-name">{batch.name || batch.batchCode}</CardTitle>
        <StatusBadge status={batch.status} label={batch.status} showIcon={false} data-testid="badge-batch-status" />
      </div>
      <span className="text-sm text-muted-foreground" data-testid="text-batch-date">
        {formatDisplayDate(batch.createdAt)}
      </span>
    </div>
  );
}
