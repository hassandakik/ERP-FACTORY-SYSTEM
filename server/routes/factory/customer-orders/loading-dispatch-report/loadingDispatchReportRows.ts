// Row mappers for the Factory truck dispatch report: raw SQL rows and frozen
// closure snapshots into the report's shapes. No queries run here.
import type { ComparisonScan } from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchComparison";
import type {
  DispatchReport,
  DispatchReportAudit,
  DispatchReportClosure,
  DispatchReportTrip,
} from "./loadingDispatchReportData";

export type Raw = Record<string, unknown>;
export const str = (v: unknown) => (v == null ? "" : String(v));
export const nullable = (v: unknown) => (v == null ? null : String(v));
export const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
export const iso = (v: unknown): string | null => {
  if (v == null) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** A dispatch row as the report's trip. */
export function toTrip(t: Raw): DispatchReportTrip {
  return {
    id: str(t.id),
    dispatchNumber: num(t.dispatchNumber),
    status: str(t.status),
    truckPlate: nullable(t.truckPlate),
    driverName: nullable(t.driverName),
    destination: nullable(t.destination),
    notes: nullable(t.notes),
    containerNumberSnapshot: nullable(t.containerNumberSnapshot),
    createdByUsername: nullable(t.createdByUsername),
    createdAt: iso(t.createdAt),
    closedAt: iso(t.closedAt),
    closedByUsername: null,
  };
}

/** The completed-closure record's signed metadata. */
export function closureFromRecord(record: Raw): DispatchReportClosure {
  return {
    id: str(record.id),
    revision: num(record.revision),
    fingerprint: str(record.fingerprint),
    closedAt: iso(record.closedAt) ?? "",
    closedByUsername: str(record.closedByUsername),
    approvedWithDiscrepancies: record.approvedWithDiscrepancies === true,
    discrepancyReason: nullable(record.discrepancyReason),
    reopenedAt: iso(record.reopenedAt),
    reopenedByUsername: nullable(record.reopenedByUsername),
    reopenReason: nullable(record.reopenReason),
  };
}

/** The trip as captured in the closure's truck snapshot, closed by that closure. */
export function archivedTrip(
  trip: DispatchReportTrip,
  oldTruck: Raw,
  closure: DispatchReportClosure
): DispatchReportTrip {
  return {
    ...trip,
    dispatchNumber: num(oldTruck.dispatchNumber),
    truckPlate: nullable(oldTruck.truckPlate),
    driverName: nullable(oldTruck.driverName),
    destination: nullable(oldTruck.destination),
    notes: nullable(oldTruck.notes),
    containerNumberSnapshot: nullable(oldTruck.containerNumberSnapshot),
    createdByUsername: nullable(oldTruck.createdByUsername),
    createdAt: iso(oldTruck.createdAt),
    status: "CLOSED",
    closedAt: closure.closedAt,
    closedByUsername: closure.closedByUsername,
  };
}

/** The bale manifest frozen at close, attributed to the closed trip. */
export function archivedManifest(
  manifest: unknown[],
  dispatchId: number | undefined,
  dispatchNumber: number
): ComparisonScan[] {
  return manifest.map((row: unknown) => {
    const s = row && typeof row === "object" ? (row as Raw) : {};
    return {
      scanId: str(s.scanId),
      baleId: num(s.baleId),
      baleReference: str(s.baleReference),
      articleCode: str(s.articleCode),
      productName: str(s.productName),
      weightKg: num(s.weightKg),
      dispatchId: String(dispatchId),
      dispatchNumber,
      scannedBy: str(s.scannedByUsername),
      scannedAt: iso(s.scannedAt) ?? "",
    };
  });
}

/** An activity event row as a report audit entry. */
export function toAudit(r: Raw): DispatchReportAudit {
  return {
    id: str(r.id),
    dispatchId: str(r.dispatchId),
    eventType: str(r.eventType),
    actorUsername: str(r.actorUsername),
    createdAt: iso(r.createdAt) ?? "",
    details:
      r.details && typeof r.details === "object" && !Array.isArray(r.details)
        ? (r.details as Record<string, unknown>)
        : {},
  };
}

/** Loading header: the closure's archived labels when present, else the live loading. */
export function reportLoading(orderId: number, archivedLoading: Raw | null, meta: Raw): DispatchReport["loading"] {
  return {
    orderId,
    companyName: archivedLoading ? str(archivedLoading.companyName) : str(meta.companyName),
    customerName: archivedLoading ? nullable(archivedLoading.customerName) : nullable(meta.customerName),
    proformaName: archivedLoading ? nullable(archivedLoading.proformaName) : nullable(meta.proformaName),
    containerNumber: archivedLoading ? nullable(archivedLoading.containerNumber) : nullable(meta.containerNumber),
    status: archivedLoading ? str(archivedLoading.status) : str(meta.status),
  };
}

export function historicalMetadata(
  record: Raw,
  trip: DispatchReportTrip | null,
  closure: DispatchReportClosure,
  notices: string[]
) {
  let archivedLoading: Raw | null = null;
  // Historical trip metadata must come from the closure, not from a later
  // re-edit. Phase 7+ closures capture the full truck detail snapshot.
  const oldTruck =
    record.truck && typeof record.truck === "object" && !Array.isArray(record.truck) ? (record.truck as Raw) : null;
  if (oldTruck && trip) {
    const labels = oldTruck.loadingMetadata;
    if (labels && typeof labels === "object" && !Array.isArray(labels)) {
      archivedLoading = labels as Raw;
    }
    trip = archivedTrip(trip, oldTruck, closure);
  } else {
    notices.push("This closure predates saved truck metadata. Current truck details may have changed.");
    if (trip)
      trip = { ...trip, status: "CLOSED", closedAt: closure.closedAt, closedByUsername: closure.closedByUsername };
  }
  return { trip, archivedLoading };
}

export function addReportNotices(
  notices: string[],
  auditTruncated: boolean,
  source: DispatchReport["source"],
  closure: DispatchReportClosure | null
) {
  if (auditTruncated) notices.push("Activity sheet contains the 10,000 most recent events only.");

  if (source === "LIVE")
    notices.push("Live verification report; its counts may change until the truck dispatch is ended.");
  if (closure?.reopenedAt)
    notices.push("Historical closure was later reopened. This report represents the earlier signed revision.");
}
