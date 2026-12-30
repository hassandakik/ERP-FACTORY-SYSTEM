// Extracted from ./PressingHourlyTargets.tsx: saving an hour target and the weekly KG schedule.
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { type PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import {
  ENDPOINT,
  SCHEDULE_DAYS,
  SCHEDULE_HOURS,
  hourLabel,
  localHour,
  scheduleHourLabel,
  type usePressingHourlyTargetsState,
} from "./usePressingHourlyTargetsState";
import { formatQuantity } from "@/lib/format";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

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
    throw new Error(result.message || factoryProductionText("factory-production.couldNotSaveHourly"));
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
    throw new Error(result.message || factoryProductionText("factory-production.couldNotSaveRecurring"));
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
    timeZone: PRESSING_TIME_ZONE,
    weekday: "long",
  }).format(new Date(serverNow));
  return SCHEDULE_DAYS.find((day) => day.day === todayName)?.id ?? 1;
}

function errorDescription(error: unknown) {
  return error instanceof Error ? error.message : factoryProductionText("factory-production.unknownError");
}

async function saveDailySchedule(state: HourlyTargetsState) {
  const { data, hourly, toast, savingSchedule, scheduleDrafts, selectedWeekday, setSavingSchedule } = state;
  if (!data?.canEdit || savingSchedule) return;
  const targets = scheduleTargets(scheduleDrafts[String(selectedWeekday)] ?? {});
  if ("invalidHour" in targets) {
    toast({
      title: factoryProductionText("factory-production.invalidDailySchedule"),
      description: factoryProductionText("factory-production.enterATargetBetween", {
        scheduleHourLabel: String(scheduleHourLabel(targets.invalidHour)),
      }),
      variant: "destructive",
    });
    return;
  }
  setSavingSchedule(true);
  try {
    await putDailySchedule(selectedWeekday, targets.targetsKg);
    await hourly.refetch();
    const weekdayName =
      SCHEDULE_DAYS.find((day) => day.id === selectedWeekday)?.name ??
      factoryProductionText("factory-production.selectedDay");
    toast({
      title: factoryProductionText("factory-production.scheduleSaved", { weekdayName: String(weekdayName) }),
      description: factoryProductionText("factory-production.theHourlyTargetsRepeat", {
        weekdayName: String(weekdayName),
      }),
    });
  } catch (error) {
    toast({
      title: factoryProductionText("factory-production.dailyScheduleNotSaved"),
      description: errorDescription(error),
      variant: "destructive",
    });
  } finally {
    setSavingSchedule(false);
  }
}

export function hourlyTargetActions(state: HourlyTargetsState) {
  const { data, hourly, toast, t, valueForHour, savingHour, setSavingHour, setDrafts } = state;

  async function save(hour: string) {
    if (!data?.canEdit || savingHour) return;
    const raw = valueForHour(hour);
    const targetKgPerHour = Number(raw);
    if (isInvalidTargetKg(raw, targetKgPerHour)) {
      toast({
        title: factoryProductionText("factory-production.invalidTarget"),
        description: t("invalidTargetDescription"),
        variant: "destructive",
      });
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
        title: factoryProductionText("factory-production.hourlyTargetSaved"),
        description: factoryProductionText("factory-production.kgPerWorker", {
          hourLabel: String(hourLabel(hour)),
          targetKgPerHour: String(formatQuantity(targetKgPerHour)),
        }),
      });
    } catch (error) {
      toast({
        title: factoryProductionText("factory-production.targetNotSaved"),
        description: errorDescription(error),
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
    const draftsByDay = weeklyScheduleDrafts(data, state.uniformBaseline);
    state.setSelectedWeekday(scheduleWeekdayOf(data.serverNow));
    state.setScheduleDrafts(draftsByDay);
    state.setScheduleOpen(true);
  }

  return { save, openDailySchedule, saveDailySchedule: () => saveDailySchedule(state) };
}
