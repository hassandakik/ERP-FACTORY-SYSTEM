import { it, expect, vi } from "vitest";
import { recordFacePresence } from "../server/services/factory-attendance/facePresence";
import { addFacePresenceRows } from "../server/services/factory-attendance/facePresenceRows";
import { changedEmployeeRows } from "../client/src/pages/factory/factoryattendance/dailyAttendanceChanges";
import { indexReportData } from "../server/services/factory-attendance/machineAttendanceRow";
import { transactionOver } from "./helpers/fakeClientTransaction";
import type { MachineAttendanceRow } from "../shared/factoryMachineAttendanceContract";

it("starts processing face scans at Monday midnight Beirut time", async () => {
  const execute = vi.fn(() => ({ rows: [] }));
  const tx = await transactionOver(execute);
  const device = { companyId: 12, id: 1, timezone: "Asia/Beirut" };
  await recordFacePresence(tx, device, new Date("2027-01-03T21:59:59Z"));
  expect(execute).not.toHaveBeenCalled();
  await recordFacePresence(tx, device, new Date("2027-01-03T22:00:00Z"));
  expect(execute).toHaveBeenCalledOnce();
});
it("leaves other companies and device timezones alone", async () => {
  const execute = vi.fn(() => ({ rows: [] }));
  const tx = await transactionOver(execute);
  const device = { companyId: 12, id: 1, timezone: "Asia/Beirut" };
  await recordFacePresence(tx, { ...device, companyId: 13 }, new Date());
  await recordFacePresence(tx, { ...device, timezone: "UTC" }, new Date());
  expect(execute).not.toHaveBeenCalled();
});

it("shows one read-only day with the first face time and no inferred hours", () => {
  const scan = {
    employeeId: 3,
    workerId: null,
    verifyMode: 15,
    processedAt: new Date(),
    locationId: 1,
    timezone: "Asia/Beirut",
    deviceId: 1,
    deviceUserId: "3",
    mappingActive: true,
    mappingUpdatedAt: new Date(Date.UTC(2027, 0, 1)),
    punchState: 0,
  };
  const events = [12, 11].map((hour) => ({
    ...scan,
    id: BigInt(hour),
    localAt: "2027-01-02 " + hour + ":00:00",
    occurredAt: new Date(Date.UTC(2027, 0, 2, hour - 2)),
  }));
  const index = indexReportData({
    scheduleRows: [],
    workerRows: [],
    employeeRows: [
      {
        id: 3,
        firstName: "Test",
        lastName: "Person",
        code: "E3",
        active: true,
        deletedAt: null,
        joinDate: "2026-01-01",
      },
    ],
    locationRows: [],
    deviceRows: [],
    mappingRows: [],
    eventRows: [...events, { ...events[0], id: 55n, verifyMode: 1 }],
    workerOfficial: [],
    employeeOfficial: [{ id: 1, employeeId: 3, date: "2027-01-02", status: "Present" }],
  });
  const rows: MachineAttendanceRow[] = [];
  const assigned = new Set<string>();
  addFacePresenceRows(index, "2027-01-02", "2027-01-02", rows, assigned);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    canApprove: false,
    officialStatus: "Present",
    calculation: { clockIn: "2027-01-02T09:00:00.000Z", clockOut: null, workedMinutes: null },
  });
  expect([...assigned]).toEqual(["11", "12"]);
});
it("does not resubmit a stale employee absence while editing another employee", () => {
  const old = { employeeId: 1, status: "Absent" };
  const edit = { employeeId: 2, status: "Late" };
  expect(changedEmployeeRows([old, edit], [{ ...old, notes: null }])).toEqual([edit]);
});
