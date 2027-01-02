import { and, eq } from "drizzle-orm";
import { factoryAttendanceDevices as devices, factoryAttendanceDevicePeople as people } from "@shared/schema";
import { MAX_DIRECTORY_USERS, type DirectoryEntry, type DirectoryUser } from "@shared/factoryAttendanceDirectory";
import type { Database } from "../../db";

export const DIRECTORY_QUERY_INTERVAL_MS = 120_000;
const DIRECTORY_FRESH_MS = 24 * 60 * 60 * 1000;

export type DirectoryOperation =
  | { kind: "poll"; labels?: boolean; personnel?: boolean; count?: number; firmware?: string }
  | { kind: "info"; id: number; count: number; capacity: number; firmware: string }
  | { kind: "receipt"; id: number; result: number }
  | { kind: "upsert"; users: DirectoryUser[] };

export function mergeDirectory(
  existing: DirectoryEntry[],
  incoming: DirectoryUser[],
  now: Date,
  retained: readonly string[] = []
): DirectoryEntry[] {
  const cutoff = now.getTime() - DIRECTORY_FRESH_MS;
  const keep = new Set(retained);
  const entries = new Map(
    existing
      .filter((row) => keep.has(row.deviceUserId) || Date.parse(row.seenAt) >= cutoff)
      .map((row) => [row.deviceUserId, row])
  );
  for (const user of incoming) entries.set(user.deviceUserId, { ...user, seenAt: now.toISOString() });
  if (entries.size > MAX_DIRECTORY_USERS) throw new Error("Device directory capacity exceeded");
  return [...entries.values()];
}

export function directoryQueryCommand(now: Date): string {
  return `C:${Math.floor(now.getTime() / 1000)}:DATA QUERY USERINFO\n`;
}

export function directoryUpdate(
  device: Pick<typeof devices.$inferSelect, "directoryRequestedAt" | "userDirectory"> &
    Partial<Pick<typeof devices.$inferSelect, "provisioning">>,
  operation: DirectoryOperation | undefined,
  now: Date
) {
  if (operation?.kind === "upsert")
    return {
      patch: {
        userDirectory: mergeDirectory(device.userDirectory, operation.users, now, device.provisioning?.snapshot),
        directorySyncedAt: now,
      },
      command: null,
    };
  if (
    operation?.kind === "poll" &&
    (!device.directoryRequestedAt ||
      now.getTime() - device.directoryRequestedAt.getTime() >= DIRECTORY_QUERY_INTERVAL_MS)
  )
    return { patch: { directoryRequestedAt: now }, command: directoryQueryCommand(now) };
  return { patch: {}, command: null };
}

/** Existing company-scoped mapping records remain the sole identity authority. */
export async function loadDeviceDirectory(db: Database, companyId: number, deviceId: number) {
  const scope = and(eq(devices.companyId, companyId), eq(devices.id, deviceId));
  const [[device], mappings] = await Promise.all([
    db
      .select({
        provisioning: devices.provisioning,
        entries: devices.userDirectory,
        syncedAt: devices.directorySyncedAt,
      })
      .from(devices)
      .where(scope)
      .limit(1),
    db
      .select({
        deviceUserId: people.deviceUserId,
        workerId: people.workerId,
        employeeId: people.employeeId,
        active: people.active,
      })
      .from(people)
      .where(and(eq(people.companyId, companyId), eq(people.deviceId, deviceId)))
      .limit(MAX_DIRECTORY_USERS),
  ]);
  const entries = new Map((device?.entries ?? []).map((row) => [row.deviceUserId, row]));
  const mapped = new Map(mappings.map((row) => [row.deviceUserId, row]));
  const cutoff = Date.now() - DIRECTORY_FRESH_MS;
  return {
    provisioning: device?.provisioning,
    directorySyncedAt: device?.syncedAt?.toISOString() ?? null,
    directoryUsers: [...entries.values()]
      .filter((row) => Date.parse(row.seenAt) >= cutoff || mapped.has(row.deviceUserId))
      .map((row) => {
        const mapping = mapped.get(row.deviceUserId);
        return {
          ...row,
          workerId: mapping?.workerId ?? null,
          employeeId: mapping?.employeeId ?? null,
          mappingActive: mapping?.active ?? null,
        };
      }),
  };
}
