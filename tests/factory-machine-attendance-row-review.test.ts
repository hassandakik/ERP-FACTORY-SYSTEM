import { describe, expect, it } from "vitest";
import {
  buildAttendanceRow,
  indexReportData,
  isUnlinkedScan,
  personEvidence,
} from "../server/services/factory-attendance/machineAttendanceRow";
import { calculateMachineDay, shiftWindow } from "../server/services/factory-attendance/machineDayCalculation";
import type {
  MachineReportData,
  ScanEvent,
  ScheduleDay,
} from "../server/services/factory-attendance/machineAttendanceReportData";
const DATE = "2026-12-12";
const NOW = Date.parse("2026-12-12T19:00:00Z");
const day = (change: Partial<ScheduleDay> = {}): ScheduleDay => ({
  id: 1,
  companyId: 5,
  companyType: "factory",
  workerId: 7,
  employeeId: null,
  employeeType: "Employee",
  workDate: DATE,
  locationId: 3,
  timezone: "UTC",
  shiftName: "Day",
  dayKind: "work",
  startMinute: 480,
  endMinute: 960,
  graceMinutes: 10,
  breakMinutes: 0,
  halfDayMinutes: 240,
  createdBy: "admin",
  createdAt: new Date(0),
  updatedAt: new Date(0),
  approvedBy: null,
  approvedAt: null,
  approval: null,
  ...change,
});
const scan = (id: number, time: string, punchState: number, change: Partial<ScanEvent> = {}): ScanEvent => ({
  id: BigInt(id),
  processedAt: null,
  workerId: 7,
  employeeId: null,
  deviceId: 9,
  mappingActive: true,
  mappingUpdatedAt: new Date(0),
  locationId: 3,
  timezone: "UTC",
  deviceUserId: "7",
  localAt: `${DATE} ${time}:00`,
  occurredAt: new Date(`${DATE}T${time}:00Z`),
  punchState,
  verifyMode: 1,
  ...change,
});
const worker: MachineReportData["workerRows"][number] = {
  id: 7,
  name: "Sami",
  code: "W7",
  active: true,
  contractStartDate: null,
  contractEndDate: null,
  baseSalary: "40",
  hourlyRate: "5",
  overtimeRate: "6",
  salaryType: "Daily",
  payFrequency: "Hourly",
};
const employee: MachineReportData["employeeRows"][number] = {
  id: 8,
  firstName: "Rana",
  lastName: "K",
  code: "E8",
  active: true,
  deletedAt: null,
  joinDate: "2024-01-01",
};
const device: MachineReportData["deviceRows"][number] = {
  id: 9,
  locationId: 3,
  timezone: "UTC",
  enabled: true,
  lastSeenAt: new Date(NOW),
  lastSyncAt: new Date(NOW),
};
const full = [scan(1, "08:00", 0), scan(2, "16:00", 1)];
const base: MachineReportData = {
  scheduleRows: [day()],
  workerRows: [worker],
  employeeRows: [employee],
  locationRows: [{ id: 3, name: "Hall", active: true }],
  deviceRows: [device],
  mappingRows: [{ workerId: 7, employeeId: null, deviceId: 9, active: true }],
  eventRows: full,
  workerOfficial: [],
  employeeOfficial: [],
};
function report(change: Partial<MachineReportData> = {}, rowIndex = 0) {
  const data = { ...base, ...change };
  const index = indexReportData(data);
  const scheduled = data.scheduleRows[rowIndex];
  const key = scheduled.workerId === null ? `employee:${scheduled.employeeId}` : `worker:${scheduled.workerId}`;
  const person = personEvidence(key, index.schedulesByPerson.get(key) ?? [], index.eventsByPerson.get(key) ?? []);
  return buildAttendanceRow(scheduled, person, person.scansOf(scheduled), index, NOW);
}
describe("machine attendance rows", () => {
  it("offers a complete day for approval with its pay estimates", () => {
    expect(report()).toMatchObject({
      kind: "worker",
      name: "Sami",
      code: "W7",
      location: "Hall",
      calculation: { status: "Present", complete: true, regularMinutes: 480, overtimeMinutes: 0 },
      canApprove: true,
      hourlyEstimate: "40.00",
      dailyEstimate: "40.00",
      overtimeEstimate: "0.00",
      changedAfterApproval: false,
    });
  });
  it("names an unknown person and location without failing", () => {
    expect(report({ workerRows: [], locationRows: [] })).toMatchObject({
      name: "Unknown",
      location: "3",
      canApprove: false,
      approvalBlock: "Person is inactive or outside their contract",
      hourlyEstimate: null,
    });
    const staff = day({ workerId: null, employeeId: 8 });
    const events = full.map((event) => ({ ...event, workerId: null, employeeId: 8 }));
    const mappingRows = [{ workerId: null, employeeId: 8, deviceId: 9, active: true }];
    const own = { scheduleRows: [staff], eventRows: events, mappingRows };
    expect(report(own)).toMatchObject({
      kind: "employee",
      name: "Rana K",
      code: "E8",
      canApprove: true,
      dailyEstimate: null,
    });
    expect(report({ ...own, employeeRows: [] })).toMatchObject({ name: "Unknown", code: null, canApprove: false });
  });
  it.each<[string, Partial<MachineReportData["deviceRows"][number]> | null]>([
    ["a disabled terminal", { enabled: false }],
    ["a terminal that never synchronized", { lastSyncAt: null }],
    ["a terminal last synchronized during the shift", { lastSyncAt: new Date(`${DATE}T15:00:00Z`) }],
    ["a terminal never seen", { lastSeenAt: null }],
    ["a terminal last seen too long ago", { lastSeenAt: new Date(NOW - 300_001) }],
    ["a terminal at another location", { locationId: 4 }],
    ["a terminal in another timezone", { timezone: "Asia/Beirut" }],
    ["no terminal", null],
  ])("blocks approval with %s", (_name, change) => {
    const row = report({ deviceRows: change ? [{ ...device, ...change }] : [] });
    expect(row).toMatchObject({ canApprove: false, approvalBlock: "Shift or device evidence not complete" });
  });
  it("ignores a retired mapping when it looks for terminals", () => {
    expect(report({ mappingRows: [{ ...base.mappingRows[0], active: false }] }).canApprove).toBe(false);
  });
  it("sends punches outside the scheduled place or time to review", () => {
    const row = report({ eventRows: [...full, scan(3, "03:00", 0)] });
    expect(row.calculation).toMatchObject({
      status: "Needs review",
      complete: false,
      issues: ["Punch outside scheduled location/time window"],
    });
    expect(row.fingerprint).not.toBe(report().fingerprint);
    expect(report({ eventRows: [...full, scan(3, "12:00", 0, { locationId: 4 })] }).calculation.status).toBe(
      "Needs review"
    );
  });
  it("does not record an absence while unowned scans exist at that place", () => {
    expect(report({ eventRows: [] }).calculation).toMatchObject({ status: "Absent", complete: true });
    const unowned = { workerId: null, mappingActive: null };
    const at = (change: Partial<ScanEvent>) =>
      report({ eventRows: [scan(4, "09:00", 0, { ...unowned, ...change })] }).calculation.status;
    expect(at({})).toBe("Needs review");
    expect(at({ occurredAt: null })).toBe("Needs review");
    expect(at({ occurredAt: null, localAt: "2026-12-13 09:00:00" })).toBe("Absent");
    expect(at({ occurredAt: new Date("2026-12-13T09:00:00Z") })).toBe("Absent");
    expect(at({ occurredAt: new Date("2026-12-11T09:00:00Z") })).toBe("Absent");
    expect(at({ locationId: 4 })).toBe("Absent");
  });
  it("keeps an unreadable scan time with the day it was made, for review", () => {
    const eventRows = [scan(1, "08:00", 0, { occurredAt: null })];
    const row = report({ eventRows });
    expect(row.calculation.status).toBe("Needs review");
    expect(row.calculation.scans).toEqual([expect.objectContaining({ id: "1", occurredAt: null })]);
    const night = day({ startMinute: 1320, endMinute: 360 });
    const nextDay = scan(1, "05:00", 1, { occurredAt: null, localAt: "2026-12-13 05:00:00" });
    expect(report({ scheduleRows: [night], eventRows: [nextDay] }).calculation.scans).toHaveLength(1);
    expect(report({ eventRows: [nextDay] }).calculation.scans).toHaveLength(0);
  });
  it("gives a scan to the work shift, not to the rest day beside it", () => {
    const rest = day({ id: 2, dayKind: "rest" });
    expect(report({ scheduleRows: [rest] }).calculation).toMatchObject({
      status: "Needs review",
      issues: ["Scans exist on an off day; review manually"],
    });
    expect(report({ scheduleRows: [rest, day()] }).calculation).toMatchObject({
      status: "Rest",
      complete: true,
      scans: [],
    });
    expect(
      report({ scheduleRows: [rest, day({ startMinute: 1200, endMinute: 1300 })] }).calculation.scans
    ).toHaveLength(2);
  });
  it("reviews overlapping shifts and shifts at an impossible time", () => {
    expect(report({ scheduleRows: [day(), day({ id: 2 })] }).calculation.issues[0]).toBe(
      "Overlapping shift capture windows"
    );
    const gap = { workDate: "2026-03-29", timezone: "Europe/Paris", startMinute: 150, endMinute: 170 };
    const row = report({ scheduleRows: [day(gap)], eventRows: [] });
    expect(row.calculation).toMatchObject({ status: "Needs review", shiftStartAt: null, shiftEndAt: null });
    expect(row.calculation.issues[0]).toBe("Shift time is ambiguous or nonexistent");
  });
  it.each<[string, Partial<typeof worker>, boolean]>([
    ["inactive", { active: false }, false],
    ["not started", { contractStartDate: "2026-12-13" }, false],
    ["started", { contractStartDate: DATE }, true],
    ["ended", { contractEndDate: "2026-12-11" }, false],
    ["ending today", { contractEndDate: DATE }, true],
  ])("checks the contract: %s", (_name, change, canApprove) => {
    expect(report({ workerRows: [{ ...worker, ...change }] }).canApprove).toBe(canApprove);
  });
  it("refuses to overwrite a different manual attendance", () => {
    const official = (status: string) => ({ workerOfficial: [{ id: 30, workerId: 7, date: DATE, status }] });
    expect(report(official("Present"))).toMatchObject({ officialStatus: "Present", canApprove: true });
    expect(report(official("Absent")).approvalBlock).toContain("Existing manual attendance differs");
    const rest = { scheduleRows: [day({ dayKind: "rest" })], eventRows: [], ...official("Rest") };
    expect(report(rest).approvalBlock).toContain("Existing manual attendance differs");
  });
  it("notices evidence or official rows changed after approval", () => {
    const first = report();
    const approval: NonNullable<ScheduleDay["approval"]> = {
      fingerprint: first.fingerprint,
      officialAttendanceId: 30,
      status: "Present",
      calculation: { ...first.calculation, regularMinutes: 120, overtimeMinutes: 30 },
      approvedBy: "admin",
      approvedAt: "2026-12-12T18:00:00Z",
      verifiedNoMissingUploads: true,
    };
    const official = [{ id: 30, workerId: 7, date: DATE, status: "Present" }];
    const changed = (change: Partial<typeof approval>, workerOfficial = official) =>
      report({ scheduleRows: [day({ approval: { ...approval, ...change } })], workerOfficial });
    expect(changed({})).toMatchObject({
      changedAfterApproval: false,
      canApprove: false,
      hourlyEstimate: "10.00",
      overtimeEstimate: "3.00",
    });
    expect(changed({ fingerprint: "x" }).changedAfterApproval).toBe(true);
    expect(changed({ officialAttendanceId: null }).changedAfterApproval).toBe(true);
    expect(changed({ officialAttendanceId: null }, []).changedAfterApproval).toBe(false);
    expect(changed({ officialAttendanceId: 31 }).changedAfterApproval).toBe(true);
    expect(changed({}, [{ ...official[0], status: "Late" }]).changedAfterApproval).toBe(true);
    expect(changed({ status: "Half Day" }, official).dailyEstimate).toBe("20.00");
    expect(changed({ status: "Absent" }, official).dailyEstimate).toBe("0.00");
  });
  it("knows which scans belong to nobody", () => {
    const retiredAt = new Date(`${DATE}T10:00:00Z`);
    const retired = { mappingActive: false, mappingUpdatedAt: retiredAt };
    expect(isUnlinkedScan(scan(1, "09:00", 0, { workerId: null }))).toBe(true);
    expect(isUnlinkedScan(scan(1, "09:00", 0, { workerId: null, employeeId: 8 }))).toBe(false);
    expect(isUnlinkedScan(scan(1, "09:00", 0, retired))).toBe(false);
    expect(isUnlinkedScan(scan(1, "10:00", 0, retired))).toBe(true);
    expect(isUnlinkedScan(scan(1, "09:00", 0, { ...retired, occurredAt: null }))).toBe(true);
    expect(isUnlinkedScan(scan(1, "09:00", 0, { ...retired, mappingUpdatedAt: null }))).toBe(true);
  });
});

