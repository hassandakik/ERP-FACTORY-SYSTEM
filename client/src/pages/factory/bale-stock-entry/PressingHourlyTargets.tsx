import { CalendarClock } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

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
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Dialog
      open={scheduleOpen}
      onOpenChange={(open) => {
        if (!savingSchedule) setScheduleOpen(open);
      }}
    >
      <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl border-border/70 bg-background p-0 shadow-2xl">
        <DialogHeader className="shrink-0 border-b border-border/60 bg-muted/20 px-4 pb-4 pt-5 sm:px-5">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <CalendarClock className="h-5 w-5 text-info-soft-foreground" />
            {mt("factory-production.weeklyKgSchedule")}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            {mt("factory-production.selectMondaySaturdayAnd")}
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
        <DialogFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/60 bg-muted/20 px-4 py-4 sm:flex-row sm:justify-end sm:px-5">
          <Button type="button" variant="outline" disabled={savingSchedule} onClick={() => setScheduleOpen(false)}>
            {mt("factory-production.cancel")}
          </Button>
          <Button type="button" disabled={savingSchedule || !data?.canEdit} onClick={() => void saveDailySchedule()}>
            {savingSchedule
              ? mt("factory-production.saving")
              : mt("factory-production.saveDaySchedule", {
                  day: SCHEDULE_DAYS.find((day) => day.id === selectedWeekday)?.name ?? "",
                })}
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
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const state = usePressingHourlyTargetsState(props);

  const { save, openDailySchedule, saveDailySchedule } = hourlyTargetActions(state);

  return (
    <section
      className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm"
      data-testid="pressing-hourly-targets"
    >
      <PressingHourlyTargetsHeader
        navigationActive={props.active && !state.savingHour && !state.scheduleOpen && !state.hours.some(state.dirty)}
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
        <ErrorState
          description={mt("factory-production.couldNotLoadHourly")}
          actionLabel={mt("factory-production.retry")}
          onAction={() => void state.hourly.refetch()}
        />
      )}
      {state.hourly.isLoading && <LoadingState title={mt("factory-production.loadingHourlyProduction")} />}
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
