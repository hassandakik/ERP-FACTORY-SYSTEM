import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type { DirectoryEntry } from "../../factoryAttendanceDirectory";
import { companies, locations } from "../common";
import { employees } from "../erp/parties";
import { factoryWorkers } from "./workers-payroll";

// Device records are Factory-only and disabled until authenticated provisioning.
export const factoryAttendanceDevices = pgTable(
  "factory_attendance_devices",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    companyType: text("company_type").notNull(),
    locationId: integer("location_id").notNull(),
    serialNumber: text("serial_number").notNull(),
    name: text("name").notNull(),
    model: text("model"),
    firmwareVersion: text("firmware_version"),
    timezone: text("timezone").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    credentialHash: text("credential_hash"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    provisioning: jsonb("provisioning")
      .$type<import("../../attendanceProvisioning").Provisioning>()
      .notNull()
      .default({}),
    userDirectory: jsonb("user_directory").$type<DirectoryEntry[]>().notNull().default([]),
    directoryRequestedAt: timestamp("directory_requested_at", { withTimezone: true }),
    directorySyncedAt: timestamp("directory_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("fad_serial_uq").on(t.serialNumber),
    unique("fad_scope_uq").on(t.companyId, t.id),
    foreignKey({
      name: "fad_factory_company_fk",
      columns: [t.companyId, t.companyType],
      foreignColumns: [companies.id, companies.companyType],
    }).onDelete("restrict"),
    foreignKey({
      name: "fad_location_fk",
      columns: [t.companyId, t.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }).onDelete("restrict"),
    check("fad_factory_company_ck", sql`${t.companyType} in ('factory', 'factory_v2')`),
    check("fad_serial_ck", sql`btrim(${t.serialNumber}) <> ''`),
    check("fad_timezone_ck", sql`btrim(${t.timezone}) <> ''`),
    check("fad_credential_ck", sql`not ${t.enabled} or ${t.credentialHash} is not null`),
    index("fad_location_idx").on(t.companyId, t.locationId),
  ]
);

// Device PINs are strings: leading zeroes are significant. Retire a PIN rather
// than reassign it; delayed device uploads must not be attributed to another person.
export const factoryAttendanceDevicePeople = pgTable(
  "factory_attendance_device_people",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    deviceId: integer("device_id").notNull(),
    deviceUserId: text("device_user_id").notNull(),
    workerId: integer("worker_id"),
    employeeId: integer("employee_id"),
    employeeType: text("employee_type").notNull().default("Employee"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("fadp_device_pin_uq").on(t.companyId, t.deviceId, t.deviceUserId),
    foreignKey({
      name: "fadp_device_fk",
      columns: [t.companyId, t.deviceId],
      foreignColumns: [factoryAttendanceDevices.companyId, factoryAttendanceDevices.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fadp_worker_fk",
      columns: [t.companyId, t.workerId],
      foreignColumns: [factoryWorkers.companyId, factoryWorkers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fadp_employee_fk",
      columns: [t.companyId, t.employeeId, t.employeeType],
      foreignColumns: [employees.companyId, employees.id, employees.employeeType],
    }).onDelete("restrict"),
    check("fadp_one_person_ck", sql`num_nonnulls(${t.workerId}, ${t.employeeId}) = 1`),
    check("fadp_employee_type_ck", sql`${t.employeeType} = 'Employee'`),
    check("fadp_pin_ck", sql`btrim(${t.deviceUserId}) <> ''`),
    index("fadp_worker_idx").on(t.companyId, t.workerId),
    index("fadp_employee_idx").on(t.companyId, t.employeeId),
  ]
);

// Store only attendance metadata. No face images, biometric templates, or raw
// protocol payloads. Preserve device wall time separately from normalized UTC.
export const factoryAttendanceScanEvents = pgTable(
  "factory_attendance_scan_events",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    companyId: integer("company_id").notNull(),
    deviceId: integer("device_id").notNull(),
    deviceUserId: text("device_user_id").notNull(),
    locationId: integer("location_id").notNull(),
    deviceTimezone: text("device_timezone").notNull(),
    deviceLocalAt: timestamp("device_local_at", { mode: "string" }).notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    punchState: integer("punch_state").notNull(),
    verifyMode: integer("verify_mode").notNull(),
    workCode: text("work_code").notNull().default(""),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "fase_device_fk",
      columns: [t.companyId, t.deviceId],
      foreignColumns: [factoryAttendanceDevices.companyId, factoryAttendanceDevices.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fase_location_fk",
      columns: [t.companyId, t.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }).onDelete("restrict"),
    unique("fase_event_uq").on(
      t.companyId,
      t.deviceId,
      t.deviceUserId,
      t.deviceLocalAt,
      t.punchState,
      t.verifyMode,
      t.workCode
    ),
    check("fase_pin_ck", sql`btrim(${t.deviceUserId}) <> ''`),
    check("fase_timezone_ck", sql`btrim(${t.deviceTimezone}) <> ''`),
    index("fase_company_time_idx").on(t.companyId, t.occurredAt),
    index("fase_device_time_idx").on(t.companyId, t.deviceId, t.deviceLocalAt),
    index("fase_pending_idx").on(t.companyId, t.processedAt, t.receivedAt),
  ]
);

export type FactoryAttendanceDevice = typeof factoryAttendanceDevices.$inferSelect;
export type FactoryAttendanceDevicePerson = typeof factoryAttendanceDevicePeople.$inferSelect;
export type FactoryAttendanceScanEvent = typeof factoryAttendanceScanEvents.$inferSelect;
