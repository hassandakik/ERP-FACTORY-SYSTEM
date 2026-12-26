import { ErrorText } from "@/components/error-help/ErrorText";
import { PressingWorkerTotalsTable, standingStyles } from "./PressingWorkerTotalsTable";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { useState } from "react";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { LoadingState } from "@/components/ui/page-state";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rankPressingWorkers, type PressingWorkerTotal } from "./pressingWorkerRanking";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const ROOT = "/api/factory/pressing-machines/report";

interface WorkerTotalsResponse {
  day: string;
  serverToday: string;
  workers: PressingWorkerTotal[];
}

/** Workers see colleague totals, never another worker's individual bale history. */
export default function PressingWorkerTotals({
  active,
  companyId,
  userId,
}: {
  active: boolean;
  companyId: number;
  userId: string;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const [day, setDay] = useState("");
  const totals = useQuery<WorkerTotalsResponse>({
    queryKey: [ROOT, "worker-totals", companyId, userId, day],
    enabled: active,
    queryFn: async () => {
      const response = await fetch(ROOT + "/worker-totals" + (day ? "?day=" + encodeURIComponent(day) : ""), {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(t("factory-production.couldNotLoadPressing"));
      return response.json() as Promise<WorkerTotalsResponse>;
    },
    staleTime: 15000,
    // Only refresh the small aggregate, not the page or scanner camera.
    refetchInterval: active ? 30000 : false,
    refetchOnWindowFocus: false,
  });
  const workers = totals.data?.workers ?? [];
  const rankedWorkers = rankPressingWorkers(workers);
  const totalBales = workers.reduce((sum, worker) => sum + Number(worker.totalBales || 0), 0);
  const totalKg = workers.reduce((sum, worker) => sum + Number(worker.totalKg || 0), 0);

  return (
    <section className="min-w-0 space-y-3" data-testid="pressing-worker-totals">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">{t("factory-production.scannedItemsByWorker")}</h3>
          <p className="text-xs text-muted-foreground">{t("factory-production.dailyConfirmedScansBeirut")}</p>
        </div>
        <div className="flex items-center gap-2">
          <BrowseDateNavigation
            value={day || totals.data?.day || ""}
            onChange={setDay}
            scopeKey={`pressing-worker-totals:${companyId}:${userId}`}
            active={active}
            max={totals.data?.serverToday}
            primary={false}
          >
            <Input
              aria-label={t("factory-production.scannedItemsDate")}
              type="date"
              data-testid="input-pressing-worker-date"
              max={totals.data?.serverToday}
              className="h-9 w-[145px] text-xs"
              value={day || totals.data?.day || ""}
              onChange={(event) => setDay(event.target.value)}
            />
          </BrowseDateNavigation>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="button-refresh-pressing-totals"
            disabled={totals.isFetching}
            onClick={() => void totals.refetch()}
          >
            <RefreshCw className="me-1 h-4 w-4" />
            {t("factory-production.refresh")}
          </Button>
          <RowsExportMenu
            title={t("factory-production.pressingWorkerTotals")}
            rows={rankedWorkers}
            columns={[
              {
                header: t("factory-production.worker"),
                value: (worker) => worker.name?.trim() || t("factory-production.displayNameNotSet"),
              },
              { header: t("factory-production.standing"), value: (worker) => standingStyles[worker.standing].label },
              {
                header: t("factory-production.totalItems2"),
                value: (worker) => Number(worker.totalBales || 0),
                type: "number",
              },
              {
                header: t("factory-production.totalKg"),
                value: (worker) => Number(worker.totalKg || 0),
                type: "number",
              },
            ]}
            footer={[factoryProductionText("factory-production.total"), null, totalBales, totalKg]}
            period={{ from: day || totals.data?.day || null }}
            resource="factory.production"
          />
        </div>
      </div>
      {totals.isLoading && <LoadingState title={t("factory-production.loadingWorkerTotals")} />}
      {totals.isError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {totals.error instanceof Error ? totals.error.message : t("factory-production.couldNotLoadWorker")}
        </ErrorText>
      )}
      {!totals.isLoading && !totals.isError && (
        <PressingWorkerTotalsTable
          rankedWorkers={rankedWorkers}
          userId={userId}
          workers={workers}
          totalBales={totalBales}
          totalKg={totalKg}
        />
      )}
    </section>
  );
}
