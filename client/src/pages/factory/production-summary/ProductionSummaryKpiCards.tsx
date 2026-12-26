// Extracted from ./ProductionSummary.tsx
import { Package, Scale, Boxes, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/formatNumber";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionSummaryKpiCards({
  totalBalesCount,
  totalWeightProduced,
  activeBatchCount,
  rawStockAvailable,
}: {
  totalBalesCount: number;
  totalWeightProduced: number;
  activeBatchCount: number;
  rawStockAvailable: number;
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("factory-production.totalBalesProduced")}
          </CardTitle>
          <Package className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-total-bales">
            {formatNumber(totalBalesCount)}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("factory-production.totalWeightProduced")}
          </CardTitle>
          <Scale className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-total-weight">
            {tNode("factory-production.kg16", { totalWeightProduced: formatNumber(totalWeightProduced) })}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("factory-production.activeBatches")}
          </CardTitle>
          <Boxes className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-active-batches">
            {activeBatchCount}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("factory-production.rawStockAvailable")}
          </CardTitle>
          <TrendingUp className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-raw-stock-available">
            {tNode("factory-production.kg17", { rawStockAvailable: formatNumber(rawStockAvailable) })}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
