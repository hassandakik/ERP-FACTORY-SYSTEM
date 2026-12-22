import { describe, expect, it } from "vitest";
import {
  calculateMachineDay,
  shiftWindow,
  type ShiftDay,
} from "../server/services/factory-attendance/machineDayCalculation";
import type { MachinePunch } from "../shared/factoryMachineAttendanceContract";

const day: ShiftDay = {
  workDate: "2026-12-12",
  timezone: "Asia/Beirut",
  dayKind: "work",
  startMinute: 480,
  endMinute: 1020,
  graceMinutes: 10,
  breakMinutes: 60,
  halfDayMinutes: 240,
};
const punch = (id: number, utc: string, punchState: number): MachinePunch => ({
  id: String(id),
  deviceId: 1,
  localAt: "2026-12-12 08:00:00",
  occurredAt: utc,
  punchState,
  verifyMode: 15,
});
const closed = Date.parse("2026-12-13T06:00:00Z");

describe("machine attendance shift calculation", () => {
  it("counts paired time, deducts fixed break once and isolates overtime", () => {
    const result = calculateMachineDay(
      day,
      [
        punch(1, "2026-12-12T06:15:00Z", 0),
        punch(2, "2026-12-12T10:00:00Z", 2),
        punch(3, "2026-12-12T11:00:00Z", 3),
        punch(4, "2026-12-12T16:00:00Z", 1),
      ],
      closed,
      true
    );
    expect(result).toMatchObject({
      status: "Late",
      complete: true,
      regularMinutes: 465,
      overtimeMinutes: 60,
      breakMinutes: 60,
      lateMinutes: 15,
    });
  });
  it("does not create absence or approve incomplete shifts", () => {
    expect(calculateMachineDay(day, [], closed, false)).toMatchObject({ status: "Pending", complete: false });
    expect(calculateMachineDay(day, [], closed, true)).toMatchObject({ status: "Absent", complete: true });
    expect(calculateMachineDay(day, [punch(1, "2026-12-12T06:00:00Z", 0)], closed, true)).toMatchObject({
      status: "Missing punch",
      complete: false,
      regularMinutes: null,
    });
  });
  it("attributes overnight scans to the shift start date", () => {
    const night = { ...day, startMinute: 22 * 60, endMinute: 6 * 60, breakMinutes: 30 };
    expect(shiftWindow(night)?.end).toBe(Date.parse("2026-12-13T04:00:00Z"));
    expect(
      calculateMachineDay(
        night,
        [punch(1, "2026-12-12T20:00:00Z", 0), punch(2, "2026-12-13T04:00:00Z", 1)],
        Date.parse("2026-12-13T08:00:00Z"),
        true
      )
    ).toMatchObject({ status: "Present", regularMinutes: 450, complete: true });
  });
  it("ignores a repeated direction within one minute; rejects invalid sequences", () => {
    expect(
      calculateMachineDay(
        day,
        [punch(1, "2026-12-12T06:00:00Z", 0), punch(2, "2026-12-12T06:00:20Z", 0), punch(3, "2026-12-12T15:00:00Z", 1)],
        closed,
        true
      )
    ).toMatchObject({ regularMinutes: 480, complete: true });
    expect(calculateMachineDay(day, [punch(1, "2026-12-12T06:00:00Z", 1)], closed, true)).toMatchObject({
      status: "Needs review",
      complete: false,
    });
  });
  it("does not classify holiday, leave or overlapping shift as absence", () => {
    expect(calculateMachineDay({ ...day, dayKind: "holiday" }, [], closed, false).status).toBe("Holiday");
    expect(calculateMachineDay({ ...day, dayKind: "leave" }, [], closed, false).status).toBe("Leave");
    expect(calculateMachineDay(day, [], closed, true, true).status).toBe("Needs review");
  });
});
