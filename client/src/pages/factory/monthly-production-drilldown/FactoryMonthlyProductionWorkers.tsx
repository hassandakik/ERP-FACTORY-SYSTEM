import { ErrorText } from "@/components/error-help/ErrorText";
import type { Worker } from "@/pages/factory/monthly-production-drilldown/FactoryMonthlyProductionWorkersParts";
// Extracted from ./FactoryMonthlyProductionDrilldown.tsx to keep that module under the source-size cap.
import { Users } from "lucide-react";
import { useMemo } from "react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { monthlyWorkerColumns } from "./monthlyWorkerColumns";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import {
  validMonths,
  monthText,
  format,
  kg,
  DrilldownBack,
  useFactoryMonthlyProductionWorkersState,
} from "./FactoryMonthlyProductionWorkersParts";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { renderRowsExportMenu } from "./productionDrilldownExport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
export {
  root,
  validMonths,
  monthText,
  format,
  kg,
  requestJson,
  periodQuery,
  DrilldownBack,
  type Product,
  type Bale,
  type DailyProductionGroup,
} from "./FactoryMonthlyProductionWorkersParts";

export function FactoryMonthlyProductionWorkers() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const {
    backToMatrix,
    data,
    dt,
    enabled,
    error,
    filtered,
    filterScope,
    isLoading,
    months,
    openBales,
    refetch,
    search,
    setSearch,
  } = useFactoryMonthlyProductionWorkersState();
  const columns = useMemo(() => monthlyWorkerColumns(data?.months ?? []), [data?.months]);
  const resolveLoadingFiltered = () => (!error && !isLoading ? filtered : []);
  const rules = useToolbarColumnRules(
    resolveLoadingFiltered(),
    columns,
    filterScope,
    "monthly-production-worker",
    t("factory-production.workerProductionColumnFilters")
  );
  return (
    <main className="space-y-4 p-3 sm:p-5" data-testid="monthly-production-workers">
      <DrilldownBack onClick={backToMatrix} label={t("factory-production.backToMonthlyMatrix")} />
      <PageHeader
        title={t("factory-production.monthlyProductionByWorker")}
        subtitle={monthText(validMonths(months) ? months : "")}
      >
        {renderRowsExportMenu(data, filtered)}
      </PageHeader>
      {!enabled ? (
        <p className="rounded-lg border p-6 text-destructive">{t("factory-production.invalidItemOrMonth")}</p>
      ) : isLoading ? (
        <p className="rounded-lg border p-8 text-muted-foreground">{t("factory-production.loadingWorkerProduction")}</p>
      ) : error ? (
        <ErrorText className="rounded-lg border p-8 text-destructive">
          {error instanceof Error ? error.message : t("factory-production.unableToLoadWorkers")}
          <Button variant="outline" size="sm" className="ms-3" onClick={() => void refetch()}>
            {t("factory-production.retry")}
          </Button>
        </ErrorText>
      ) : (
        data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{data.product.name}</h2>
                <p className="text-sm text-muted-foreground">{data.product.articleCode}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="rounded-lg border bg-card px-4 py-2">
                  <span className="block text-xs text-muted-foreground">
                    {t("factory-production.totalProducedBales")}
                  </span>
                  <strong className="text-xl tabular-nums">{format(data.totalBales)}</strong>
                </div>
                <div className="rounded-lg border bg-card px-4 py-2">
                  <span className="block text-xs text-muted-foreground">{t("factory-production.totalWeightKg")}</span>
                  <strong className="text-xl tabular-nums">{kg(data.totalWeightKg)}</strong>
                </div>
                <div className="rounded-lg border bg-card px-4 py-2">
                  <span className="block text-xs text-muted-foreground">
                    {t("factory-production.workersUnassigned")}
                  </span>
                  <strong className="text-xl tabular-nums">{format(data.workers.length)}</strong>
                </div>
              </div>
            </div>
            <SearchField
              value={search}
              onValueChange={setSearch}
              placeholder={t("factory-production.searchWorkers")}
              aria-label={t("factory-production.searchWorkers")}
              wrapperClassName="max-w-sm"
            />
            {rules.controls}
            <p className="text-xs text-muted-foreground">
              {tNode("factory-production.highestMonthPerWorker", {
                strong: <strong className="text-success-soft-foreground">{t("factory-production.green")}</strong>,
                strong2: <strong className="text-destructive-soft-foreground">{t("factory-production.red")}</strong>,
              })}
            </p>
            <section
              className="space-y-3 md:hidden phone-land:block"
              aria-label={dt("productionByMonth")}
              data-testid="monthly-production-workers-mobile"
            >
              {rules.filteredRows.map((worker) => {
                const values = data.months.map((month) => worker.monthlyBales[month] ?? 0);
                const min = Math.min(...values);
                const max = Math.max(...values);
                const hasRange = values.length > 1 && max !== min;
                return (
                  <article key={worker.workerId} className="min-w-0 rounded-xl border bg-card p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <KgSection worker={worker} dt={dt} />
                      <button
                        type="button"
                        className="min-h-11 shrink-0 rounded-lg bg-primary/10 px-3 font-semibold text-primary tabular-nums"
                        onClick={() => openBales(worker)}
                        aria-label={`${dt("workerBales")}: ${worker.workerName} · ${worker.quantity}`}
                        data-testid={`worker-mobile-bales-${worker.workerId}`}
                      >
                        {format(worker.quantity)} <span className="text-xs font-normal">{dt("bales")}</span>
                      </button>
                    </div>
                    <details className="mt-3 rounded-lg border bg-muted/20">
                      <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-medium">
                        {dt("productionByMonth")} · {data.months.length}
                      </summary>
                      <div className="grid grid-cols-2 gap-2 border-t p-2">
                        {data.months.map((month, index) => {
                          const value = values[index];
                          const accent =
                            hasRange && value === max
                              ? "bg-success-soft text-success-soft-foreground"
                              : hasRange && value === min
                                ? "bg-destructive-soft text-destructive-soft-foreground"
                                : "bg-background";
                          return (
                            <button
                              key={month}
                              type="button"
                              disabled={value === 0}
                              className={`min-h-11 rounded-lg border p-2 text-start disabled:opacity-60 ${accent}`}
                              onClick={() => openBales(worker, month)}
                              aria-label={`${dt("workerBales")}: ${worker.workerName} · ${monthText(month)} · ${value}`}
                              data-testid={`worker-mobile-month-${worker.workerId}-${month}`}
                            >
                              <span className="block text-xs">{monthText(month)}</span>
                              <strong className="text-lg tabular-nums">{format(value)}</strong>
                            </button>
                          );
                        })}
                      </div>
                    </details>
                  </article>
                );
              })}
              {!rules.filteredRows.length && (
                <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
                  {dt("noMatchingWorkers")}
                </p>
              )}
            </section>
            <div
              className="hidden overflow-auto rounded-xl border bg-card md:block phone-land:hidden"
              style={{ maxHeight: "calc(100dvh - 315px)" }}
            >
              <MobileCardsTable className="min-w-max w-full border-separate border-spacing-0 text-sm tabular-nums">
                <thead className="sticky top-0 z-20 bg-muted text-foreground">
                  <tr>
                    <th className="sticky start-0 z-30 min-w-64 border-b border-e bg-muted p-3 text-start">
                      {t("factory-production.worker")}
                    </th>
                    {data.months.map((month) => (
                      <th key={month} className="min-w-24 whitespace-nowrap border-b border-e px-3 py-2 text-end">
                        {monthText(month)}
                      </th>
                    ))}
                    <th className="min-w-28 whitespace-nowrap border-b border-e p-3 text-end">
                      {t("factory-production.weightKg2")}
                    </th>
                    <th className="sticky end-0 z-30 min-w-24 border-b bg-muted p-3 text-end">
                      {t("factory-production.totalBales3")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rules.filteredRows.map((worker) => {
                    const values = data.months.map((month) => worker.monthlyBales[month] ?? 0);
                    const min = Math.min(...values);
                    const max = Math.max(...values);
                    const hasRange = values.length > 1 && min !== max;
                    return (
                      <tr key={worker.workerId} className="group hover:bg-accent/30">
                        <td className="sticky start-0 z-10 border-b border-e bg-card p-3 font-medium group-hover:bg-accent/30">
                          <span className="inline-flex items-center gap-2">
                            <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
                            {worker.workerName}
                          </span>
                          {worker.workerId === 0 && (
                            <span className="ms-2 text-xs text-muted-foreground">
                              {t("factory-production.noWorkerRecorded")}
                            </span>
                          )}
                        </td>
                        {values.map((value, index) => {
                          const month = data.months[index];
                          const accent =
                            hasRange && value === max
                              ? "bg-success-soft text-success-soft-foreground font-bold"
                              : hasRange && value === min
                                ? "bg-destructive-soft text-destructive-soft-foreground font-bold"
                                : "";
                          return (
                            <td
                              key={month}
                              className={"border-b border-e px-3 py-2 text-end " + accent}
                              title={t("factory-production.bales9", {
                                monthText: String(monthText(month)),
                                value: String(format(value)),
                              })}
                            >
                              {value > 0 ? (
                                <button
                                  type="button"
                                  className="font-semibold underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                  onClick={() => openBales(worker, month)}
                                  aria-label={t("factory-production.viewBalesForIn", {
                                    value: String(format(value)),
                                    workerName: String(worker.workerName),
                                    monthText: String(monthText(month)),
                                  })}
                                  data-testid={"worker-production-month-" + worker.workerId + "-" + month}
                                >
                                  {format(value)}
                                </button>
                              ) : (
                                format(value)
                              )}
                            </td>
                          );
                        })}
                        <td className="border-b border-e p-3 text-end">{kg(worker.weightKg)}</td>
                        <td className="sticky end-0 z-10 border-b bg-card p-3 text-end group-hover:bg-accent/30">
                          <button
                            type="button"
                            className="font-bold text-primary underline-offset-4 hover:underline focus-visible:underline"
                            onClick={() => openBales(worker)}
                            aria-label={t("factory-production.viewBalesFor", {
                              quantity: String(worker.quantity),
                              workerName: String(worker.workerName),
                            })}
                            data-testid={"worker-production-bales-" + worker.workerId}
                          >
                            {format(worker.quantity)}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <TotalAllWorkersSection data={data} />
              </MobileCardsTable>
              {rules.filteredRows.length === 0 && (
                <p className="p-6 text-center text-muted-foreground">{t("factory-production.noWorkersMatchYour")}</p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t("factory-production.clickAWorkerS")}</p>
          </>
        )
      )}
    </main>
  );
}

function TotalAllWorkersSection({
  data,
}: {
  data: NonNullable<ReturnType<typeof useFactoryMonthlyProductionWorkersState>["data"]>;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <tfoot className="sticky bottom-0 z-20 bg-muted font-semibold">
      <tr>
        <td className="sticky start-0 z-10 border-t border-e bg-muted p-3">
          {t("factory-production.totalAllWorkers")}
        </td>
        {data.months.map((month) => (
          <td key={month} className="border-t border-e px-3 py-2 text-end">
            {format(data.workers.reduce((sum, worker) => sum + (worker.monthlyBales[month] ?? 0), 0))}
          </td>
        ))}
        <td className="border-t border-e p-3 text-end">{kg(data.totalWeightKg)}</td>
        <td className="sticky end-0 z-10 border-t bg-muted p-3 text-end">{format(data.totalBales)}</td>
      </tr>
    </tfoot>
  );
}

function KgSection({
  worker,
  dt,
}: {
  worker: Worker;
  dt: ReturnType<typeof useFactoryMonthlyProductionWorkersState>["dt"];
}) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="min-w-0">
      <h3 className="break-words text-sm font-semibold">{worker.workerName}</h3>
      {worker.workerId === 0 ? <span className="text-xs text-muted-foreground">{dt("noWorkerRecorded")}</span> : null}
      <p className="mt-1 text-xs text-muted-foreground">
        {tNode("factory-production.kg21", { kg: kg(worker.weightKg) })}
      </p>
    </div>
  );
}
