import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import {
  companies,
  employees,
  factoryAttendanceDevices,
  factoryAttendanceDevicePeople,
  factoryAttendanceScanEvents,
  factoryWorkers,
  locations,
} from "@shared/schema";
import type { Database, DbTransaction } from "../../db";
export type AttendanceDatabase = Database;
import type { AttendanceDeviceAction } from "@shared/factoryAttendanceDeviceContract";
import { createDeviceCredential, hashDeviceCredential } from "./deviceCredential";
import { validDeviceTimezone } from "./taPushProtocol";
import { writeAuditEvent } from "../audit";

const devices = factoryAttendanceDevices;
const people = factoryAttendanceDevicePeople;
const scans = factoryAttendanceScanEvents;

export class AttendanceDeviceError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409 = 400
  ) {
    super(message);
  }
}

/** Active workers and office employees matching the search, at most 100 of each kind. */
async function searchPersonnel(db: Database, companyId: number, q: string) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const [workerRows, employeeRows] = await Promise.all([
    db
      .select({ id: factoryWorkers.id, name: factoryWorkers.fullName, code: factoryWorkers.employeeCode })
      .from(factoryWorkers)
      .where(
        and(
          eq(factoryWorkers.companyId, companyId),
          eq(factoryWorkers.active, true),
          q ? or(ilike(factoryWorkers.fullName, pattern), ilike(factoryWorkers.employeeCode, pattern)) : undefined
        )
      )
      .orderBy(asc(factoryWorkers.fullName))
      .limit(101),
    db
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName, code: employees.code })
      .from(employees)
      .where(
        and(
          eq(employees.companyId, companyId),
          eq(employees.active, true),
          eq(employees.employeeType, "Employee"),
          isNull(employees.deletedAt),
          q
            ? or(
                ilike(employees.firstName, pattern),
                ilike(employees.lastName, pattern),
                ilike(employees.code, pattern)
              )
            : undefined
        )
      )
      .orderBy(asc(employees.firstName))
      .limit(101),
  ]);
  return {
    people: [
      ...workerRows.slice(0, 100).map((row) => ({ ...row, kind: "worker" as const })),
      ...employeeRows.slice(0, 100).map((row) => ({
        id: row.id,
        name: `${row.firstName} ${row.lastName}`,
        code: row.code,
        kind: "employee" as const,
      })),
    ],
    peopleTruncated: workerRows.length > 100 || employeeRows.length > 100,
  };
}

/** One page of the device's PIN mappings, and the PINs it has reported that nobody is linked to. */
async function loadDeviceMappings(db: Database, companyId: number, deviceId: number, offset: number) {
  const [mappingRows, unknownPins] = await Promise.all([
    db
      .select({
        id: people.id,
        deviceUserId: people.deviceUserId,
        workerId: people.workerId,
        employeeId: people.employeeId,
        active: people.active,
        workerName: factoryWorkers.fullName,
        employeeFirstName: employees.firstName,
        employeeLastName: employees.lastName,
      })
      .from(people)
      .leftJoin(
        factoryWorkers,
        and(eq(people.workerId, factoryWorkers.id), eq(people.companyId, factoryWorkers.companyId))
      )
      .leftJoin(employees, and(eq(people.employeeId, employees.id), eq(people.companyId, employees.companyId)))
      .where(and(eq(people.companyId, companyId), eq(people.deviceId, deviceId)))
      .orderBy(asc(people.id))
      .limit(501)
      .offset(offset),
    db
      .select({ deviceUserId: scans.deviceUserId, count: sql<number>`count(*)::int` })
      .from(scans)
      .leftJoin(
        people,
        and(
          eq(people.companyId, scans.companyId),
          eq(people.deviceId, scans.deviceId),
          eq(people.deviceUserId, scans.deviceUserId)
        )
      )
      .where(and(eq(scans.companyId, companyId), eq(scans.deviceId, deviceId), isNull(people.id)))
      .groupBy(scans.deviceUserId)
      .orderBy(asc(scans.deviceUserId))
      .limit(100),
  ]);
  return { mappings: mappingRows.slice(0, 500), mappingsMore: mappingRows.length > 500, unknownPins };
}

