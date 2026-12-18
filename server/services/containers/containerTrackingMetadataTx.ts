import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";

import type { DbTransaction } from "../../db";
import { writeAuditEvent } from "../audit/auditService";
import { containers } from "@shared/schema";

export type ContainerTrackingPatch = Partial<{
  eta: string;
  transporter: string;
  numberPlate: string;
  trackingLocation: string;
  borderDate: string;
  docsSentDate: string;
}>;

const TRACKING_FIELDS = new Set([
  "eta",
  "transporter",
  "numberPlate",
  "trackingLocation",
  "borderDate",
  "docsSentDate",
]);
const CLOSED_STATUSES = new Set(["offloaded", "closed", "completed"]);

type TrackingRow = typeof containers.$inferSelect;

export function containerTrackingRevision(row: TrackingRow): string {
  const snapshot = {
    companyId: row.companyId,
    containerId: row.id,
    status: row.status,
    shopName: row.shopName,
    eta: row.eta,
    etaSource: row.etaSource,
    transporter: row.transporter,
    transportFee: row.transportFee,
    numberPlate: row.numberPlate,
    trackingLocation: row.trackingLocation,
    borderDate: row.borderDate,
    offloadDate: row.offloadDate,
    agent: row.agent,
    dutyFee: row.dutyFee,
    docReceived: row.docReceived,
    trackingDescription: row.trackingDescription,
    docsSentDate: row.docsSentDate,
    freightStatus: row.freightStatus,
    trackingLink: row.trackingLink,
    blDocs: row.blDocs,
  };
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

function validDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validatePatch(patch: ContainerTrackingPatch) {
  const entries = Object.entries(patch);
  if (!entries.length || entries.some(([key]) => !TRACKING_FIELDS.has(key))) throw new Error("Invalid tracking patch");
  for (const [key, value] of entries) {
    validateTrackingValue(key, value);
  }
}

export async function loadContainerTrackingTx(
  tx: DbTransaction,
  input: { companyId: number; containerId: number; lock?: boolean }
): Promise<TrackingRow> {
  let query = tx
    .select()
    .from(containers)
    .where(and(eq(containers.id, input.containerId), eq(containers.companyId, input.companyId)))
    .limit(1);
  if (input.lock) query = query.for("update") as typeof query;
  const [row] = await query;
  if (!row) throw new Error("Container unavailable");
  return row;
}

export async function updateContainerTrackingMetadataTx(
  tx: DbTransaction,
  input: {
    actorUserId: string;
    companyId: number;
    containerId: number;
    expectedRevision: string;
    idempotencyKey: string;
    patch: ContainerTrackingPatch;
  }
): Promise<TrackingRow> {
  validatePatch(input.patch);
  const before = await loadContainerTrackingTx(tx, {
    companyId: input.companyId,
    containerId: input.containerId,
    lock: true,
  });
  if (CLOSED_STATUSES.has(before.status.trim().toLowerCase()))
    throw new Error("Closed container tracking is read only");
  if (containerTrackingRevision(before) !== input.expectedRevision)
    throw new Error("Container tracking revision changed");
  if (Object.entries(input.patch).every(([key, value]) => before[key as keyof TrackingRow] === value)) {
    throw new Error("Container tracking already matches");
  }
  const [updated] = await tx
    .update(containers)
    .set(input.patch)
    .where(and(eq(containers.id, input.containerId), eq(containers.companyId, input.companyId)))
    .returning();
  if (!updated || updated.status !== before.status) throw new Error("Container tracking update failed");
  await writeAuditEvent(
    {
      userId: input.actorUserId,
      username: "hmd-connector",
      companyId: input.companyId,
      action: "update",
      tableName: "containers",
      recordId: input.containerId,
      recordIdentifier: input.idempotencyKey,
      changes: Object.fromEntries(
        Object.entries(input.patch).map(([field, value]) => [
          field,
          { old: before[field as keyof TrackingRow], new: value },
        ])
      ),
    },
    tx
  );
  return updated;
}

function validateTrackingValue(key: string, value: unknown) {
  if (
    typeof value !== "string" ||
    !value ||
    value.trim() !== value ||
    Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  ) {
    throw new Error("Invalid tracking value");
  }
  if (["eta", "borderDate", "docsSentDate"].includes(key) && !validDay(value)) throw new Error("Invalid tracking date");
  const maximum = trackingLimit(key);
  if (value.length > maximum) throw new Error("Tracking value too long");
}

function trackingLimit(key: string) {
  return key === "transporter" ? 100 : key === "numberPlate" ? 40 : key === "trackingLocation" ? 120 : 10;
}
