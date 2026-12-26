// Extracted from ./PressingHistoryReport.tsx
import { Weight, TrendingUp, UsersRound } from "lucide-react";
import { approx40KgText } from "../pressing-scanner/pressingKpiFormatting";
import { countText, kgText, usePressingHistoryReportState } from "./usePressingHistoryReportState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function PressingHistoryReportContent({
  allWorkerBales,
  allWorkerKg,
  canSeeEveryone,
  filters,
  selectWorker,
  t,
  update,
  workers,
}: Pick<
  ReturnType<typeof usePressingHistoryReportState>,
  "allWorkerBales" | "allWorkerKg" | "canSeeEveryone" | "filters" | "selectWorker" | "t" | "update" | "workers"
>) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      aria-label={mt("factory-production.pressingProductionKpis")}
    >
      {workers.map((worker, index) => {
        const selected = !!worker.userId && filters.userId === worker.userId;
        const theme = [
          {
            card: "border-sky-500/35 bg-blue-500/15 shadow-[0_12px_30px_-22px_hsl(var(--factory-hue)_89%_48%_/_0.5)]",
            tag: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
            icon: "text-sky-500",
          },
          {
            card: "border-violet-500/30 bg-blue-500/15 shadow-[0_12px_30px_-22px_hsl(var(--factory-hue)_91%_65%_/_0.5)]",
            tag: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
            icon: "text-violet-500",
          },
          {
            card: "border-warning-soft-border bg-amber-500/15 shadow-[0_12px_30px_-22px_rgba(245,158,11,0.45)]",
            tag: "bg-warning-soft text-warning-soft-foreground",
            icon: "text-warning-soft-foreground",
          },
        ][index] || { card: "border-border bg-card", tag: "bg-muted text-foreground", icon: "text-muted-foreground" };
        return (
          <button
            type="button"
            key={worker.slot}
            data-testid={"pressing-kpi-" + worker.slot.toLowerCase()}
            disabled={!canSeeEveryone || !worker.userId}
            aria-pressed={selected}
            onClick={() => selectWorker(worker.userId)}
            className={
              "group min-w-0 rounded-2xl border p-4 text-start transition-all hover:-translate-y-0.5 hover:shadow-lg " +
              theme.card +
              (selected ? " ring-2 ring-primary/60" : "") +
              (!canSeeEveryone || !worker.userId ? " cursor-default" : " cursor-pointer")
            }
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={"min-w-0 break-words rounded-lg px-2.5 py-1 text-xs font-bold sm:text-sm " + theme.tag}
                data-testid={"pressing-kpi-display-name-" + worker.slot.toLowerCase()}
              >
                {worker.label}
              </span>
              <TrendingUp className={"h-4 w-4 " + theme.icon} />
            </div>
            <div className="mt-4 flex items-baseline gap-2">
              <strong className="text-3xl font-extrabold leading-none tracking-tight tabular-nums">
                {countText(worker.bales)}
              </strong>
              <span className="text-xs text-muted-foreground">{mt("factory-production.totalItems")}</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Weight className={"h-4 w-4 shrink-0 " + theme.icon} />
                  <strong className="text-sm tabular-nums">{kgText(worker.kg)} KG</strong>
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">{t("totalWeight")}</div>
              </div>
              <div
                className="min-w-0 border-s border-border/60 ps-3"
                data-testid={"pressing-kpi-approx-" + worker.slot.toLowerCase()}
              >
                <div className="flex items-center gap-1.5">
                  <TrendingUp className={"h-4 w-4 shrink-0 " + theme.icon} />
                  <strong className="text-sm tabular-nums">{approx40KgText(worker.kg)}</strong>
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">{mt("factory-production.approxKg40")}</div>
              </div>
            </div>
          </button>
        );
      })}
      <button
        type="button"
        data-testid="pressing-kpi-all"
        aria-pressed={!filters.userId}
        onClick={() => update({ userId: undefined })}
        className={
          "group min-w-0 rounded-2xl border border-success-soft-border bg-emerald-500/15 p-4 text-start transition-all hover:-translate-y-0.5 hover:shadow-lg " +
          (!filters.userId ? "ring-1 ring-emerald-500/35" : "")
        }
      >
        <AllPressingWorkersSection />
        <div className="mt-4 flex items-baseline gap-2">
          <strong className="text-3xl font-extrabold leading-none tracking-tight tabular-nums">
            {countText(allWorkerBales)}
          </strong>
          <span className="text-xs text-muted-foreground">{mt("factory-production.totalItems")}</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Weight className="h-4 w-4 shrink-0 text-success-soft-foreground" />
              <strong className="text-sm tabular-nums">{kgText(allWorkerKg)} KG</strong>
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">{t("totalWeight")}</div>
          </div>
          <div className="min-w-0 border-s border-border/60 ps-3" data-testid="pressing-kpi-approx-all">
            <div className="flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 shrink-0 text-success-soft-foreground" />
              <strong className="text-sm tabular-nums">{approx40KgText(allWorkerKg)}</strong>
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">{mt("factory-production.approxKg40")}</div>
          </div>
        </div>
      </button>
    </div>
  );
}

function AllPressingWorkersSection() {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="rounded-lg bg-success-soft px-2.5 py-1 text-xs font-bold text-success-soft-foreground">
        {mt("factory-production.allPressingWorkers")}
      </span>
      <UsersRound className="h-4 w-4 text-success-soft-foreground" />
    </div>
  );
}
