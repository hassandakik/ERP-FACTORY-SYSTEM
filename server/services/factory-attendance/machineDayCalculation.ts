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

type ShiftWindow = NonNullable<ReturnType<typeof shiftWindow>>;

function pendingCalculation(window: ShiftWindow | null): MachineDayCalculation {
  return {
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
    issues: [],
    scans: [],
  };
}

/** Scans of the capture window in time order. */
function scansInWindow(day: ShiftDay, window: ShiftWindow, input: readonly MachinePunch[]): MachinePunch[] {
  return input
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
}

function offDayCalculation(empty: MachineDayCalculation, dayKind: string, ended: boolean): MachineDayCalculation {
  if (empty.scans.length)
    return { ...empty, status: "Needs review", issues: ["Scans exist on an off day; review manually"] };
  return {
    ...empty,
    status: dayKind === "leave" ? "Leave" : dayKind === "holiday" ? "Holiday" : "Rest",
    complete: ended,
    workedMinutes: 0,
    regularMinutes: 0,
    overtimeMinutes: 0,
    breakMinutes: 0,
  };
}

/** Pairs IN and OUT scans; `invalid` marks any sequence that cannot be paired with certainty. */
function pairScans(scans: readonly MachinePunch[], now: number) {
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
  return { stillOpen: open !== null, firstIn, lastOut, intervals, invalid };
}

/** Payable time of paired scans. Early time is not paid; overtime is only time after the assigned shift. */
function payableTime(day: ShiftDay, window: ShiftWindow, intervals: readonly Interval[], spanMs: number) {
  const grossMs = intervals.reduce((sum, interval) => sum + (interval.end - interval.start), 0);
  const recordedBreakMs = Math.max(0, spanMs - grossMs);
  const additionalBreakMs = Math.max(0, day.breakMinutes * MINUTE - recordedBreakMs);
  const regularMs = intervals.reduce((sum, interval) => sum + overlap(interval, window.start, window.end), 0);
  const overtimeMs = intervals.reduce((sum, interval) => sum + overlap(interval, window.end, window.captureEnd), 0);
  const regularAfterBreak = Math.max(0, regularMs - additionalBreakMs);
  const overtimeAfterBreak = Math.max(0, overtimeMs - Math.max(0, additionalBreakMs - regularMs));
  return {
    insideShift: regularAfterBreak > 0,
    minutes: {
      workedMinutes: floorMinutes(Math.max(0, grossMs - additionalBreakMs)),
      regularMinutes: floorMinutes(regularAfterBreak),
      overtimeMinutes: floorMinutes(overtimeAfterBreak),
      breakMinutes: floorMinutes(recordedBreakMs + additionalBreakMs),
    },
  };
}

/** A work day with at least one scan. */
function workedDayCalculation(
  day: ShiftDay,
  window: ShiftWindow,
  empty: MachineDayCalculation,
  now: number,
  devicesReconciled: boolean
): MachineDayCalculation {
  const closed = now >= window.captureEnd;
  const { stillOpen, firstIn, lastOut, intervals, invalid } = pairScans(empty.scans, now);
  const lateMinutes = firstIn === null ? null : floorMinutes(firstIn - window.start);
  const base: MachineDayCalculation = {
    ...empty,
    clockIn: firstIn !== null ? new Date(firstIn).toISOString() : null,
    clockOut: lastOut !== null ? new Date(lastOut).toISOString() : null,
    lateMinutes,
    earlyMinutes: lastOut === null ? null : floorMinutes(window.end - lastOut),
  };
  const review = (issue: string): MachineDayCalculation => ({
    ...base,
    status: "Needs review",
    issues: [...base.issues, issue],
  });
  if (invalid) return review("Unpaired, ambiguous or unsupported scan sequence");
  const arrival = lateMinutes !== null && lateMinutes > day.graceMinutes ? "Late" : "Present";
  if (stillOpen || intervals.length === 0 || firstIn === null || lastOut === null) {
    return {
      ...base,
      status: closed ? "Missing punch" : arrival,
      issues: [...base.issues, "Check-out is incomplete"],
    };
  }
  const { insideShift, minutes } = payableTime(day, window, intervals, lastOut - firstIn);
  if (!insideShift) return review("No work inside the scheduled shift");
  const halfDay = day.halfDayMinutes > 0 && minutes.regularMinutes < day.halfDayMinutes;
  return { ...base, ...minutes, status: halfDay ? "Half Day" : arrival, complete: closed && devicesReconciled };
}

export function calculateMachineDay(
  day: ShiftDay,
  input: readonly MachinePunch[],
  now: number,
  devicesReconciled: boolean,
  windowConflict = false
): MachineDayCalculation {
  const window = shiftWindow(day);
  const pending = pendingCalculation(window);
  if (!window || windowConflict) {
    const issue = windowConflict ? "Overlapping shift capture windows" : "Shift time is ambiguous or nonexistent";
    return { ...pending, status: "Needs review", issues: [issue] };
  }
  const empty = { ...pending, scans: scansInWindow(day, window, input) };
  if (day.dayKind !== "work") return offDayCalculation(empty, day.dayKind, now >= window.end);
  if (!devicesReconciled) empty.issues = ["Device not recently synchronized; absences and payroll require review"];
  if (empty.scans.length) return workedDayCalculation(day, window, empty, now, devicesReconciled);
  if (now < window.captureEnd || !devicesReconciled) return empty;
  return { ...empty, status: "Absent", complete: true, workedMinutes: 0, regularMinutes: 0, overtimeMinutes: 0 };
}