describe("machine day calculation edges", () => {
  const punch = (id: number, time: string, punchState: number) => ({
    id: String(id),
    deviceId: 9,
    localAt: `${DATE} ${time}:00`,
    occurredAt: `${DATE}T${time}:00Z`,
    punchState,
    verifyMode: 1,
  });
  const run = (punches: ReturnType<typeof punch>[], now = NOW) => calculateMachineDay(day(), punches, now, true);
  it("shows an open shift as present until the capture window closes", () => {
    const noon = Date.parse(`${DATE}T12:00:00Z`);
    expect(run([punch(1, "08:05", 0)], noon)).toMatchObject({ status: "Present", issues: ["Check-out is incomplete"] });
    expect(run([punch(1, "08:30", 0)], noon).status).toBe("Late");
  });
  it.each([
    ["an unknown punch code", [punch(1, "08:00", 9)]],
    ["two check-ins", [punch(1, "08:00", 0), punch(2, "09:00", 0)]],
    ["a scan from the future", [punch(1, "18:59", 0)]],
  ])("reviews %s", (_name, punches) => {
    const now = Date.parse(`${DATE}T18:00:00Z`);
    expect(run(punches, now)).toMatchObject({ status: "Needs review", complete: false });
  });
  it("reviews work entirely outside the shift and orders scans of one minute by id", () => {
    expect(run([punch(1, "06:30", 0), punch(2, "07:30", 1)]).issues).toEqual(["No work inside the scheduled shift"]);
    expect(run([punch(2, "16:00", 1), punch(1, "16:00", 1), punch(0, "08:00", 0)]).scans.map((s) => s.id)).toEqual([
      "0",
      "1",
      "2",
    ]);
  });
  it("has no window for a shift of zero length", () => {
    expect(shiftWindow(day({ endMinute: 480 }))).toBeNull();
  });
});
