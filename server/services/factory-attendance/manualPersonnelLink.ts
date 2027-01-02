import { and, eq } from "drizzle-orm";
import { factoryAttendanceDevices as devices } from "@shared/schema";
import type { AttendanceMappingInput } from "@shared/factoryAttendanceDeviceContract";
import type { Provisioning, ProvisionJob } from "@shared/attendanceProvisioning";
import type { DbTransaction } from "../../db";
import { checkReservations } from "./provisionPersonnel";

type Device = typeof devices.$inferSelect;

function neverSent(job: ProvisionJob) {
  return (
    (job.state === "review" || job.state === "queued") &&
    job.attempts === 0 &&
    job.commandId === undefined &&
    job.sentAt === undefined &&
    !job.rename
  );
}

// A privileged manual link to a real directory entry can replace an unsent
// reservation for that same person. A sent or retired PIN is never released.
export function planManualLink(state: Provisioning, directory: readonly string[], rows: AttendanceMappingInput[]) {
  const realPins = new Set(directory);
  const keys = rows.map((r) => r.kind + ":" + r.personId);
  if (new Set(keys).size !== keys.length) return null;
  const choices = new Map(rows.map((r, i) => [keys[i], r.deviceUserId]));
  const jobs = state.jobs?.filter((j) => {
    const chosen = choices.get(j.key);
    return !chosen || !realPins.has(chosen) || !neverSent(j);
  });
  const next = { ...state, jobs };
  return checkReservations(next, rows) ? next : null;
}

export async function prepareManualLink(tx: DbTransaction, device: Device, rows: AttendanceMappingInput[]) {
  const next = planManualLink(
    device.provisioning,
    device.userDirectory.map((u) => u.deviceUserId),
    rows
  );
  if (!next) return false;
  if (next.jobs?.length !== device.provisioning.jobs?.length) {
    await tx
      .update(devices)
      .set({ provisioning: next })
      .where(and(eq(devices.companyId, device.companyId), eq(devices.id, device.id)));
  }
  return true;
}
