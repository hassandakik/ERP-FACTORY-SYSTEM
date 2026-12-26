// Extracted from ./ProductionSummary.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/formatNumber";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionSummaryWeekMonth({
  weekCount,
  weekWeight,
  monthCount,
  monthWeight,
}: {
  weekCount: number;
  weekWeight: number;
  monthCount: number;
  monthWeight: number;
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("factory-production.thisWeek")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-6 flex-wrap" data-testid="section-week-production">
            <div>
              <p className="text-sm text-muted-foreground">{t("factory-production.bales8")}</p>
              <p className="text-xl font-bold font-mono" data-testid="text-week-bales">
                {formatNumber(weekCount)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t("factory-production.weight")}</p>
              <p className="text-xl font-bold font-mono" data-testid="text-week-weight">
                {tNode("factory-production.kg19", { weekWeight: formatNumber(weekWeight) })}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("factory-production.thisMonth")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-6 flex-wrap" data-testid="section-month-production">
            <div>
              <p className="text-sm text-muted-foreground">{t("factory-production.bales8")}</p>
              <p className="text-xl font-bold font-mono" data-testid="text-month-bales">
                {formatNumber(monthCount)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t("factory-production.weight")}</p>
              <p className="text-xl font-bold font-mono" data-testid="text-month-weight">
                {tNode("factory-production.kg20", { monthWeight: formatNumber(monthWeight) })}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
