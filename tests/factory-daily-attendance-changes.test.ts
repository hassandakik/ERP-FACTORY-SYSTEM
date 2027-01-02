import { expect, it } from "vitest";
import { dailyAttendanceChanges } from "../client/src/pages/factory/factoryattendance/dailyAttendanceChanges";
const date = "2027-01-02";
const row = { workerId: 1, id: 45, attendanceDate: date, status: "Absent", notes: null, shift: "AM" };
const sheet = {
  workers: [{ id: 1 }, { id: 2 }, { id: 3, active: false }],
  attendance: [row, { ...row, workerId: 2, id: 46, status: "Present" }],
};
it("does not resubmit an old absence while editing another worker", () => {
  expect(dailyAttendanceChanges(sheet, date, { 1: "Absent", 2: "Late", 3: "Present" }, {})).toEqual([
    { workerId: 2, attendanceDate: date, status: "Late", shift: "AM" },
  ]);
  expect(dailyAttendanceChanges(sheet, date, { 1: "Absent", 2: "Present" }, {})).toEqual([]);
});
it("retains new rows, intentional corrections, notes and prior shift", () => {
  const changes = dailyAttendanceChanges(
    { ...sheet, workers: [...sheet.workers, { id: 4 }] },
    date,
    { 1: "Present", 2: "Present", 4: "Leave" },
    { 2: "Confirmed" }
  );
  expect(changes.map((c) => c.workerId)).toEqual([1, 2, 4]);
  expect(changes[0]).toMatchObject({ shift: "AM", status: "Present" });
  expect(changes[1].notes).toBe("Confirmed");
  expect(changes[2].status).toBe("Leave");
});
