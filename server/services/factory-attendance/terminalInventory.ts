import type { FactoryAttendanceDevice } from "@shared/schema";
import type { Provisioning, ProvisionJob } from "@shared/attendanceProvisioning";
import type { DirectoryOperation } from "./deviceDirectory";
import { queryPersonnelCommand } from "./personnelSyncProtocol";

type Inventory = Pick<FactoryAttendanceDevice, "userDirectory" | "provisioning" | "firmwareVersion">;
function nextId(s: Provisioning) {
  s.sequence = (s.sequence ?? 10000000) + 1;
  return s.sequence;
}

export function acceptInfo(d: Inventory, info: Extract<DirectoryOperation, { kind: "info" }>, now: number) {
  const s = d.provisioning;
  if (s.infoId !== info.id || now - (s.infoAt ?? 0) > 60000) return;
  s.infoId = undefined;
  d.firmwareVersion = info.firmware;
  s.capacity = info.capacity;
  s.count = info.count;
  s.countAt = now;
  const pins = d.userDirectory.map((u) => u.deviceUserId);
  if (pins.length !== info.count || new Set(pins).size !== info.count) {
    s.snapshotAt = undefined;
    return;
  }
  s.snapshot = pins;
  s.snapshotAt = now;
}

export function recordVerifiedPin(s: Provisioning, job: ProvisionJob, now: number) {
  if (job.state !== "verified" || !s.snapshot || s.snapshot.includes(job.pin)) return;
  s.snapshot.push(job.pin);
  s.count = s.snapshot.length;
  s.snapshotAt = now;
  s.readAt = undefined;
  s.readId = undefined;
}

// Never issue an unfiltered USERINFO query. This firmware can append biometric records.
// An uncertain write is reconciled by reading only the new, unlinked PIN.
function verifyNewPin(s: Provisioning, job: ProvisionJob, now: number) {
  if (!job.sentAt || now - job.sentAt > 180000) {
    job.state = "review";
    return null;
  }
  if (s.readAt && now - s.readAt < 20000) return null;
  s.readAt = now;
  s.readId = nextId(s);
  return queryPersonnelCommand(s.readId, job.pin);
}

function needsInfo(s: Provisioning, now: number) {
  return !s.countAt || now - s.countAt >= 120000 || !s.snapshotAt || now - s.snapshotAt >= 60000;
}

export function nextProbe(d: Inventory, now: number): string | null | undefined {
  const s = d.provisioning;
  const pending = s.jobs?.find((j) => j.state === "sent" || j.state === "acknowledged");
  if (pending) return verifyNewPin(s, pending, now);
  if (!s.jobs?.some((j) => j.state === "queued") && !s.auto) return null;
  if (needsInfo(s, now)) {
    if (s.infoAt && now - s.infoAt < 30000) return null;
    s.infoAt = now;
    s.infoId = nextId(s);
    return `C:${s.infoId}:INFO\n`;
  }
  if (!s.capacity || s.capacity <= (s.count ?? 0)) return null;
  return undefined;
}
