import {
  recurrenceSchema,
  type ScheduleRecurrence,
  SCHEDULE_LIMITS as L,
} from "@shared/reportBuilder/scheduleCommands";
function localParts(d: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const n = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: n("year"),
    month: n("month"),
    day: n("day"),
    hour: n("hour"),
    minute: n("minute"),
    second: n("second"),
  };
}
function wallMs(p: ReturnType<typeof localParts>) {
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
function resolveWall(day: Date, hour: number, minute: number, zone: string): Date | null {
  const target = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute);
  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 6) {
    const instant = target + hours * 3600000;
    offsets.add(wallMs(localParts(new Date(instant), zone)) - instant);
  }
  const possible = [...offsets]
    .map((offset) => target - offset)
    .filter((instant) => wallMs(localParts(new Date(instant), zone)) === target)
    .sort((a, b) => a - b);
  // DST gap: skip nonexistent local minute. Fold: first occurrence only.
  return possible.length ? new Date(possible[0]) : null;
}
function matchesRecurrence(day: Date, recurrence: ScheduleRecurrence): boolean {
  if (recurrence.frequency === "weekly") return recurrence.weekdays.includes(day.getUTCDay());
  if (recurrence.frequency !== "monthly") return true;
  const last = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
  // Explicit numeric day skips months that do not contain that day.
  return day.getUTCDate() === (recurrence.day === "last" ? last : recurrence.day);
}
export function nextScheduleOccurrence(raw: ScheduleRecurrence, zone: string, after: Date): Date {
  const recurrence = recurrenceSchema.parse(raw);
  if (!Number.isFinite(after.getTime())) throw Error("Invalid schedule instant");
  const local = localParts(after, zone);
  const [hour, minute] = recurrence.time.split(":").map(Number);
  const start = Date.UTC(local.year, local.month - 1, local.day);
  for (let i = 0; i < 370; i++) {
    const day = new Date(start + i * 86400000);
    if (!matchesRecurrence(day, recurrence)) continue;
    const instant = resolveWall(day, hour, minute, zone);
    if (instant && instant > after) return instant;
  }
  throw Error("No supported occurrence within scheduling horizon");
}
export function dueScheduleOccurrence(recurrence: ScheduleRecurrence, zone: string, next: Date, now: Date) {
  if (next > now) return null;
  const earliest = new Date(now.getTime() - L.catchupHours * 3600000);
  // Skip old backlog without enumerating every missed day.
  const candidate = next < earliest ? nextScheduleOccurrence(recurrence, zone, new Date(earliest.getTime() - 1)) : next;
  if (candidate > now) return { scheduledFor: null, nextRunAt: candidate, skippedBacklog: true };
  return {
    scheduledFor: candidate,
    nextRunAt: nextScheduleOccurrence(recurrence, zone, candidate),
    skippedBacklog: next < earliest,
  };
}
