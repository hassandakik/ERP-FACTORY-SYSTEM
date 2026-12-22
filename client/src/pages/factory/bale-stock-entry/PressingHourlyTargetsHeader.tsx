import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./PressingHourlyTargets.tsx
import { CalendarClock, CalendarDays, RefreshCw, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { pressingHourlyExportColumns } from "./pressingHourlyTargetsExport";
import type { UseQueryResult } from "@tanstack/react-query";
import type { usePressingHourlyTargetsState } from "./usePressingHourlyTargetsState";

function PressingHourlyTargetsTitle({
  data,
  openDailySchedule,
}: {
  data: PressingHourlySnapshot | undefined;
  openDailySchedule: () => void;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className="shrink-0 rounded-xl border border-info-soft-border bg-info-soft p-2.5 text-info-soft-foreground">
        <Target className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <h4 className="text-base font-bold tracking-tight sm:text-lg">Hourly KG targets</h4>
        <p className="mt-1 text-sm text-muted-foreground">
          07:00–17:00 Beirut time · confirmed scans only · target per worker
        </p>
        {data?.canEdit && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2 h-11 gap-1.5 rounded-lg text-sm font-semibold"
            onClick={openDailySchedule}
            data-testid="pressing-open-daily-schedule"
          >
            <CalendarClock className="h-3.5 w-3.5 text-info-soft-foreground" />
            Weekly schedule
          </Button>
        )}
        {data?.dailyScheduleEffectiveDay && (
          <p className="mt-2 text-xs text-muted-foreground">
            Recurring hourly schedule active · saved {data.dailyScheduleEffectiveDay}
          </p>
        )}
      </div>
    </div>
  );
}

export function PressingHourlyTargetsHeader({
  navigationActive = true,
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
  navigationActive?: boolean;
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
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-4 border-b border-border/60 bg-muted/20 p-3 sm:px-5">
      <PressingHourlyTargetsTitle data={data} openDailySchedule={openDailySchedule} />
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
        <CalendarDays className="hidden h-4 w-4 text-muted-foreground sm:block" />
        <BrowseDateNavigation
          value={day || data?.day || ""}
          onChange={setDay}
          scopeKey="pressing-hourly"
          active={navigationActive}
          max={maxDay}
        >
          <Input
            aria-label="Hourly target date"
            type="date"
            max={maxDay}
            className="h-11 min-w-0 flex-1 rounded-lg border-border/70 bg-background text-base sm:w-[160px] sm:flex-none sm:text-sm"
            value={day || data?.day || ""}
            onChange={(event) => setDay(event.target.value)}
          />
        </BrowseDateNavigation>
        <Button
          size="sm"
          variant="outline"
          className="h-11 rounded-lg"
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
          className="h-11 rounded-lg"
        />
      </div>
    </div>
  );
}
