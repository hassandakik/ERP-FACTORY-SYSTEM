import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { type PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import {
  PressingHourlyTargetsSection,
  PressingHourlyTargetsDayPicker,
  SCHEDULE_DAYS,
  usePressingHourlyTargetsState,
} from "./usePressingHourlyTargetsState";
import { hourlyTargetActions } from "./pressingHourlyTargetActions";
import { PressingHourlyTargetsHeader } from "./PressingHourlyTargetsHeader";
import { PressingHourlyTargetsTable } from "./PressingHourlyTargetsTable";

type HourlyTargetsState = ReturnType<typeof usePressingHourlyTargetsState>;

function WeeklyScheduleDialog({
  data,
  scheduleOpen,
  setScheduleOpen,
  savingSchedule,
  selectedWeekday,
  setSelectedWeekday,
  scheduleDrafts,
  setScheduleDrafts,
  saveDailySchedule,
}: Pick<
  HourlyTargetsState,
  | "data"
  | "scheduleOpen"
  | "setScheduleOpen"
  | "savingSchedule"
  | "selectedWeekday"
  | "setSelectedWeekday"
  | "scheduleDrafts"
  | "setScheduleDrafts"
> & { saveDailySchedule: () => Promise<void> }) {
  return (
    <Dialog
      open={scheduleOpen}
      onOpenChange={(open) => {
        if (!savingSchedule) setScheduleOpen(open);
      }}
    >
      <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl border-border/70 bg-background p-0 shadow-2xl">
        <DialogHeader className="shrink-0 border-b border-border/60 bg-gradient-to-r from-sky-500/10 via-background to-violet-500/5 px-5 pb-4 pt-5">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <CalendarClock className="h-5 w-5 text-sky-500" />
            Weekly KG schedule
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            Select Monday–Saturday and set each hour's KG target per worker. Save each day separately; it repeats every
            week from today in Beirut time. Sunday is excluded, and previous days retain their history.
          </DialogDescription>
        </DialogHeader>
        <PressingHourlyTargetsDayPicker
          savingSchedule={savingSchedule}
          selectedWeekday={selectedWeekday}
          setSelectedWeekday={setSelectedWeekday}
        />
        <PressingHourlyTargetsSection
          savingSchedule={savingSchedule}
          scheduleDrafts={scheduleDrafts}
          selectedWeekday={selectedWeekday}
          setScheduleDrafts={setScheduleDrafts}
        />
        <DialogFooter className="shrink-0 flex-row gap-2 border-t border-border/60 bg-muted/20 px-5 py-4 sm:justify-end">
          <Button type="button" variant="outline" disabled={savingSchedule} onClick={() => setScheduleOpen(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={savingSchedule || !data?.canEdit} onClick={() => void saveDailySchedule()}>
            {savingSchedule
              ? "Saving…"
              : "Save " + (SCHEDULE_DAYS.find((day) => day.id === selectedWeekday)?.name ?? "day") + " schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Confirmed scans only; editable date-scoped hour targets are shared by P1/P2/P3.
 * No active shift schedule exists, so zero-scan completed hours stay neutral. */
export default function PressingHourlyTargets(props: {
  active: boolean;
  companyId: number;
  serverToday?: string;
  selectedDay?: string;
  onDayChange?: (day: string) => void;
  onDataChange?: (data: PressingHourlySnapshot | undefined, companyId: number) => void;
}) {
  const state = usePressingHourlyTargetsState(props);

  const { save, openDailySchedule, saveDailySchedule } = hourlyTargetActions(state);

  return (
    <section
      className="overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-sky-500/[0.035] shadow-[0_12px_38px_-22px_hsl(var(--factory-hue)_89%_48%_/_0.25)]"
      data-testid="pressing-hourly-targets"
    >
      <PressingHourlyTargetsHeader
        data={state.data}
        openDailySchedule={openDailySchedule}
        maxDay={state.maxDay}
        day={state.day}
        setDay={state.setDay}
        hourly={state.hourly}
        hours={state.hours}
        configured={state.configured}
        now={state.now}
        t={state.t}
      />
      {state.hourly.isError && (
        <p role="alert" className="p-4 text-sm text-destructive">
          Could not load hourly targets. Try Refresh.
        </p>
      )}
      {state.hourly.isLoading && <p className="p-4 text-sm text-muted-foreground">Loading hourly production…</p>}
      {state.data && (
        <PressingHourlyTargetsTable
          t={state.t}
          data={state.data}
          hours={state.hours}
          now={state.now}
          configured={state.configured}
          valueForHour={state.valueForHour}
          savingHour={state.savingHour}
          setDrafts={state.setDrafts}
          dirty={state.dirty}
          save={save}
          uniformBaseline={state.uniformBaseline}
        />
      )}
      <WeeklyScheduleDialog
        data={state.data}
        scheduleOpen={state.scheduleOpen}
        setScheduleOpen={state.setScheduleOpen}
        savingSchedule={state.savingSchedule}
        selectedWeekday={state.selectedWeekday}
        setSelectedWeekday={state.setSelectedWeekday}
        scheduleDrafts={state.scheduleDrafts}
        setScheduleDrafts={state.setScheduleDrafts}
        saveDailySchedule={saveDailySchedule}
      />
    </section>
  );
}
