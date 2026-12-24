/** Working-day and working-hour arithmetic on calendar dates (YYYY-MM-DD), independent of the server timezone. */
import type { IntelligenceConfig } from "./config";

type Schedule = IntelligenceConfig["schedule"];
const DAY_MS = 86_400_000;
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);

export function addDays(day: string, count: number): string {
  return new Date(noon(day) + count * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((noon(to) - noon(from)) / DAY_MS);
}

export function weekdayOf(day: string): number {
  return new Date(noon(day)).getUTCDay();
}

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

export function monthStart(day: string): string {
  return `${monthOf(day)}-01`;
}

export function monthEnd(day: string): string {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0, 12)).toISOString().slice(0, 10);
}

/** Monday of the week the day belongs to. */
export function weekStart(day: string): string {
  return addDays(day, -((weekdayOf(day) + 6) % 7));
}

export function isWorkday(day: string, schedule: Schedule): boolean {
  return schedule.workdays.includes(weekdayOf(day)) && !schedule.holidays.includes(day);
}

export function countWorkdays(from: string, to: string, schedule: Schedule): number {
  let count = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) if (isWorkday(day, schedule)) count += 1;
  return count;
}

export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

export const NAMED_PERIODS = [
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
  "this_year",
  "last_year",
] as const;
export type NamedPeriod = (typeof NAMED_PERIODS)[number];

const yearSpan = (year: number, to = `${year}-12-31`) => ({ from: `${year}-01-01`, to });
const yearOf = (day: string) => Number(day.slice(0, 4));

const PERIOD_RANGE: Record<NamedPeriod, (today: string) => { from: string; to: string }> = {
  today: (today) => ({ from: today, to: today }),
  yesterday: (today) => ({ from: addDays(today, -1), to: addDays(today, -1) }),
  this_week: (today) => ({ from: weekStart(today), to: today }),
  last_week: (today) => ({ from: addDays(weekStart(today), -7), to: addDays(weekStart(today), -1) }),
  this_month: (today) => ({ from: monthStart(today), to: today }),
  last_month: (today) => {
    const end = addDays(monthStart(today), -1);
    return { from: monthStart(end), to: end };
  },
  this_year: (today) => yearSpan(yearOf(today), today),
  last_year: (today) => yearSpan(yearOf(today) - 1),
};

/** A named period in the factory's own calendar: running periods end today, past ones are complete. */
export const namedPeriod = (name: NamedPeriod, today: string) => PERIOD_RANGE[name](today);

/** The period of the same length that ends the day before `from`. */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  return { from: addDays(from, -(daysBetween(from, to) + 1)), to: addDays(from, -1) };
}

const sameDayNextTo = (day: string, year: number) => {
  const moved = `${year}${day.slice(4)}`;
  return day.endsWith("-02-29") ? `${year}-02-28` : moved;
};

function lastWorkday(day: string, schedule: Schedule) {
  for (let back = 1; back <= 14; back += 1)
    if (isWorkday(addDays(day, -back), schedule)) return { from: addDays(day, -back), to: addDays(day, -back) };
  return previousPeriod(day, day);
}

/** The same days of the month before; a whole month is compared with a whole month. */
function monthBefore(from: string, to: string) {
  const end = addDays(from, -1);
  const start = monthStart(end);
  const same = addDays(start, daysBetween(from, to));
  return { from: start, to: to === monthEnd(to) || same > end ? end : same };
}

/**
 * The earlier period a reader would compare with: the last working day for one day, the same weekdays of
 * the week before, the same days of the month or year before, otherwise the same number of days before.
 */
export function comparisonPeriod(from: string, to: string, schedule: Schedule): { from: string; to: string } {
  if (from === to) return lastWorkday(from, schedule);
  if (daysBetween(from, to) < 7) return { from: addDays(from, -7), to: addDays(to, -7) };
  if (from === monthStart(from) && monthOf(from) === monthOf(to)) return monthBefore(from, to);
  if (from.endsWith("-01-01") && yearOf(from) === yearOf(to))
    return { from: `${yearOf(from) - 1}-01-01`, to: sameDayNextTo(to, yearOf(to) - 1) };
  return previousPeriod(from, to);
}

/** Productive minutes in a full day. */
export function scheduledMinutes(schedule: Schedule): number {
  return schedule.endMinute - schedule.startMinute - schedule.breakMinutes;
}

/** Productive minutes elapsed at `minuteNow`; breaks are spread evenly because their time is not recorded. */
export function elapsedMinutes(schedule: Schedule, minuteNow: number): number {
  const span = schedule.endMinute - schedule.startMinute;
  const clock = Math.min(Math.max(minuteNow - schedule.startMinute, 0), span);
  return (clock * scheduledMinutes(schedule)) / span;
}

/** Clock minute at which `productive` minutes of the day have passed, or null after the day ends. */
export function clockMinuteFor(schedule: Schedule, productive: number): number | null {
  const total = scheduledMinutes(schedule);
  if (productive > total) return null;
  return schedule.startMinute + (productive * (schedule.endMinute - schedule.startMinute)) / total;
}

export function formatMinute(minute: number): string {
  const rounded = Math.ceil(minute);
  return `${String(Math.floor(rounded / 60)).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}`;
}
