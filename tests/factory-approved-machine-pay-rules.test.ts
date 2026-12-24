import { describe, expect, it } from "vitest";
import type { MachineAttendanceRow, MachineDayApproval } from "../shared/factoryMachineAttendanceContract";
import { approvedMachineWorker, machinePayrollNotes } from "../server/services/payroll/approvedMachinePayroll";

type Worker = Parameters<typeof approvedMachineWorker>[0];
const day = "2026-10-01";

const worker = (over: Partial<Worker> = {}): Worker => {
  const row: Partial<Worker> = {
    id: 4,
    fullName: "Amal",
    active: true,
    payFrequency: "Daily",
    salaryType: "Daily",
    baseSalary: "30",
    hourlyRate: "4",
    overtimeRate: "6",
    transportAllowance: "0",
    ...over,
  };
  return row as Worker;
};

function row(
  date: string,
  status: MachineDayApproval["status"],
  over: Partial<MachineAttendanceRow> = {},
  hours: { regularMinutes?: number | null; overtimeMinutes?: number | null; complete?: boolean } = {}
): MachineAttendanceRow {
  const offDay = status === "Rest" || status === "Holiday";
  const calculation: MachineAttendanceRow["calculation"] = {
    status: "Present",
    clockIn: null,
    clockOut: null,
    workedMinutes: 480,
    regularMinutes: 480,
    overtimeMinutes: 0,
    lateMinutes: 0,
    earlyMinutes: 0,
    breakMinutes: 0,
    shiftStartAt: null,
    shiftEndAt: null,
    complete: true,
    issues: [],
    scans: [],
    ...hours,
  };
  return {
    id: 1,
    date,
    kind: "worker",
    personId: 4,
    name: "Amal",
    code: null,
    locationId: 1,
    location: "Yard",
    shiftName: "Day",
    dayKind: "work",
    timezone: "UTC",
    calculation,
    officialStatus: offDay ? null : status,
    approval: {
      fingerprint: "f",
      status,
      calculation,
      officialAttendanceId: offDay ? null : 9,
      approvedBy: "admin",
      approvedAt: "2026-10-02T00:00:00.000Z",
      verifiedNoMissingUploads: true,
    },
    changedAfterApproval: false,
    fingerprint: "f",
    canApprove: true,
    approvalBlock: null,
    hourlyEstimate: null,
    dailyEstimate: null,
    overtimeEstimate: null,
    ...over,
  };
}

describe("pay from approved machine attendance", () => {
  it("adds up days and minutes and ignores other people's rows", () => {
    const dates = ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05"];
    const rows = [
      row(dates[0], "Present", {}, { overtimeMinutes: 30 }),
      row(dates[1], "Half Day", {}, { regularMinutes: 240 }),
      row(dates[2], "Absent", {}, { regularMinutes: 0 }),
      row(dates[3], "Rest", {}, { regularMinutes: 0 }),
      row(dates[4], "Leave", {}, { regularMinutes: 0 }),
      row(dates[0], "Present", { personId: 5 }),
      row(dates[0], "Present", { kind: "employee" }),
    ];
    const result = approvedMachineWorker(worker(), rows, dates);
    expect(result.hours).toEqual({ regularMinutes: 720, overtimeMinutes: 30, dailyUnits: 2.5, hourly: false });
    expect(result.attendance.map((entry) => entry.status)).toEqual(["Present", "Half Day", "Absent", "Rest", "Leave"]);
    expect(result.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    const raised = approvedMachineWorker(worker({ baseSalary: "31" }), rows, dates);
    expect(raised.fingerprint).not.toBe(result.fingerprint);
  });

  it.each<[string, Partial<Worker>, string]>([
    ["an inactive worker", { active: false }, "Amal: worker is inactive"],
    ["no pay type", { payFrequency: "", salaryType: "" }, "currently supports Hourly and Daily workers only"],
    ["a weekly worker", { payFrequency: "Weekly" }, "currently supports Hourly and Daily workers only"],
    ["a fortnightly worker", { payFrequency: "Bi-Weekly" }, "currently supports Hourly and Daily workers only"],
    ["no daily rate", { baseSalary: "0" }, "Amal: set a positive daily rate"],
    ["no hourly rate", { payFrequency: "", salaryType: "Hourly", hourlyRate: "0" }, "Amal: set a positive hourly rate"],
  ])("refuses %s", (_label, over, message) => {
    expect(() => approvedMachineWorker(worker(over), [row(day, "Present")], [day])).toThrow(message);
  });

  it("pays an hourly worker by the minute but not for leave", () => {
    const hourly = worker({ payFrequency: "Hourly" });
    expect(approvedMachineWorker(hourly, [row(day, "Late")], [day]).hours).toMatchObject({
      hourly: true,
      regularMinutes: 480,
    });
    expect(() => approvedMachineWorker(hourly, [row(day, "Leave")], [day])).toThrow(
      "Amal: hourly paid leave requires a separately agreed pay calculation"
    );
  });

  const approve = "Amal: approve or reconcile machine attendance for 2026-10-01 before payroll";
  const badHours = "Amal: invalid approved hours on 2026-10-01";
  it.each<[string, MachineAttendanceRow[], string]>([
    ["no row", [], approve],
    ["no approval", [row(day, "Present", { approval: null })], approve],
    ["a change after approval", [row(day, "Present", { changedAfterApproval: true })], approve],
    ["other evidence", [row(day, "Present", { fingerprint: "g" })], approve],
    [
      "a manual mark on a rest day",
      [row(day, "Rest", { officialStatus: "Present" })],
      "Amal: manual attendance conflicts with off day on 2026-10-01",
    ],
    [
      "a manual mark on a holiday",
      [row(day, "Holiday", { officialStatus: "Present" })],
      "Amal: manual attendance conflicts with off day on 2026-10-01",
    ],
    [
      "another official status",
      [row(day, "Present", { officialStatus: "Absent" })],
      "Amal: official attendance changed on 2026-10-01",
    ],
    ["two rows for one day", [row(day, "Present"), row(day, "Present")], "Amal: duplicate schedule dates"],
    ["no minutes", [row(day, "Present", {}, { regularMinutes: null })], badHours],
    ["negative overtime", [row(day, "Present", {}, { overtimeMinutes: -1 })], badHours],
    ["an unfinished calculation", [row(day, "Present", {}, { complete: false })], badHours],
  ])("refuses %s", (_label, rows, message) => {
    expect(() => approvedMachineWorker(worker(), rows, [day])).toThrow(message);
  });

  it("refuses overtime without an overtime rate", () => {
    const rows = [row(day, "Present", {}, { overtimeMinutes: 10 })];
    expect(() => approvedMachineWorker(worker({ overtimeRate: "0" }), rows, [day])).toThrow(
      "Amal: set a positive overtime rate or review overtime first"
    );
  });

  it("keeps the evidence in the payroll notes", () => {
    expect(machinePayrollNotes("October", "abc")).toBe("October\nApproved machine attendance: abc");
    expect(machinePayrollNotes(null, "abc")).toBe("Approved machine attendance: abc");
  });
});
