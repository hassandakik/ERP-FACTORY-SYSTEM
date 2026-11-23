// Extracted from ./PressingHourlyTargets.tsx
import { CalendarClock, CalendarDays, RefreshCw, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type PressingHourlySnapshot } from "./pressing-scanner/pressingHourlyKpi";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { pressingHourlyExportColumns } from "./pressingHourlyTargetsExport";
import type { UseQueryResult } from "@tanstack/react-query";
import type { usePressingHourlyTargetsState } from "./usePressingHourlyTargetsState";

export function PressingHourlyTargetsSection1({
  data,
  openDailySchedule,
  maxDay,
  day,
  setDay,
  hourly,
  hours,
  configured,
  now,
  t,
}: {
  data: PressingHourlySnapshot | undefined;
  openDailySchedule: () => void;
  maxDay: string | undefined;
  day: string;
  setDay: (day: string) => void;
  hourly: UseQueryResult<PressingHourlySnapshot, Error>;
  hours: string[];
  configured: (hour: string) => number | undefined;
  now: number;
  t: ReturnType<typeof usePressingHourlyTargetsState>["t"];
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 p-2.5 text-blue-500">
          <Target className="h-5 w-5" />
        </div>
        <div>
          <h4 className="text-base font-bold tracking-tight sm:text-lg">Hourly KG targets</h4>
          <p className="mt-1 text-xs text-muted-foreground">
            07:00–17:00 Beirut time · confirmed scans only · target per worker
          </p>
          {data?.canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2 h-8 gap-1.5 rounded-lg border-sky-500/30 bg-sky-500/5 text-xs font-semibold hover:bg-sky-500/10"
              onClick={openDailySchedule}
              data-testid="pressing-open-daily-schedule"
            >
              <CalendarClock className="h-3.5 w-3.5 text-sky-500" />
              Weekly schedule
            </Button>
          )}
          {data?.dailyScheduleEffectiveDay && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Recurring hourly schedule active · saved {data.dailyScheduleEffectiveDay}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <CalendarDays className="hidden h-4 w-4 text-muted-foreground sm:block" />
        <Input
          aria-label="Hourly target date"
          type="date"
          max={maxDay}
          className="h-9 w-[150px] rounded-lg border-border/70 bg-background/70 text-xs"
          value={day || data?.day || ""}
          onChange={(event) => setDay(event.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          className="h-9 rounded-lg"
          disabled={hourly.isFetching}
          onClick={() => void hourly.refetch()}
        >
          <RefreshCw className={"h-3.5 w-3.5 " + (hourly.isFetching ? "animate-spin" : "")} />
          <span className="sr-only">Refresh hourly targets</span>
        </Button>
        <RowsExportMenu
          title="Pressing Hourly Targets"
          rows={hours}
          columns={pressingHourlyExportColumns({ data, configured, now, t })}
          period={{ from: day || data?.day || null }}
          resource="factory.production"
          className="h-9 rounded-lg"
        />
      </div>
    </div>
  );
}
