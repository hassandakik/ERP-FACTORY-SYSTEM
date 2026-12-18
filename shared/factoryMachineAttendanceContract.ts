import { z } from "zod";

export const MACHINE_ATTENDANCE_PATH = "/api/factory/settings/machine-attendance";
export const machineDate = z
  .string()
  .regex(/^20\d\d-\d\d-\d\d$/)
  .refine((value) => {
    const parsed = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
  }, "Invalid attendance date");
const id = z.number().int().positive();
const person = z.strictObject({ kind: z.enum(["worker", "employee"]), personId: id });
const minute = z.number().int().min(0).max(1439);
export const machineScheduleInput = z.strictObject({
  action: z.literal("schedule"),
  companyId: id,
  people: z.array(person).min(1).max(100),
  from: machineDate,
  to: machineDate,
  locationId: id,
  timezone: z.string().min(1).max(80),
  shiftName: z.string().trim().min(1).max(50),
  dayKind: z.enum(["work", "leave", "rest", "holiday"]),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  startMinute: minute,
  endMinute: minute,
  graceMinutes: z.number().int().min(0).max(180),
  breakMinutes: z.number().int().min(0).max(720),
  halfDayMinutes: z.number().int().min(0).max(1440),
  replaceUnapproved: z.boolean(),
});
export const machineReviewInput = z.strictObject({
  action: z.literal("approve"),
  companyId: id,
  reviews: z
    .array(z.strictObject({ scheduleId: id, fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }))
    .min(1)
    .max(100),
  confirmNoMissingUploads: z.literal(true),
  approveAbsences: z.boolean(),
  adminUsername: z.string().max(191).optional(),
  adminPassword: z.string().max(500).optional(),
});
export const machineAttendanceAction = z.discriminatedUnion("action", [machineScheduleInput, machineReviewInput]);
export type MachineAttendanceAction = z.infer<typeof machineAttendanceAction>;
export type MachineScheduleInput = z.infer<typeof machineScheduleInput>;
export type MachineReviewInput = z.infer<typeof machineReviewInput>;

export type MachineDayKind = "work" | "leave" | "rest" | "holiday";
export type OfficialMachineStatus = "Present" | "Late" | "Half Day" | "Absent" | "Leave";
export type MachineDayStatus =
  OfficialMachineStatus | "Pending" | "Missing punch" | "Needs review" | "Rest" | "Holiday";
export type MachinePunch = {
  id: string;
  deviceId: number;
  localAt: string;
  occurredAt: string | null;
  punchState: number;
  verifyMode: number;
};
export type MachineDayCalculation = {
  status: MachineDayStatus;
  clockIn: string | null;
  clockOut: string | null;
  workedMinutes: number | null;
  regularMinutes: number | null;
  overtimeMinutes: number | null;
  lateMinutes: number | null;
  earlyMinutes: number | null;
  breakMinutes: number | null;
  shiftStartAt: string | null;
  shiftEndAt: string | null;
  complete: boolean;
  issues: string[];
  scans: MachinePunch[];
};
export type MachineDayApproval = {
  fingerprint: string;
  status: OfficialMachineStatus | "Rest" | "Holiday";
  calculation: MachineDayCalculation;
  officialAttendanceId: number | null;
  approvedBy: string;
  approvedAt: string;
  verifiedNoMissingUploads: true;
};
export type MachineAttendanceRow = {
  id: number;
  date: string;
  kind: "worker" | "employee";
  personId: number;
  name: string;
  code: string | null;
  locationId: number;
  location: string;
  shiftName: string;
  dayKind: string;
  timezone: string;
  calculation: MachineDayCalculation;
  officialStatus: string | null;
  approval: MachineDayApproval | null;
  changedAfterApproval: boolean;
  fingerprint: string;
  canApprove: boolean;
  approvalBlock: string | null;
  hourlyEstimate: string | null;
  dailyEstimate: string | null;
  overtimeEstimate: string | null;
};
export type MachineAttendanceReport = {
  companyId: number;
  from: string;
  to: string;
  rows: MachineAttendanceRow[];
  locations: { id: number; name: string }[];
  people: { kind: "worker" | "employee"; personId: number; name: string; code: string | null }[];
  peopleTruncated: boolean;
  unassignedCount: number;
  unassignedScans: { id: string; deviceId: number; deviceUserId: string; localAt: string; person: string | null }[];
};
