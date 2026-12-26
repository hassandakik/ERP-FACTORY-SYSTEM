import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { useState } from "react";
import { formatQuantity } from "@/lib/formatNumber";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { LoadingState } from "@/components/ui/page-state";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rankPressingWorkers, type PressingStanding, type PressingWorkerTotal } from "./pressingWorkerRanking";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

const ROOT = "/api/factory/pressing-machines/report";

interface WorkerTotalsResponse {
  day: string;
  serverToday: string;
  workers: PressingWorkerTotal[];
}
const formatCount = (value: number) => value.toLocaleString();

const standingStyles: Record<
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
    label: "Leading",
  },
  middle: {
    row: "bg-warning-soft",
    name: "text-base font-bold text-warning-soft-foreground",
    kg: "text-lg font-bold text-warning-soft-foreground",
    badge: "border-warning-soft-border bg-warning-soft text-warning-soft-foreground",
    label: "Middle",
  },
  lowest: {
    row: "bg-destructive-soft",
    name: "text-lg font-extrabold text-destructive-soft-foreground",
    kg: "text-xl font-extrabold text-destructive-soft-foreground",
    badge: "border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground",
    label: "Lowest",
  },
  unranked: {
    row: "",
    name: "text-base font-semibold",
    kg: "text-lg font-bold",
    badge: "border-border bg-muted text-muted-foreground",
    label: "No scans",
  },
};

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
  const [day, setDay] = useState("");
  const totals = useQuery<WorkerTotalsResponse>({
    queryKey: [ROOT, "worker-totals", companyId, userId, day],
    enabled: active,
    queryFn: async () => {
      const response = await fetch(ROOT + "/worker-totals" + (day ? "?day=" + encodeURIComponent(day) : ""), {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Could not load pressing worker totals");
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
          <h3 className="text-base font-semibold">Scanned Items by Worker</h3>
          <p className="text-xs text-muted-foreground">Daily confirmed scans (Beirut time) · ranked by KG</p>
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
              aria-label="Scanned items date"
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
            Refresh
          </Button>
          <RowsExportMenu
            title="Pressing Worker Totals"
            rows={rankedWorkers}
            columns={[
              { header: "Worker", value: (worker) => worker.name?.trim() || "Display name not set" },
              { header: "Standing", value: (worker) => standingStyles[worker.standing].label },
              { header: "Total Items", value: (worker) => Number(worker.totalBales || 0), type: "number" },
              { header: "Total KG", value: (worker) => Number(worker.totalKg || 0), type: "number" },
            ]}
            footer={["Total", null, totalBales, totalKg]}
            period={{ from: day || totals.data?.day || null }}
            resource="factory.production"
          />
        </div>
      </div>
      {totals.isLoading && <LoadingState title="Loading worker totals…" />}
      {totals.isError && (
        <p role="alert" className="text-sm text-destructive">
          {totals.error instanceof Error ? totals.error.message : "Could not load worker totals"}
          <ErrorHelpButton />
        </p>
      )}
      {!totals.isLoading && !totals.isError && (
        <div className="overflow-x-auto rounded-lg border">
          <MobileCardsTable className="w-full min-w-[550px] text-start text-sm">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="p-3 font-medium">
                  Worker
                </th>
                <th scope="col" className="p-3 text-end font-medium">
                  Total Items
                </th>
                <th scope="col" className="p-3 text-end font-medium">
                  Total KG
                </th>
              </tr>
            </thead>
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
                        <span className={style.name}>{worker.name?.trim() || "Display name not set"}</span>
                        {worker.userId === userId && (
                          <span className="text-xs font-normal text-muted-foreground">(You)</span>
                        )}
                        <span className={"rounded-full border px-2 py-0.5 text-xs font-semibold " + style.badge}>
                          {style.label}
                        </span>
                      </div>
                    </td>
                    <td className="p-3 text-end font-semibold tabular-nums">
                      {formatCount(Number(worker.totalBales || 0))}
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
                    No pressing workers yet.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="border-t bg-muted/50 font-semibold">
              <tr>
                <td className="p-3">Total</td>
                <td className="p-3 text-end tabular-nums">{formatCount(totalBales)}</td>
                <td className="p-3 text-end tabular-nums">{formatQuantity(totalKg)}</td>
              </tr>
            </tfoot>
          </MobileCardsTable>
        </div>
      )}
    </section>
  );
}
