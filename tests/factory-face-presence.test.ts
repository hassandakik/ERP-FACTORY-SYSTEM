import { it, expect, vi } from "vitest";
import { recordFacePresence } from "../server/services/factory-attendance/facePresence";
import { addFacePresenceRows } from "../server/services/factory-attendance/facePresenceRows";
import { changedEmployeeRows } from "../client/src/pages/factory/factoryattendance/dailyAttendanceChanges";
import type { MachineReportData, ScanEvent } from "../server/services/factory-attendance/machineAttendanceReportData";
import type { MachineAttendanceRow } from "../shared/factoryMachineAttendanceContract";

it("starts processing face scans at Monday midnight Beirut time", async () => {
  const execute = vi.fn();
  const device = { companyId: 12, id: 1, timezone: "Asia/Beirut" };
  await recordFacePresence({ execute } as never, device, new Date("2027-01-03T21:59:59Z"));
  expect(execute).not.toHaveBeenCalled();
  await recordFacePresence({ execute } as never, device, new Date("2027-01-03T22:00:00Z"));
  expect(execute).toHaveBeenCalledOnce();
});
it("leaves other companies and device timezones alone", async () => {
  const execute = vi.fn();
  const device = { companyId: 12, id: 1, timezone: "Asia/Beirut" };
  await recordFacePresence({ execute }, { ...device, companyId: 13 }, new Date());
  await recordFacePresence({ execute }, { ...device, timezone: "UTC" }, new Date());
  expect(execute).not.toHaveBeenCalled();
});

it("shows one read-only day with the first face time and no inferred hours", () => {
  const face = (id: number, verifyMode = 15): ScanEvent => ({
    id: BigInt(id),
    employeeId: 3,
    workerId: null,
    deviceId: 1,
    deviceUserId: "3",
    mappingActive: true,
    mappingUpdatedAt: new Date(0),
    punchState: 0,
    verifyMode,
    processedAt: new Date(),
    locationId: 1,
    timezone: "Asia/Beirut",
    localAt: "2027-01-02 " + id + ":00:00",
    occurredAt: new Date(Date.UTC(2027, 0, 2, id - 2)),
  });
  const employee: MachineReportData["employeeRows"][number] = {
    id: 3,
    firstName: "Test",
    lastName: "Person",
    code: "E3",
    active: true,
    deletedAt: null,
    joinDate: null,
  };
  const index = {
    workersById: new Map<number, MachineReportData["workerRows"][number]>(),
    employeesById: new Map([[3, employee]]),
    locationsById: new Map<number, MachineReportData["locationRows"][number]>(),
    eventsByPerson: new Map([["employee:3", [face(12), face(11), face(13, 1)]]]),
    officialByKey: new Map([["employee:3:2027-01-02", { id: 1, status: "Present" }]]),
  };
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
