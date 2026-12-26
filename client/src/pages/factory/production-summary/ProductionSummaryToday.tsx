// Extracted from ./ProductionSummary.tsx
import { Calendar } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/formatNumber";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionSummaryToday({ todayCount, todayWeight }: { todayCount: number; todayWeight: number }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 flex-wrap">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-base">{t("factory-production.todaySProduction")}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        {todayCount > 0 ? (
          <div className="flex items-center gap-6 flex-wrap" data-testid="section-today-production">
            <div>
              <p className="text-sm text-muted-foreground">{t("factory-production.bales8")}</p>
              <p className="text-xl font-bold font-mono" data-testid="text-today-bales">
                {formatNumber(todayCount)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t("factory-production.weight")}</p>
              <p className="text-xl font-bold font-mono" data-testid="text-today-weight">
                {tNode("factory-production.kg18", { todayWeight: formatNumber(todayWeight) })}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground" data-testid="text-no-production-today">
            {t("factory-production.noProductionToday")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