export async function loadAttendanceDevices(
  db: Database,
  companyId: number,
  deviceId: number,
  q: string,
  offset: number
) {
  const [deviceRows, locationRows] = await Promise.all([
    db
      .select({
        id: devices.id,
        serialNumber: devices.serialNumber,
        name: devices.name,
        locationId: devices.locationId,
        model: devices.model,
        firmwareVersion: devices.firmwareVersion,
        timezone: devices.timezone,
        enabled: devices.enabled,
        lastSeenAt: devices.lastSeenAt,
        lastSyncAt: devices.lastSyncAt,
      })
      .from(devices)
      .where(eq(devices.companyId, companyId))
      .orderBy(asc(devices.name))
      .limit(100),
    db
      .select({ id: locations.id, name: locations.name })
      .from(locations)
      .where(and(eq(locations.companyId, companyId), eq(locations.active, true)))
      .orderBy(asc(locations.name))
      .limit(1000),
  ]);
  const now = Date.now();
  const base = {
    companyId,
    devices: deviceRows.map((device) => ({
      ...device,
      online: device.enabled && device.lastSeenAt !== null && now - new Date(device.lastSeenAt).getTime() <= 120_000,
    })),
    locations: locationRows,
  };
  if (!deviceId)
    return { ...base, people: [], peopleTruncated: false, mappings: [], mappingsMore: false, unknownPins: [] };
  if (!deviceRows.some((device) => device.id === deviceId)) throw new AttendanceDeviceError("Device not found", 404);
  const [personnel, mappings] = await Promise.all([
    searchPersonnel(db, companyId, q),
    loadDeviceMappings(db, companyId, deviceId, offset),
  ]);
  return { ...base, ...personnel, ...mappings };
}

type AuditActor = { userId: string; username: string };

async function mapPeople(
  tx: DbTransaction,
  companyId: number,
  action: Extract<AttendanceDeviceAction, { action: "map" }>
) {
  const pins = action.mappings.map((entry) => entry.deviceUserId);
  if (new Set(pins).size !== pins.length) throw new AttendanceDeviceError("Duplicate PIN in this batch");
  const workerIds = [
    ...new Set(action.mappings.filter((entry) => entry.kind === "worker").map((entry) => entry.personId)),
  ];
  const employeeIds = [
    ...new Set(action.mappings.filter((entry) => entry.kind === "employee").map((entry) => entry.personId)),
  ];
  if (workerIds.length) {
    const rows = await tx
      .select({ id: factoryWorkers.id })
      .from(factoryWorkers)
      .where(
        and(
          eq(factoryWorkers.companyId, companyId),
          eq(factoryWorkers.active, true),
          inArray(factoryWorkers.id, workerIds)
        )
      );
    if (rows.length !== workerIds.length) throw new AttendanceDeviceError("Worker not active in this Factory");
  }
  if (employeeIds.length) {
    const rows = await tx
      .select({ id: employees.id })
      .from(employees)
      .where(
        and(
          eq(employees.companyId, companyId),
          eq(employees.active, true),
          eq(employees.employeeType, "Employee"),
          isNull(employees.deletedAt),
          inArray(employees.id, employeeIds)
        )
      );
    if (rows.length !== employeeIds.length) throw new AttendanceDeviceError("Employee not active in this Factory");
  }
  const existing = await tx
    .select()
    .from(people)
    .where(
      and(eq(people.companyId, companyId), eq(people.deviceId, action.deviceId), inArray(people.deviceUserId, pins))
    );
  const known = new Map(existing.map((row) => [row.deviceUserId, row]));
  const newRows = action.mappings.filter((entry) => {
    const prior = known.get(entry.deviceUserId);
    if (!prior) return true;
    if (
      !prior.active ||
      (entry.kind === "worker" ? prior.workerId !== entry.personId : prior.employeeId !== entry.personId)
    ) {
      throw new AttendanceDeviceError("A device PIN cannot be reassigned or reused after retirement", 409);
    }
    return false;
  });
  if (newRows.length) {
    await tx.insert(people).values(
      newRows.map((entry) => ({
        companyId,
        deviceId: action.deviceId,
        deviceUserId: entry.deviceUserId,
        workerId: entry.kind === "worker" ? entry.personId : null,
        employeeId: entry.kind === "employee" ? entry.personId : null,
      }))
    );
  }
  return { added: newRows.length, existing: action.mappings.length - newRows.length };
}

