import { and, eq } from "drizzle-orm";
import { factoryAttendanceDevicePeople as links, type FactoryAttendanceDevice } from "@shared/schema";
import type { ProvisionJob, Provisioning } from "@shared/attendanceProvisioning";
import type { DbTransaction } from "../../db";
import { displayName, displayUpdate } from "./terminalDisplayName";
import type { DirectoryOperation } from "./deviceDirectory";
import { queryPersonnelCommand } from "./personnelSyncProtocol";
import { searchPersonnel } from "./attendancePersonnel";

function acceptDisplayReceipt(s: Provisioning, id: number, result: number) {
  const request = s.jobs?.find((j) => j.rename?.id === id)?.rename;
  if (request && request.result === undefined) request.result = result;
}

// Only the registered relay can opt into the one-time, unenrolled roster conversion.
// Normal personnel polls never read or rewrite existing users.
export function acceptDisplayResponse(s: Provisioning, op: DirectoryOperation) {
  if (op.kind === "receipt") {
    acceptDisplayReceipt(s, op.id, op.result);
  }
  if (op.kind !== "upsert" || op.users.length !== 1) return;
  const row = op.users[0];
  const job = s.jobs?.find((j) => j.pin === row.deviceUserId);
  const request = job?.rename;
  if (!request || !job || request.verified !== undefined) return;
  if (!request.sentAt) request.originalMatched = row.name === job.name;
  else if (request.readAt) request.verified = row.name === job.displayName;
}

function nextId(s: Provisioning) {
  s.sequence = (s.sequence ?? 10000000) + 1;
  return s.sequence;
}

type Device = Pick<FactoryAttendanceDevice, "provisioning" | "serialNumber" | "userDirectory">;

export function eligibleLabel(d: Device, j: ProvisionJob) {
  if (j.state !== "verified" || j.rename || j.displayName || !/^1\d{4}$/.test(j.pin)) return false;
  const alias = displayName(d.serialNumber, j.name);
  if (alias === j.name || !/^[A-Za-z][A-Za-z '-]{0,47}$/.test(alias)) return false;
  return (
    d.userDirectory.some((u) => u.deviceUserId === j.pin && u.name === j.name) &&
    !d.userDirectory.some((u) => u.name.toLowerCase() === alias.toLowerCase())
  );
}

async function activeLink(tx: DbTransaction, d: FactoryAttendanceDevice, j: ProvisionJob) {
  const [m] = await tx
    .select()
    .from(links)
    .where(
      and(
        eq(links.companyId, d.companyId),
        eq(links.deviceId, d.id),
        eq(links.deviceUserId, j.pin),
        eq(links.active, true)
      )
    )
    .limit(1);
  if (!m) return false;
  const key = m.workerId ? "worker:" + m.workerId : "employee:" + m.employeeId;
  if (key !== j.key) return false;
  const { people } = await searchPersonnel(tx, d.companyId, "", 5000);
  return people.some((p) => p.kind + ":" + p.id === key && p.name === j.name);
}

function invalidEvidence(req: NonNullable<ProvisionJob["rename"]>, now: number) {
  return now - req.checkedAt > 60000 || req.originalMatched === false || (req.result ?? 0) < 0;
}

export function advanceLabel(s: Provisioning, j: ProvisionJob, now: number) {
  const req = j.rename;
  if (!req || !j.displayName || req.verified !== undefined) return null;
  if (invalidEvidence(req, now)) {
    req.verified = false;
    return null;
  }
  if (!req.originalMatched) return null;
  if (!req.sentAt) {
    req.sentAt = now;
    req.id = nextId(s);
    return displayUpdate(req.id, j.pin, j.displayName);
  }
  if (req.readAt && now - req.readAt < 15000) return null;
  req.readAt = now;
  return queryPersonnelCommand(nextId(s), j.pin);
}

// A network interruption after a successful update may prevent its first readback.
// On an opted-in poll allow one read, never a second name write.
export function resumeReadback(s: Provisioning, now: number) {
  const job = s.jobs?.find((j) => j.rename?.sentAt && j.rename.result === 0 && !j.rename.readAt && !j.rename.verified);
  const req = job?.rename;
  if (!job || !req || now - req.checkedAt < 60000) return null;
  req.verified = undefined;
  req.readAt = now;
  return queryPersonnelCommand(nextId(s), job.pin);
}

export async function nextDisplayCommand(tx: DbTransaction, d: FactoryAttendanceDevice, now: number) {
  const s = d.provisioning;
  const resumed = resumeReadback(s, now);
  if (resumed) return resumed;
  const pending = s.jobs?.find((j) => j.rename && j.rename.verified === undefined);
  if (pending) {
    if (!pending.rename?.sentAt && !(await activeLink(tx, d, pending))) {
      if (pending.rename) pending.rename.verified = false;
      return null;
    }
    return advanceLabel(s, pending, now);
  }
  const job = s.jobs?.find((j) => eligibleLabel(d, j));
  if (!job) return null;
  if (!(await activeLink(tx, d, job))) {
    job.rename = { checkedAt: now, verified: false };
    return null;
  }
  job.displayName = displayName(d.serialNumber, job.name);
  job.rename = { checkedAt: now };
  return queryPersonnelCommand(nextId(s), job.pin);
}
