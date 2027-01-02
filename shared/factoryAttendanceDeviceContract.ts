import { z } from "zod";
import type { DirectoryOption } from "./factoryAttendanceDirectory";

export const FACTORY_ATTENDANCE_DEVICE_PATH = "/api/factory/settings/attendance-devices";
const positiveId = z.number().int().positive();
const serial = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const devicePin = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const mapping = z.strictObject({
  deviceUserId: devicePin,
  kind: z.enum(["worker", "employee"]),
  personId: positiveId,
});

export const attendanceDeviceAction = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("register"),
    companyId: positiveId,
    locationId: positiveId,
    serialNumber: serial,
    name: z.string().trim().min(1).max(100),
    model: z.string().trim().min(1).max(100),
    timezone: z.string().trim().min(1).max(100),
  }),
  z.strictObject({ action: z.literal("enable"), companyId: positiveId, deviceId: positiveId, enabled: z.boolean() }),
  z.strictObject({
    action: z.literal("syncPersonnel"),
    companyId: positiveId,
    deviceId: positiveId,
    selection: z.union([
      z.literal("all"),
      z
        .array(z.string().regex(/^(worker|employee):[1-9]\d*$/))
        .min(1)
        .max(500),
    ]),
  }),
  z.strictObject({
    action: z.literal("autoPersonnel"),
    companyId: positiveId,
    deviceId: positiveId,
    enabled: z.boolean(),
  }),
  z.strictObject({ action: z.literal("rotate"), companyId: positiveId, deviceId: positiveId }),
  z.strictObject({
    action: z.literal("map"),
    companyId: positiveId,
    deviceId: positiveId,
    mappings: z.array(mapping).min(1).max(500),
  }),
  z.strictObject({ action: z.literal("retire"), companyId: positiveId, deviceId: positiveId, mappingId: positiveId }),
]);

export type AttendanceDeviceAction = z.infer<typeof attendanceDeviceAction>;
export type AttendanceMappingInput = z.infer<typeof mapping>;
export type AttendanceDeviceRow = {
  id: number;
  serialNumber: string;
  name: string;
  locationId: number;
  model: string | null;
  firmwareVersion: string | null;
  timezone: string;
  enabled: boolean;
  online: boolean;
  lastSeenAt: string | null;
  lastSyncAt: string | null;
};
export type AttendancePersonOption = {
  id: number;
  kind: "worker" | "employee";
  name: string;
  code: string | null;
};
export type AttendanceMappingRow = {
  id: number;
  deviceUserId: string;
  workerId: number | null;
  employeeId: number | null;
  active: boolean;
  faceScanAt?: string | null;
  workerName: string | null;
  employeeFirstName: string | null;
  employeeLastName: string | null;
};
export type AttendanceDeviceView = {
  companyId: number;
  devices: AttendanceDeviceRow[];
  locations: { id: number; name: string }[];
  people: AttendancePersonOption[];
  peopleTruncated: boolean;
  mappings: AttendanceMappingRow[];
  mappingsMore: boolean;
  unknownPins: { deviceUserId: string; count: number }[];
  provisioning?: import("./attendanceProvisioning").Provisioning;
  directoryUsers?: DirectoryOption[];
  directorySyncedAt?: string | null;
};
