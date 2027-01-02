import { it, expect } from "vitest";
import {
  closedAttendanceDays,
  manualAttendanceNote,
  NO_SCAN_NOTE,
} from "../server/services/factory-attendance/automaticAbsence";
import { usesScanAttendance } from "../shared/beirutAttendance";
import {
  attendanceDefaults,
  dailyAttendanceChanges,
} from "../client/src/pages/factory/factoryattendance/dailyAttendanceChanges";

it("never closes before Beirut midnight or before rollout", () => {
  expect(closedAttendanceDays(new Date("2027-01-03T22:00:00Z"))).toEqual([]);
  expect(closedAttendanceDays(new Date("2027-01-04T21:59:59Z"))).toEqual([]);
  expect(closedAttendanceDays(new Date("2027-01-04T22:00:00Z"))).toEqual(["2027-01-04"]);
  expect(closedAttendanceDays(new Date("2027-07-01T20:59:59Z"))[0]).toBe("2027-06-30");
  expect(closedAttendanceDays(new Date("2027-07-01T21:00:00Z"))[0]).toBe("2027-07-01");
});
it("catches up missed local dates across a daylight saving transition", () => {
  expect(closedAttendanceDays(new Date("2027-03-29T00:00:00Z")).slice(0, 3)).toEqual([
    "2027-03-28",
    "2027-03-27",
    "2027-03-26",
  ]);
});
it("manual attendance takes precedence over later uploads", () => {
  expect(manualAttendanceNote(12, NO_SCAN_NOTE)).toBeNull();
  expect(manualAttendanceNote(12, "Confirmed")).toBe("Confirmed");
  expect(manualAttendanceNote(13, NO_SCAN_NOTE)).toBe(NO_SCAN_NOTE);
});
it("only saves selected rows on a new Beirut sheet", () => {
  const date = "2027-01-04";
  const workers = [{ id: 1 }, { id: 2 }];
  const map = attendanceDefaults(workers, usesScanAttendance(12, date));
  map[1] = "Leave";
  expect(dailyAttendanceChanges({ workers, attendance: [] }, date, map, {}).map((r) => r.workerId)).toEqual([1]);
  expect(attendanceDefaults(workers, usesScanAttendance(13, date))[2]).toBe("Present");
  expect(usesScanAttendance(12, "2027-01-03")).toBe(false);
});
