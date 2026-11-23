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
import { type PressingHourlySnapshot } from "./pressing-scanner/pressingHourlyKpi";
import {
  ENDPOINT,
  PressingHourlyTargetsSection,
  PressingHourlyTargetsSection2,
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
  ZONE,
  hourLabel,
  localHour,
  scheduleHourLabel,
  usePressingHourlyTargetsState,
} from "./usePressingHourlyTargetsState";
import { formatQuantity } from "@/lib/formatNumber";
import { PressingHourlyTargetsSection1 } from "./PressingHourlyTargetsSection1";
import { PressingHourlyTargetsSection3 } from "./PressingHourlyTargetsSection3";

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
  const {
    configured,
    data,
    day,
    dirty,
    hourly,
    hours,
    maxDay,
    now,
    savingHour,
    savingSchedule,
    scheduleDrafts,
    scheduleOpen,
    selectedWeekday,
    setDay,
    setDrafts,
    setSavingHour,
    setSavingSchedule,
    setScheduleDrafts,
    setScheduleOpen,
    setSelectedWeekday,
    t,
    toast,
    uniformBaseline,
    valueForHour,
  } = usePressingHourlyTargetsState(props);

  async function save(hour: string) {
    if (!data?.canEdit || savingHour) return;
    const raw = valueForHour(hour);
    const targetKgPerHour = Number(raw);
    if (!raw.trim() || !Number.isFinite(targetKgPerHour) || targetKgPerHour < 0 || targetKgPerHour > 100000) {
      toast({ title: "Invalid target", description: t("invalidTargetDescription"), variant: "destructive" });
      return;
    }
    setSavingHour(hour);
    try {
      const response = await fetch(ENDPOINT, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: data.day, hour: localHour(hour), targetKgPerHour }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || "Could not save hourly target");
      }
      await hourly.refetch();
      setDrafts((current) => {
        const next = { ...current };
        delete next[hour];
        return next;
      });
      toast({
        title: "Hourly target saved",
        description: hourLabel(hour) + " — " + formatQuantity(targetKgPerHour) + " KG per worker",
      });
    } catch (error) {
      toast({
        title: "Target not saved",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setSavingHour(null);
    }
  }

  function openDailySchedule() {
    if (!data?.canEdit) return;
    // Preload all six templates. Keep each weekday's draft in memory when
    // switching between tabs, and never derive it from the historical date.
    const draftsByDay: Record<string, Record<string, string>> = {};
    for (const weekday of SCHEDULE_DAYS) {
      const fields: Record<string, string> = {};
      for (const hour of SCHEDULE_HOURS) {
        const target = data.editableWeeklySchedulesKg?.[String(weekday.id)]?.[String(hour)] ?? uniformBaseline ?? 850;
        fields[String(hour)] = String(target);
      }
      draftsByDay[String(weekday.id)] = fields;
    }
    const todayName = new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE,
      weekday: "long",
    }).format(new Date(data.serverNow));
    setSelectedWeekday(SCHEDULE_DAYS.find((day) => day.name === todayName)?.id ?? 1);
    setScheduleDrafts(draftsByDay);
    setScheduleOpen(true);
  }

  async function saveDailySchedule() {
    if (!data?.canEdit || savingSchedule) return;
    const targetsKg: number[] = [];
    const selectedFields = scheduleDrafts[String(selectedWeekday)] ?? {};
    for (const hour of SCHEDULE_HOURS) {
      const raw = selectedFields[String(hour)] ?? "";
      const kg = Number(raw);
      if (!raw.trim() || !Number.isFinite(kg) || kg < 0 || kg > 100000) {
        toast({
          title: "Invalid daily schedule",
          description: scheduleHourLabel(hour) + ": enter a target between 0 and 100,000 KG.",
          variant: "destructive",
        });
        return;
      }
      targetsKg.push(kg);
    }
    setSavingSchedule(true);
    try {
      const response = await fetch(ENDPOINT + "/daily-schedule", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekday: selectedWeekday, targetsKg }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || "Could not save recurring daily schedule");
      }
      await hourly.refetch();
      const weekdayName = SCHEDULE_DAYS.find((day) => day.id === selectedWeekday)?.name ?? "Selected day";
      toast({
        title: weekdayName + " schedule saved",
        description:
          "The hourly targets repeat every " + weekdayName + " from today onward. You can now select another day.",
      });
    } catch (error) {
      toast({
        title: "Daily schedule not saved",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setSavingSchedule(false);
    }
  }

  return (
    <section
      className="overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-sky-500/[0.035] shadow-[0_12px_38px_-22px_hsl(var(--factory-hue)_89%_48%_/_0.25)]"
      data-testid="pressing-hourly-targets"
    >
      <PressingHourlyTargetsSection1
        data={data}
        openDailySchedule={openDailySchedule}
        maxDay={maxDay}
        day={day}
        setDay={setDay}
        hourly={hourly}
        hours={hours}
        configured={configured}
        now={now}
        t={t}
      />
      {hourly.isError && (
        <p role="alert" className="p-4 text-sm text-destructive">
          Could not load hourly targets. Try Refresh.
        </p>
      )}
      {hourly.isLoading && <p className="p-4 text-sm text-muted-foreground">Loading hourly production…</p>}
      {data && (
        <PressingHourlyTargetsSection3
          t={t}
          data={data}
          hours={hours}
          now={now}
          configured={configured}
          valueForHour={valueForHour}
          savingHour={savingHour}
          setDrafts={setDrafts}
          dirty={dirty}
          save={save}
          uniformBaseline={uniformBaseline}
        />
      )}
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
              Select Monday–Saturday and set each hour's KG target per worker. Save each day separately; it repeats
              every week from today in Beirut time. Sunday is excluded, and previous days retain their history.
            </DialogDescription>
          </DialogHeader>
          <PressingHourlyTargetsSection2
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
    </section>
  );
}
