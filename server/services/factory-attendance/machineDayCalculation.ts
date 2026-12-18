import type { MachineDayCalculation, MachinePunch } from "@shared/factoryMachineAttendanceContract";
import { createAttendanceTimeResolver } from "./taPushProtocol";

const MINUTE = 60_000;
export const EARLY_CAPTURE_MINUTES = 120;
export const LATE_CAPTURE_MINUTES = 180;

export type ShiftDay = {
  workDate: string;
  timezone: string;
  dayKind: string;
  startMinute: number;
  endMinute: number;
  graceMinutes: number;
  breakMinutes: number;
  halfDayMinutes: number;
};
export function addCalendarDays(date: string, count: number): string {
  const epoch = Date.parse(date + "T00:00:00Z");
  return new Date(epoch + count * 86_400_000).toISOString().slice(0, 10);
}

function wallTime(date: string, minute: number) {
  const hour = String(Math.floor(minute / 60)).padStart(2, "0");
  const mins = String(minute % 60).padStart(2, "0");
  return date + " " + hour + ":" + mins + ":00";
}
export function shiftWindow(day: ShiftDay) {
  const resolve = createAttendanceTimeResolver(day.timezone);
  const next = day.endMinute < day.startMinute ? addCalendarDays(day.workDate, 1) : day.workDate;
  const start = resolve(wallTime(day.workDate, day.startMinute));
  const end = resolve(wallTime(next, day.endMinute));
  if (!start || !end || end <= start) return null;
  return {
    start: start.getTime(),
    end: end.getTime(),
    captureStart: start.getTime() - EARLY_CAPTURE_MINUTES * MINUTE,
    captureEnd: end.getTime() + LATE_CAPTURE_MINUTES * MINUTE,
  };
}

export function enumerateDates(from: string, to: string, maxDays = 31) {
  const result: string[] = [];
  if (from > to) throw new Error("Start date must be before end date");
  for (let date = from; date <= to; date = addCalendarDays(date, 1)) {
    if (result.length === maxDays) throw new Error("Choose a period of no more than " + maxDays + " days");
    result.push(date);
  }
  return result;
}

