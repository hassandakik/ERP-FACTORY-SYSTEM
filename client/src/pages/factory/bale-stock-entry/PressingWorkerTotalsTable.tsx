import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber, formatQuantity } from "@/lib/formatNumber";
import { type PressingStanding, type PressingWorkerTotal } from "./pressingWorkerRanking";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

export const standingStyles: Record<
  PressingStanding,
  {
    row: string;
    name: string;
    kg: string;
    badge: string;
    label: string;
  }
> = {
  leading: {
    row: "bg-success-soft",
    name: "text-base font-extrabold text-success-soft-foreground",
    kg: "text-xl font-extrabold text-success-soft-foreground",
    badge: "border-success-soft-border bg-success-soft text-success-soft-foreground",
    get label() {
      return factoryProductionText("factory-production.leading");
    },
  },
  middle: {
    row: "bg-warning-soft",
    name: "text-base font-bold text-warning-soft-foreground",
    kg: "text-lg font-bold text-warning-soft-foreground",
    badge: "border-warning-soft-border bg-warning-soft text-warning-soft-foreground",
    get label() {
      return factoryProductionText("factory-production.middle");
    },
  },
  lowest: {
    row: "bg-destructive-soft",
    name: "text-lg font-extrabold text-destructive-soft-foreground",
    kg: "text-xl font-extrabold text-destructive-soft-foreground",
    badge: "border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground",
    get label() {
      return factoryProductionText("factory-production.lowest");
    },
  },
  unranked: {
    row: "",
    name: "text-base font-semibold",
    kg: "text-lg font-bold",
    badge: "border-border bg-muted text-muted-foreground",
    get label() {
      return factoryProductionText("factory-production.noScans");
    },
  },
};

export function PressingWorkerTotalsTable({
  rankedWorkers,
  userId,
  workers,
  totalBales,
  totalKg,
}: {
  rankedWorkers: (PressingWorkerTotal & { standing: PressingStanding })[];
  userId: string;
  workers: PressingWorkerTotal[];
  totalBales: number;
  totalKg: number;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="overflow-x-auto rounded-lg border">
      <MobileCardsTable className="w-full min-w-[550px] text-start text-sm">
        <WorkerSection />
        <tbody>
          {rankedWorkers.map((worker) => {
            const style = standingStyles[worker.standing];
            return (
              <tr
                key={worker.userId}
                data-testid={"pressing-worker-row-" + worker.userId}
                className={"border-t " + style.row}
              >
                <td className="min-w-[210px] p-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={style.name}>
                      {worker.name?.trim() || t("factory-production.displayNameNotSet")}
                    </span>
                    {worker.userId === userId && (
                      <span className="text-xs font-normal text-muted-foreground">{t("factory-production.you")}</span>
                    )}
                    <span className={"rounded-full border px-2 py-0.5 text-xs font-semibold " + style.badge}>
                      {style.label}
                    </span>
                  </div>
                </td>
                <td className="p-3 text-end font-semibold tabular-nums">
                  {formatNumber(Number(worker.totalBales || 0))}
                </td>
                <td className={"p-3 text-end tabular-nums " + style.kg}>
                  {formatQuantity(Number(worker.totalKg || 0))}
                </td>
              </tr>
            );
          })}
          {!workers.length && (
            <tr>
              <td colSpan={3} className="p-4 text-center text-muted-foreground">
                {t("factory-production.noPressingWorkersYet")}
              </td>
            </tr>
          )}
        </tbody>
        <tfoot className="border-t bg-muted/50 font-semibold">
          <tr>
            <td className="p-3">{t("factory-production.total")}</td>
            <td className="p-3 text-end tabular-nums">{formatNumber(totalBales)}</td>
            <td className="p-3 text-end tabular-nums">{formatQuantity(totalKg)}</td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}

function WorkerSection() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <thead className="bg-muted">
      <tr>
        <th scope="col" className="p-3 font-medium">
          {t("factory-production.worker")}
        </th>
        <th scope="col" className="p-3 text-end font-medium">
          {t("factory-production.totalItems2")}
        </th>
        <th scope="col" className="p-3 text-end font-medium">
          {t("factory-production.totalKg")}
        </th>
      </tr>
    </thead>
  );
}
