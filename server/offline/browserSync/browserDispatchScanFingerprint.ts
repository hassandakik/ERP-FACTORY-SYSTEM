import { hashEvidence } from "../../edge/edgeSyncStageProtocol.mjs";

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string,unknown> : {};
}
const positiveId = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value < 1e9;
const open = (value: unknown) => value === "DRAFT" || value === "LOADING";
const stamp = (value: unknown) => value == null ? null : new Date(String(value instanceof Date ? value.toISOString() : value)).toISOString();

/** Ignore mutable scan totals/status transition DRAFT->LOADING so multiple
 * pending barcodes can apply in order. Include identities, destination,
 * reopened/dispatched timestamps and the proforma quantities/prices. */
export function browserDispatchScanFingerprint(rawBatch: unknown, rawRide: unknown, rawLines: readonly unknown[]): string | null {
  const b = fields(rawBatch), ride = fields(rawRide);
  if (!positiveId(b.id) || !positiveId(b.companyId) || !positiveId(b.customerId) ||
      !positiveId(ride.id) || !open(b.status) || !open(ride.status) ||
      b.finalOrderId != null || b.cancelledAt != null ||
      (b.priceMode !== "PER_BALE" && b.priceMode !== "PER_KG") || b.currency !== "USD" ||
      (b.proformaId != null && (!positiveId(b.proformaId) || !rawLines.length)) ||
      rawLines.length > 2000) return null;
  const lines = rawLines.map(fields).sort((left,right)=>Number(left.id)-Number(right.id));
  if (lines.some(line=>!positiveId(line.id) || typeof line.articleCode !== "string" ||
      !Number.isSafeInteger(line.quantity) || typeof line.pricePerBale !== "string") ||
      new Set(lines.map(line=>line.articleCode)).size !== lines.length) return null;
  try {
    return hashEvidence({
      version: "browser-dispatch-scan-v1",
      batch: [b.companyId,b.id,b.customerId,b.proformaId,b.batchNumber,b.batchDate,b.currency,b.priceMode,b.destination],
      ride: [ride.id,ride.rideNumber,ride.truckPlate,ride.driverName,ride.destination ?? null,stamp(ride.reopenedAt),stamp(ride.dispatchedAt)],
      lines: lines.map(line=>[line.id,line.articleCode,line.quantity,line.pricePerBale]),
    });
  } catch { return null; }
}