type Interval = { start: number; end: number };
function punchDirection(code: number) {
  if ([0, 3, 4].includes(code)) return "in";
  if ([1, 2, 5].includes(code)) return "out";
  return null;
}
function floorMinutes(ms: number) {
  return Math.max(0, Math.floor(ms / MINUTE));
}
function overlap(interval: Interval, from: number, to: number) {
  return Math.max(0, Math.min(interval.end, to) - Math.max(interval.start, from));
}
export function calculateMachineDay(
  day: ShiftDay,
  input: readonly MachinePunch[],
  now: number,
  devicesReconciled: boolean,
  windowConflict = false
): MachineDayCalculation {
  const window = shiftWindow(day);
  const issues: string[] = [];
  const empty: MachineDayCalculation = {
    status: "Pending",
    clockIn: null,
    clockOut: null,
    workedMinutes: null,
    regularMinutes: null,
    overtimeMinutes: null,
    lateMinutes: null,
    earlyMinutes: null,
    breakMinutes: null,
    shiftStartAt: window ? new Date(window.start).toISOString() : null,
    shiftEndAt: window ? new Date(window.end).toISOString() : null,
    complete: false,
    issues,
    scans: [],
  };
  if (!window || windowConflict) {
    issues.push(windowConflict ? "Overlapping shift capture windows" : "Shift time is ambiguous or nonexistent");
    return { ...empty, status: "Needs review" };
  }
  const scans = input
    .filter((scan) => {
      if (scan.occurredAt) {
        const at = Date.parse(scan.occurredAt);
        return at >= window.captureStart && at <= window.captureEnd;
      }
      // A wall time that could not be normalized is never silently discarded.
      return (
        scan.localAt.slice(0, 10) >= day.workDate &&
        scan.localAt.slice(0, 10) <= addCalendarDays(day.workDate, day.endMinute < day.startMinute ? 1 : 0)
      );
    })
    .sort((a, b) => (a.occurredAt ?? a.localAt).localeCompare(b.occurredAt ?? b.localAt) || a.id.localeCompare(b.id));
  empty.scans = scans;
  if (day.dayKind !== "work") {
    const status = day.dayKind === "leave" ? "Leave" : day.dayKind === "holiday" ? "Holiday" : "Rest";
    if (scans.length)
      return { ...empty, status: "Needs review", issues: ["Scans exist on an off day; review manually"] };
    return {
      ...empty,
      status,
      complete: now >= window.end,
      workedMinutes: 0,
      regularMinutes: 0,
      overtimeMinutes: 0,
      breakMinutes: 0,
    };
  }
  if (!devicesReconciled) issues.push("Device not recently synchronized; absences and payroll require review");
  const closed = now >= window.captureEnd;
  if (!scans.length) {
    return {
      ...empty,
      status: closed && devicesReconciled ? "Absent" : "Pending",
      complete: closed && devicesReconciled,
      workedMinutes: closed && devicesReconciled ? 0 : null,
      regularMinutes: closed && devicesReconciled ? 0 : null,
      overtimeMinutes: closed && devicesReconciled ? 0 : null,
    };
  }
  let open: number | null = null;
  let lastDirection: "in" | "out" | null = null;
  let lastTime = -Infinity;
  let firstIn: number | null = null;
  let lastOut: number | null = null;
  const intervals: Interval[] = [];
  let invalid = false;
  for (const scan of scans) {
    const direction = punchDirection(scan.punchState);
    const at = scan.occurredAt ? Date.parse(scan.occurredAt) : NaN;
    if (!direction || !Number.isFinite(at) || at > now) {
      invalid = true;
      continue;
    }
    if (direction === lastDirection && at - lastTime <= MINUTE) continue;
    if (direction === "in") {
      if (open !== null) invalid = true;
      else {
        open = at;
        firstIn ??= at;
      }
    } else if (open === null || at <= open) invalid = true;
    else {
      intervals.push({ start: open, end: at });
      lastOut = at;
      open = null;
    }
    lastDirection = direction;
    lastTime = at;
  }
  const base = {
    ...empty,
    clockIn: firstIn !== null ? new Date(firstIn).toISOString() : null,
    clockOut: lastOut !== null ? new Date(lastOut).toISOString() : null,
    lateMinutes: firstIn === null ? null : floorMinutes(firstIn - window.start),
    earlyMinutes: lastOut === null ? null : floorMinutes(window.end - lastOut),
  };
  if (invalid)
    return { ...base, status: "Needs review", issues: [...issues, "Unpaired, ambiguous or unsupported scan sequence"] };
  if (open !== null || intervals.length === 0 || firstIn === null || lastOut === null) {
    return {
      ...base,
      status: closed
        ? "Missing punch"
        : base.lateMinutes !== null && base.lateMinutes > day.graceMinutes
          ? "Late"
          : "Present",
      issues: [...issues, "Check-out is incomplete"],
    };
  }
  const grossMs = intervals.reduce((sum, interval) => sum + (interval.end - interval.start), 0);
  const recordedBreakMs = Math.max(0, lastOut - firstIn - grossMs);
  const additionalBreakMs = Math.max(0, day.breakMinutes * MINUTE - recordedBreakMs);
  // Early time is not payable automatically. Overtime is only after the assigned shift.
  const regularMs = intervals.reduce((sum, interval) => sum + overlap(interval, window.start, window.end), 0);
  const overtimeMs = intervals.reduce((sum, interval) => sum + overlap(interval, window.end, window.captureEnd), 0);
  const regularAfterBreak = Math.max(0, regularMs - additionalBreakMs);
  const overtimeAfterBreak = Math.max(0, overtimeMs - Math.max(0, additionalBreakMs - regularMs));
  const regularMinutes = floorMinutes(regularAfterBreak);
  const overtimeMinutes = floorMinutes(overtimeAfterBreak);
  const workedMinutes = floorMinutes(Math.max(0, grossMs - additionalBreakMs));
  if (regularAfterBreak === 0)
    return { ...base, status: "Needs review", issues: [...issues, "No work inside the scheduled shift"] };
  const status =
    day.halfDayMinutes > 0 && regularMinutes < day.halfDayMinutes
      ? "Half Day"
      : base.lateMinutes !== null && base.lateMinutes > day.graceMinutes
        ? "Late"
        : "Present";
  return {
    ...base,
    status,
    workedMinutes,
    regularMinutes,
    overtimeMinutes,
    breakMinutes: floorMinutes(recordedBreakMs + additionalBreakMs),
    complete: closed && devicesReconciled,
  };
}
