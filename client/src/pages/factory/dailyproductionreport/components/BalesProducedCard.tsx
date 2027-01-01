// Extracted from ./ProductionTabPanelSection.tsx
import { formatKg } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PackageCheck } from "lucide-react";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StatRow } from "./StatRow";
import { SkeletonBox } from "./SkeletonBox";
import { useProductionTabPanelState } from "./useProductionTabPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export type ProductionPanelProps = Pick<
  ReturnType<typeof useProductionTabPanelState>,
  "costsHidden" | "data" | "isLoading" | "isOwner" | "valuationMode"
>;

function ProductionRateDisplay({ data, valuationMode }: Pick<ProductionPanelProps, "data" | "valuationMode">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  const fmtRate = (value: number) => fmtMoney(value, 3, 4);
  // Match the "Productions" KG shown in the weight breakdown (bales + wipers/garbage).
  // Only the displayed per-KG rate changes; the value and weight totals stay untouched.
  const kg = (data?.production.totalWeightKg ?? 0) + (data?.wipersGarbage.totalWeightKg ?? 0);
  const val = data?.production.totalValue ?? 0;
  const rate = kg > 0 ? val / kg : 0;
  return (
    <div className="flex flex-col items-center justify-center py-3 mt-1 border-t border-primary dark:border-primary/40">
      <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-0.5">
        {valuationMode === "selling" ? t("factory-production.sellingKg") : t("factory-production.costKg")}
      </span>
      <span className="text-3xl font-extrabold text-primary tabular-nums">{fmtRate(rate)}</span>
    </div>
  );
}

export function BalesProducedCard({
  costsHidden,
  data,
  isLoading,
  isOwner,
  valuationMode,
}: Pick<ProductionPanelProps, "costsHidden" | "data" | "isLoading" | "isOwner" | "valuationMode">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fmtMoney = useCompactDisplayUsdFormatter();
  const totalBales = data?.production.totalBales ?? 0;
  return (
    <Card
      className="border-primary dark:border-primary/50 bg-primary/10 dark:bg-primary/20"
      data-testid="card-bales-produced"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 p-4 pb-2 sm:p-4 sm:pb-2">
        <CardTitle className="text-xs font-bold uppercase tracking-wide text-info-soft-foreground flex items-center gap-1.5">
          <PackageCheck className="h-3.5 w-3.5" />
          {t("factory-production.balesProduced")}
        </CardTitle>
        {!isLoading && data && (
          <Badge variant="info" className="text-xs no-default-active-elevate">
            QTY
          </Badge>
        )}
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-4 sm:pt-0 space-y-0.5">
        {isLoading ? (
          <SkeletonBox />
        ) : (
          <>
            <div className="flex items-center justify-between py-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("factory-production.bales")}
              </span>
              <span className="text-sm font-bold">{totalBales}</span>
            </div>
            <StatRow label={t("factory-production.weight")} value={formatKg(data?.production.totalWeightKg ?? 0)} />
            {!costsHidden && !isOwner && (
              <>
                <StatRow
                  label={
                    valuationMode === "selling"
                      ? t("factory-production.sellingValue")
                      : t("factory-production.costValue")
                  }
                  value={fmtMoney(data?.production.totalValue ?? 0)}
                />
                {/* Big rate display */}
                <ProductionRateDisplay data={data} valuationMode={valuationMode} />
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
