import { recordFacePresence } from "./facePresence";
import { processPersonnel } from "./provisionPersonnel";
import { and, eq } from "drizzle-orm";
import { companies, factoryAttendanceDevices, factoryAttendanceScanEvents, locations } from "@shared/schema";
import { db as applicationDb, type Database, type DbTransaction } from "../../db";
import { pcLocalMode } from "../../offline/pcLocal/pcLocalMode";
import {
  createTenantDatabaseScope,
  runWithDatabaseMaintenanceScope,
  runWithDatabaseScopeRuntimeContext,
} from "../security/databaseScopeRuntimeContext";
import { matchesDeviceCredential } from "./deviceCredential";
import { createAttendanceTimeResolver, validDeviceSerial, type AttendancePunch } from "./taPushProtocol";

import { directoryUpdate, type DirectoryOperation } from "./deviceDirectory";

const devices = factoryAttendanceDevices;

// The only cross-tenant lookup is by exact unique serial, and only after a
// syntactically valid high-entropy bearer is supplied. No device data is
// returned to the caller. The write is rechecked inside the resolved tenant.
export async function acceptAttendanceDeviceRequest(
  db: Database,
  serial: string,
  credential: string,
  punches?: AttendancePunch[],
  directory?: DirectoryOperation
): Promise<boolean | string> {
  if (pcLocalMode() || !validDeviceSerial(serial) || !/^[a-f0-9]{64}$/.test(credential)) return false;
  // Drizzle builders are lazy thenables: await inside the maintenance context.
  const [candidate] = await runWithDatabaseMaintenanceScope(
    "factory attendance device authentication",
    async () =>
      await db
        .select({
          id: devices.id,
          companyId: devices.companyId,
          credentialHash: devices.credentialHash,
          enabled: devices.enabled,
        })
        .from(devices)
        .where(eq(devices.serialNumber, serial))
        .limit(1)
  );
  if (!candidate?.enabled || !matchesDeviceCredential(credential, candidate.credentialHash)) return false;

  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(candidate.companyId), () =>
    db.transaction(async (tx) => {
      const [device] = await tx
        .select()
        .from(devices)
        .where(and(eq(devices.id, candidate.id), eq(devices.companyId, candidate.companyId)))
        .for("update")
        .limit(1);
      if (!device?.enabled || !matchesDeviceCredential(credential, device.credentialHash)) return false;
      const [company] = await tx
        .select({ active: companies.active, companyType: companies.companyType })
        .from(companies)
        .where(eq(companies.id, device.companyId))
        .limit(1);
      if (!company?.active || !["factory", "factory_v2"].includes(company.companyType)) return false;
      const [location] = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(
          and(
            eq(locations.id, device.locationId),
            eq(locations.companyId, device.companyId),
            eq(locations.active, true)
          )
        )
        .limit(1);
      if (!location) return false;
      const now = new Date();
      await savePunches(tx, device, punches, now);
      if (punches?.length || directory?.kind === "poll") await recordFacePresence(tx, device, now);
      const update = await syncDevice(tx, device, directory, now);
      await tx
        .update(devices)
        .set({ lastSeenAt: now, ...(punches !== undefined ? { lastSyncAt: now } : {}), ...update.patch })
        .where(and(eq(devices.id, device.id), eq(devices.companyId, device.companyId)));
      return update.command ?? true;
    })
  );
}

export function acceptCloudAttendanceDeviceRequest(
  serial: string,
  credential: string,
  punches?: AttendancePunch[],
  directory?: DirectoryOperation
) {
  return acceptAttendanceDeviceRequest(applicationDb, serial, credential, punches, directory);
}

async function savePunches(
  tx: DbTransaction,
  device: typeof devices.$inferSelect,
  punches: AttendancePunch[] | undefined,
  now: Date
) {
  if (punches?.length) {
    const resolveTime = createAttendanceTimeResolver(device.timezone);
    await tx
      .insert(factoryAttendanceScanEvents)
      .values(
        punches.map((punch) => ({
          ...punch,
          companyId: device.companyId,
          deviceId: device.id,
          locationId: device.locationId,
          deviceTimezone: device.timezone,
          occurredAt: resolveTime(punch.deviceLocalAt),
          receivedAt: now,
        }))
      )
      .onConflictDoNothing({
        target: [
          factoryAttendanceScanEvents.companyId,
          factoryAttendanceScanEvents.deviceId,
          factoryAttendanceScanEvents.deviceUserId,
          factoryAttendanceScanEvents.deviceLocalAt,
          factoryAttendanceScanEvents.punchState,
          factoryAttendanceScanEvents.verifyMode,
          factoryAttendanceScanEvents.workCode,
        ],
      });
  }
}

async function syncDevice(
  tx: DbTransaction,
  device: typeof devices.$inferSelect,
  op: DirectoryOperation | undefined,
  now: Date
) {
  const standard = directoryUpdate(device, op, now);
  if (!op) return standard;
  const command = await processPersonnel(tx, device, op, now.getTime());
  const metadata = {
    provisioning: device.provisioning,
    firmwareVersion: op.kind === "poll" ? (op.firmware ?? device.firmwareVersion) : device.firmwareVersion,
  };
  if (op.kind === "info") metadata.firmwareVersion = device.firmwareVersion;
  if (op.kind === "poll" && op.personnel)
    return {
      command,
      patch: {
        ...metadata,
        directoryRequestedAt: command?.includes("QUERY USERINFO PIN=") ? now : device.directoryRequestedAt,
      },
    };
  return { ...standard, patch: { ...standard.patch, ...metadata } };
}
