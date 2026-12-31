import { usePartnerName } from "@/hooks/usePartnerName";
import { SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQuantity } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";
import type { SalesReportLegacyModel } from "./SalesReportLegacyModel";
import { SalesReportTrend } from "./SalesReportTrend";

/** The period at a glance: sales first, its trend, and where the money went. */
export function SalesReportOverview({ sr }: { sr: SalesReportLegacyModel }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  const partner = usePartnerName();
  const { totals, displayedCostProfit, formatAmount } = sr;
  const share = (part: number) => (totals.totalSales > 0 ? part / totals.totalSales : 0);
  const signed = (value: number) => (value < 0 ? "-" : "") + formatAmount(Math.abs(value));
  return (
    <section className={cn("grid lg:grid-cols-[minmax(0,1fr)_20rem]", SURFACE_CLASS)}>
      <div className="min-w-0 space-y-5 p-5 sm:p-7">
        <div>
          <p className="text-sm text-muted-foreground">{t("sales-report.totalSales")}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
            {sr.isLoading ? (
              <Skeleton className="h-11 w-44" />
            ) : (
              <span className="text-4xl font-semibold tracking-tight sm:text-5xl" data-testid="text-total-sales">
                {formatAmount(totals.totalSales)}
              </span>
            )}
            <MarginBadge ratio={share(displayedCostProfit)} />
          </div>
        </div>
        <SalesReportTrend groups={sr.filteredGroupedData} formatAmount={formatAmount} />
      </div>
      <dl className="flex flex-col justify-center gap-6 border-t border-border/60 bg-muted/30 p-5 sm:p-7 lg:border-s lg:border-t-0">
        <Figure
          label={t("sales-report.costProfit")}
          value={signed(displayedCostProfit)}
          testId="text-cost-profit"
          ratio={share(displayedCostProfit)}
          profit={displayedCostProfit}
          title={sr.isAllTimeReconciliationView ? sr.cogsReconciliation?.formula : undefined}
        />
        <Figure
          label={t("sales-report.costPrice")}
          value={formatAmount(totals.totalCost)}
          testId="text-total-cost"
          ratio={share(totals.totalCost)}
        />
        <Figure
          label={t("sales-report.hassanSProfit", partner)}
          value={signed(totals.configuredProfit)}
          testId="text-configured-profit"
          ratio={share(totals.configuredProfit)}
          profit={totals.configuredProfit}
        />
        <Figure
          label={t("sales-report.hassanSPrice", partner)}
          value={formatAmount(totals.totalConfiguredCost)}
          testId="text-configured-cost"
          ratio={share(totals.totalConfiguredCost)}
        />
      </dl>
    </section>
  );
}

function MarginBadge({ ratio }: { ratio: number }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  if (!ratio) return null;
  const tone =
    ratio > 0 ? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground";
  return (
    <span className={`rounded-full px-3 py-1 text-sm font-medium ${tone}`}>
      {t("sales-report.marginShare", { percent: formatQuantity(ratio * 100, 1) + "%" })}
    </span>
  );
}

/** One amount with its share of sales drawn underneath. */
function Figure({
  label,
  value,
  testId,
  ratio,
  profit,
  title,
}: {
  label: string;
  value: string;
  testId: string;
  ratio: number;
  profit?: number;
  title?: string;
}) {
  const bar = profit === undefined ? "bg-primary/45" : profit < 0 ? "bg-destructive" : "bg-success";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd
          className={`text-lg font-semibold tabular-nums ${profit !== undefined && profit < 0 ? "text-destructive-soft-foreground" : ""}`}
          data-testid={testId}
          title={title}
        >
          {value}
        </dd>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border/70" aria-hidden="true">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, Math.abs(ratio) * 100)}%` }} />
      </div>
    </div>
  );
}
