import { displayName, usableDisplayName } from "./terminalDisplayName";
import { acceptDisplayResponse, nextDisplayCommand } from "./terminalNameUpdate";
import { acceptInfo, nextProbe, recordVerifiedPin } from "./terminalInventory";
import { and, eq } from "drizzle-orm";
import {
  factoryAttendanceDevices as devices,
  factoryAttendanceDevicePeople as links,
  factoryAttendanceScanEvents as scans,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import type { AttendanceDeviceAction, AttendanceMappingInput } from "@shared/factoryAttendanceDeviceContract";
import type { Provisioning, ProvisionJob } from "@shared/attendanceProvisioning";
import { searchPersonnel } from "./attendancePersonnel";
import { validPersonnelName } from "./personnelSyncPlan";
import { createNewPersonnelCommand } from "./personnelSyncProtocol";
import type { DirectoryOperation } from "./deviceDirectory";

type Device = typeof devices.$inferSelect;
type Action = Extract<AttendanceDeviceAction, { action: "syncPersonnel" | "autoPersonnel" }>;
const keyOf = (p: { kind: string; id: number }) => p.kind + ":" + p.id;
const canonical = (pin: string) => pin.replace(/^0+(?=\d)/, "");
const normalize = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const keyForLink = (p: typeof links.$inferSelect) => (p.workerId ? "worker:" + p.workerId : "employee:" + p.employeeId);

export function checkReservations(state: Provisioning, rows: AttendanceMappingInput[]) {
  return rows.every(
    (r) =>
      !state.jobs?.some((j) => canonical(j.pin) === canonical(r.deviceUserId) || j.key === r.kind + ":" + r.personId)
  );
}

async function context(tx: DbTransaction, d: Device) {
  const { people, peopleTruncated } = await searchPersonnel(tx, d.companyId, "", 5000);
  if (peopleTruncated) throw Error("Personnel limit exceeded");
  const mapped = await tx
    .select()
    .from(links)
    .where(and(eq(links.companyId, d.companyId), eq(links.deviceId, d.id)));
  const history = await tx
    .selectDistinct({ pin: scans.deviceUserId })
    .from(scans)
    .where(and(eq(scans.companyId, d.companyId), eq(scans.deviceId, d.id)));
  const reserved = [
    ...history.map((h) => h.pin),
    ...mapped.map((m) => m.deviceUserId),
    ...d.userDirectory.map((u) => u.deviceUserId),
  ];
  return { people, mapped, used: new Set(reserved.map(canonical)) };
}
type Context = Awaited<ReturnType<typeof context>>;

export function allocationPins(occupied: ReadonlySet<string>, jobs: ProvisionJob[]) {
  return new Set([...occupied, ...jobs.map((j) => canonical(j.pin))]);
}

function safeUnsent(j: ProvisionJob) {
  return (
    j.state === "review" &&
    j.attempts === 0 &&
    !j.commandId &&
    !j.sentAt &&
    /^1[0-9]{4}$/.test(j.pin) &&
    validPersonnelName(j.name, 48)
  );
}

// Recheck only unsent reservations from the original automatic hire sweep.
// prepare still checks current payroll, directory, mapping and scan history.
export function recoverUnsent(s: Provisioning) {
  if (!s.auto || s.reservationsChecked) return;
  s.reservationsChecked = true;
  for (const j of s.jobs ?? []) {
    if (safeUnsent(j)) j.state = "queued";
  }
}

function validLabel(original: string, label: string) {
  return validPersonnelName(original, 256) && validPersonnelName(label, 48) && usableDisplayName(original, label);
}

function reserve(d: Device, c: Context, selection: string[] | "all") {
  const state = d.provisioning;
  const jobs = (state.jobs ??= []);
  const keys = new Set([...jobs.map((j) => j.key), ...c.mapped.map(keyForLink)]);
  const names = new Set(d.userDirectory.map((u) => normalize(u.name)));
  const allocated = allocationPins(c.used, jobs);
  let pin = 10001;
  const before = jobs.length;
  for (const p of c.people) {
    const key = keyOf(p);
    if (keys.has(key) || (selection !== "all" && !selection.includes(key))) continue;
    while (allocated.has(String(pin))) pin++;
    const label = displayName(d.serialNumber, p.name);
    const review = names.has(normalize(label)) || !validLabel(p.name, label);
    jobs.push({
      key,
      pin: String(pin++),
      name: p.name,
      displayName: label,
      state: review ? "review" : "queued",
      attempts: 0,
    });
  }
  return jobs.length - before;
}

export async function queuePersonnel(tx: DbTransaction, d: Device, action: Action) {
  const c = await context(tx, d);
  const state = d.provisioning;
  let added = 0;
  if (action.action === "autoPersonnel") {
    state.auto = action.enabled;
    state.baseline = c.people.map(keyOf);
  } else {
    if (action.selection !== "all" && action.selection.some((k) => !c.people.some((p) => keyOf(p) === k)))
      throw Error("Inactive or out-of-scope selection");
    added = reserve(d, c, action.selection);
  }
  await tx
    .update(devices)
    .set({ provisioning: state, directoryRequestedAt: null })
    .where(and(eq(devices.companyId, d.companyId), eq(devices.id, d.id)));
  return { added };
}

export function receipt(state: Provisioning, id: number, result: number) {
  const job = state.jobs?.find((j) => j.commandId === id && j.state === "sent");
  if (job) {
    job.result = result;
    job.state = result < 0 ? "review" : "acknowledged";
  }
}

async function confirm(tx: DbTransaction, d: Device, c: Context, job: ProvisionJob) {
  const person = c.people.find((p) => keyOf(p) === job.key);
  if (
    !person ||
    person.name !== job.name ||
    c.mapped.some((m) => keyForLink(m) === job.key || canonical(m.deviceUserId) === job.pin)
  ) {
    job.state = "review";
    return;
  }
  const [row] = await tx
    .insert(links)
    .values({
      companyId: d.companyId,
      deviceId: d.id,
      deviceUserId: job.pin,
      workerId: person.kind === "worker" ? person.id : null,
      employeeId: person.kind === "employee" ? person.id : null,
    })
    .onConflictDoNothing()
    .returning({ id: links.id });
  job.state = row ? "verified" : "review";
}

async function readback(
  tx: DbTransaction,
  d: Device,
  op: Extract<DirectoryOperation, { kind: "upsert" }>,
  now: number
) {
  const s = d.provisioning;
  if (!d.directoryRequestedAt || now - d.directoryRequestedAt.getTime() > 60000) return;

  const inFlight = s.jobs?.filter((j) => j.state === "sent" || j.state === "acknowledged") ?? [];
  if (!inFlight.length) return;
  const c = await context(tx, d);
  for (const job of inFlight) {
    await reconcile({ tx, d, c, job, op, now, s });
  }
}

export function complete(s: Provisioning, now: number) {
  return (
    !!s.count && s.count === s.snapshot?.length && now - (s.snapshotAt ?? 0) < 60000 && now - (s.countAt ?? 0) < 300000
  );
}

function prepare(job: ProvisionJob, c: Context, d: Device, now: number) {
  const person = c.people.find((p) => keyOf(p) === job.key);
  if (
    !person ||
    person.name !== job.name ||
    c.used.has(job.pin) ||
    c.mapped.some((m) => keyForLink(m) === job.key) ||
    d.userDirectory.some((u) => normalize(u.name) === normalize(job.displayName ?? job.name))
  ) {
    job.state = "review";
    return null;
  }
  const s = d.provisioning;
  s.sequence = (s.sequence ?? 10000000) + 1;
  s.readAt = undefined;
  s.readId = undefined;
  job.commandId = s.sequence;
  job.sentAt = now;
  job.attempts++;
  job.state = "sent";
  return createNewPersonnelCommand(job.commandId, job.pin, job.displayName ?? job.name, 48);
}

async function dispatch(tx: DbTransaction, d: Device, now: number) {
  const s = d.provisioning;
  if (!s.auto && !s.jobs?.some((j) => j.state === "queued")) return null;
  if (!complete(s, now)) return null;
  const c = await context(tx, d);
  if (s.auto && now - (s.checkedAt ?? 0) > 60000) {
    const baseline = new Set(s.baseline);
    const fresh = c.people.map(keyOf).filter((k) => !baseline.has(k));
    reserve(d, c, fresh);
    s.baseline = [...baseline, ...fresh];
    s.checkedAt = now;
  }
  recoverUnsent(s);
  const pending = s.jobs?.find((j) => j.state === "queued");
  if (!pending) return null;
  return prepare(pending, c, d, now);
}

export async function processPersonnel(tx: DbTransaction, d: Device, op: DirectoryOperation, now: number) {
  const s = d.provisioning;
  acceptDisplayResponse(s, op);
  if (op.kind === "info") acceptInfo(d, op, now);
  if (op.kind === "receipt") receipt(s, op.id, op.result);
  if (op.kind === "upsert") await readback(tx, d, op, now);
  if (op.kind !== "poll" || !op.personnel) return null;
  const probe = nextProbe(d, now);
  if (probe !== undefined) return probe;
  if (op.labels && complete(s, now)) return nextDisplayCommand(tx, d, now);
  return dispatch(tx, d, now);
}

async function reconcile({
  tx,
  d,
  c,
  job,
  op,
  now,
  s,
}: {
  tx: DbTransaction;
  d: Device;
  c: Context;
  job: ProvisionJob;
  op: Extract<DirectoryOperation, { kind: "upsert" }>;
  now: number;
  s: Provisioning;
}) {
  const row = op.users.find((u) => u.deviceUserId === job.pin);
  if (row && row.name === (job.displayName ?? job.name)) {
    await confirm(tx, d, c, job);
    recordVerifiedPin(s, job, now);
  } else if (row) job.state = "review";
  else if (now - (job.sentAt ?? now) > 90000 && complete(s, now)) job.state = job.attempts < 3 ? "queued" : "review";
}
