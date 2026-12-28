import { Card } from "@/components/ui/card";
import { formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type PeriodTotal = { bales: number; weightKg: number };

function PeriodColumn({ title, total, id }: { title: string; total: PeriodTotal; id: "today" | "week" | "month" }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const isEmpty = id === "today" && total.bales === 0;
  return (
    <div className="min-w-0 p-4 sm:px-5" data-testid={isEmpty ? undefined : `section-${id}-production`}>
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      {isEmpty ? (
        <p className="mt-2 text-sm text-muted-foreground" data-testid="text-no-production-today">
          {t("factory-production.noProductionToday")}
        </p>
      ) : (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 tabular-nums">
          <span className="text-xl font-semibold" data-testid={`text-${id}-bales`}>
            {formatNumber(total.bales)}
          </span>
          <span className="text-sm text-muted-foreground">{t("factory-production.bales8")}</span>
          <span className="ms-auto text-sm font-medium" data-testid={`text-${id}-weight`}>
            {tNode("factory-production.kg18", { todayWeight: formatNumber(total.weightKg) })}
          </span>
        </p>
      )}
    </div>
  );
}

/** Bales and weight produced today, this week and this month, side by side in one card. */
export function ProductionSummaryPeriods({
  today,
  week,
  month,
}: {
  today: PeriodTotal;
  week: PeriodTotal;
  month: PeriodTotal;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Card className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
      <PeriodColumn id="today" title={t("factory-production.todaySProduction")} total={today} />
      <PeriodColumn id="week" title={t("factory-production.thisWeek")} total={week} />
      <PeriodColumn id="month" title={t("factory-production.thisMonth")} total={month} />
    </Card>
  );
}