export async function changeAttendanceDevice(
  db: Database,
  companyId: number,
  companyType: string,
  actor: AuditActor,
  action: AttendanceDeviceAction
) {
  return db.transaction(async (tx) => {
    if (action.action === "register") {
      if (!validDeviceTimezone(action.timezone)) throw new AttendanceDeviceError("Invalid IANA timezone");
      const [location] = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.companyId, companyId), eq(locations.id, action.locationId), eq(locations.active, true)))
        .limit(1);
      if (!location) throw new AttendanceDeviceError("Location not active in this Factory");
      const credential = createDeviceCredential();
      const [row] = await tx
        .insert(devices)
        .values({
          companyId,
          companyType,
          locationId: action.locationId,
          name: action.name,
          serialNumber: action.serialNumber,
          model: action.model,
          timezone: action.timezone,
          credentialHash: hashDeviceCredential(credential),
        })
        .onConflictDoNothing({ target: devices.serialNumber })
        .returning({ id: devices.id });
      if (!row) throw new AttendanceDeviceError("Serial already registered", 409);
      await writeAuditEvent(
        {
          ...actor,
          companyId,
          action: "create",
          tableName: "factory_attendance_devices",
          recordId: row.id,
          changes: { serialNumber: { new: action.serialNumber }, name: { new: action.name } },
        },
        tx
      );
      return { deviceId: row.id, credential };
    }
    const [device] = await tx
      .select()
      .from(devices)
      .where(and(eq(devices.companyId, companyId), eq(devices.id, action.deviceId)))
      .for("update")
      .limit(1);
    if (!device) throw new AttendanceDeviceError("Device not found", 404);
    const where = and(eq(devices.companyId, companyId), eq(devices.id, device.id));
    const audit = async (operation: string, count?: number) =>
      writeAuditEvent(
        {
          ...actor,
          companyId,
          action: "update",
          tableName: "factory_attendance_devices",
          recordId: device.id,
          changes: { operation: { new: operation }, ...(count !== undefined ? { count: { new: count } } : {}) },
        },
        tx
      );
    switch (action.action) {
      case "enable":
        if (action.enabled && !device.credentialHash) throw new AttendanceDeviceError("Provision a credential first");
        await tx.update(devices).set({ enabled: action.enabled, updatedAt: new Date() }).where(where);
        await audit(action.enabled ? "enable" : "disable");
        return { ok: true };
      case "rotate": {
        const credential = createDeviceCredential();
        await tx
          .update(devices)
          .set({ credentialHash: hashDeviceCredential(credential), enabled: false, updatedAt: new Date() })
          .where(where);
        await audit("rotate credential; disable");
        return { credential, deviceId: device.id };
      }
      case "map": {
        const result = await mapPeople(tx, companyId, action);
        await audit("map people", result.added);
        return result;
      }
      case "retire": {
        const result = await tx
          .update(people)
          .set({ active: false, updatedAt: new Date() })
          .where(and(eq(people.id, action.mappingId), eq(people.companyId, companyId), eq(people.deviceId, device.id)))
          .returning({ id: people.id });
        if (!result.length) throw new AttendanceDeviceError("Mapping not found", 404);
        await audit("retire mapping", 1);
        return { ok: true };
      }
    }
  });
}

export async function getActiveFactoryType(db: AttendanceDatabase, companyId: number): Promise<string | null> {
  const [company] = await db
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true)))
    .limit(1);
  return company && ["factory", "factory_v2"].includes(company.companyType) ? company.companyType : null;
}
