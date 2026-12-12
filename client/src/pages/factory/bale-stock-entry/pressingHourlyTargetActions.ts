// Extracted from ./PressingHourlyTargets.tsx: saving an hour target and the weekly KG schedule.
import { type PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import {
  ENDPOINT,
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
  ZONE,
  hourLabel,
  localHour,
  scheduleHourLabel,
  type usePressingHourlyTargetsState,
} from "./usePressingHourlyTargetsState";
import { formatQuantity } from "@/lib/formatNumber";

type HourlyTargetsState = ReturnType<typeof usePressingHourlyTargetsState>;

function isInvalidTargetKg(raw: string, kg: number): boolean {
  return !raw.trim() || !Number.isFinite(kg) || kg < 0 || kg > 100000;
}

async function putHourTarget(data: PressingHourlySnapshot, hour: string, targetKgPerHour: number) {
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
}

async function putDailySchedule(selectedWeekday: number, targetsKg: number[]) {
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
}

/** Preloaded drafts for all six weekday templates (saved schedule, else the uniform baseline, else 850). */
function weeklyScheduleDrafts(data: PressingHourlySnapshot, uniformBaseline: number | null) {
  const draftsByDay: Record<string, Record<string, string>> = {};
  for (const weekday of SCHEDULE_DAYS) {
    const fields: Record<string, string> = {};
    for (const hour of SCHEDULE_HOURS) {
      const target = data.editableWeeklySchedulesKg?.[String(weekday.id)]?.[String(hour)] ?? uniformBaseline ?? 850;
      fields[String(hour)] = String(target);
    }
    draftsByDay[String(weekday.id)] = fields;
  }
  return draftsByDay;
}

/** The day's hour targets in schedule order, or the first hour whose entry is invalid. */
function scheduleTargets(selectedFields: Record<string, string>): { targetsKg: number[] } | { invalidHour: number } {
  const targetsKg: number[] = [];
  for (const hour of SCHEDULE_HOURS) {
    const raw = selectedFields[String(hour)] ?? "";
    const kg = Number(raw);
    if (isInvalidTargetKg(raw, kg)) return { invalidHour: hour };
    targetsKg.push(kg);
  }
  return { targetsKg };
}

/** The schedule weekday id of the server's current date in Beirut (Monday when it is Sunday). */
function scheduleWeekdayOf(serverNow: PressingHourlySnapshot["serverNow"]): number {
  const todayName = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE,
    weekday: "long",
  }).format(new Date(serverNow));
  return SCHEDULE_DAYS.find((day) => day.name === todayName)?.id ?? 1;
}

function errorDescription(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error";
}

export function hourlyTargetActions(state: HourlyTargetsState) {
  const { data, hourly, toast, t, valueForHour, savingHour, setSavingHour, setDrafts } = state;

  async function save(hour: string) {
    if (!data?.canEdit || savingHour) return;
    const raw = valueForHour(hour);
    const targetKgPerHour = Number(raw);
    if (isInvalidTargetKg(raw, targetKgPerHour)) {
      toast({ title: "Invalid target", description: t("invalidTargetDescription"), variant: "destructive" });
      return;
    }
    setSavingHour(hour);
    try {
      await putHourTarget(data, hour, targetKgPerHour);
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
      toast({ title: "Target not saved", description: errorDescription(error), variant: "destructive" });
    } finally {
      setSavingHour(null);
    }
  }

  function openDailySchedule() {
    if (!data?.canEdit) return;
    // Preload all six templates. Keep each weekday's draft in memory when
    // switching between tabs, and never derive it from the historical date.
    const draftsByDay = weeklyScheduleDrafts(data, state.uniformBaseline);
    state.setSelectedWeekday(scheduleWeekdayOf(data.serverNow));
    state.setScheduleDrafts(draftsByDay);
    state.setScheduleOpen(true);
  }

  async function saveDailySchedule() {
    const { savingSchedule, scheduleDrafts, selectedWeekday, setSavingSchedule } = state;
    if (!data?.canEdit || savingSchedule) return;
    const targets = scheduleTargets(scheduleDrafts[String(selectedWeekday)] ?? {});
    if ("invalidHour" in targets) {
      toast({
        title: "Invalid daily schedule",
        description: scheduleHourLabel(targets.invalidHour) + ": enter a target between 0 and 100,000 KG.",
        variant: "destructive",
      });
      return;
    }
    setSavingSchedule(true);
    try {
      await putDailySchedule(selectedWeekday, targets.targetsKg);
      await hourly.refetch();
      const weekdayName = SCHEDULE_DAYS.find((day) => day.id === selectedWeekday)?.name ?? "Selected day";
      toast({
        title: weekdayName + " schedule saved",
        description:
          "The hourly targets repeat every " + weekdayName + " from today onward. You can now select another day.",
      });
    } catch (error) {
      toast({ title: "Daily schedule not saved", description: errorDescription(error), variant: "destructive" });
    } finally {
      setSavingSchedule(false);
    }
  }

  return { save, openDailySchedule, saveDailySchedule };
}
