import { sql } from "drizzle-orm";
import { db } from "../../db";
import { ReportSourceError, type ReportSourceResult } from "@shared/reportBuilder/dataSources";
import {
  REPORT_SNAPSHOT_LIMITS,
  reportSnapshotRequestSchema,
  type ReportSnapshot,
  type ReportSnapshotMetadata,
  type ReportDatasetProvenance,
} from "@shared/reportBuilder/snapshot";
import {
  assertIndependentReportTransaction,
  authorizeReportSource,
  executeReportSource,
  listReportSourceDescriptors,
  type ReportSourceGrant,
} from "./sourceEngine";
import { describeDataset, freezeReportData, normalizeSourceRequest, reportDateAt, sha256 } from "./snapshotProvenance";

export interface ReportSnapshotOptions {
  signal?: AbortSignal;
}

function makeCheckpoint(signal?: AbortSignal): () => void {
  const start = performance.now();
  return () => {
    if (signal?.aborted) throw new ReportSourceError("CANCELLED", "Report capture cancelled");
    if (performance.now() - start > REPORT_SNAPSHOT_LIMITS.timeoutMs) {
      throw new ReportSourceError("SNAPSHOT_TIMEOUT", "Report capture time budget exceeded");
    }
  };
}

/**
 * Capture all datasets before returning. The transaction ends before rendering,
 * artifact storage or WhatsApp I/O. No partial snapshot is returned on failure.
 * The caller must persist the provenance alongside its report run after capture.
 */
export async function captureReportSnapshot(
  input: unknown,
  grant: ReportSourceGrant,
  options: ReportSnapshotOptions = {}
): Promise<ReportSnapshot> {
  const checkpoint = makeCheckpoint(options.signal);
  checkpoint();
  assertIndependentReportTransaction();
  const parsed = reportSnapshotRequestSchema.safeParse(input);
  if (!parsed.success) throw new ReportSourceError("INVALID_REQUEST", "Invalid report snapshot request");
  const request = parsed.data;
  const planned = request.datasets.map((dataset) => {
    const sourceRequest = normalizeSourceRequest(dataset.request);
    return { key: dataset.key, request: sourceRequest, fingerprint: sha256(JSON.stringify(sourceRequest)) };
  });
  const authorized = new Set<string>();
  for (const dataset of planned) {
    checkpoint();
    if (!authorized.has(dataset.fingerprint)) {
      await authorizeReportSource(dataset.request, grant);
      authorized.add(dataset.fingerprint);
    }
  }
  checkpoint();

  const descriptors = new Map(listReportSourceDescriptors().map((descriptor) => [descriptor.id, descriptor]));
  const companyIds = [...new Set(planned.flatMap((dataset) => dataset.request.companyIds))].sort((a, b) => a - b);
  const snapshot = await db.transaction(
    async (tx) => {
      checkpoint();
      // The first statement establishes the MVCC snapshot and records database
      // statement time. Local settings do not leak onto the pooled connection.
      const capture = await tx.execute<{ captured_at: string }>(sql`
      SELECT to_char(statement_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS captured_at,
        set_config('statement_timeout', ${String(REPORT_SNAPSHOT_LIMITS.statementTimeoutMs)}, true),
        set_config('transaction_timeout', ${String(REPORT_SNAPSHOT_LIMITS.timeoutMs)}, true),
        set_config('TimeZone', 'UTC', true),
        set_config('DateStyle', 'ISO, YMD', true)
    `);
      const capturedAt = capture.rows[0]?.captured_at;
      if (!capturedAt || !Number.isFinite(Date.parse(capturedAt))) {
        throw new ReportSourceError("SOURCE_CONTRACT", "Database capture timestamp unavailable");
      }
      const captureDate = reportDateAt(capturedAt, request.timezone);
      if (request.reportingDate > captureDate) {
        throw new ReportSourceError("INVALID_REQUEST", "Reporting date is in the future");
      }
      if (
        request.reportingDate !== captureDate &&
        planned.some(({ request: sourceRequest }) => descriptors.get(sourceRequest.source)?.basis === "current-state")
      ) {
        throw new ReportSourceError(
          "INVALID_REQUEST",
          "Current-state sources cannot reconstruct a historical reporting date"
        );
      }

      const cache = new Map<string, { data: ReportSourceResult; provenance: ReportDatasetProvenance }>();
      const datasets: { key: string; data: ReportSourceResult }[] = [];
      const provenance: ReportDatasetProvenance[] = [];
      let rowCount = 0;
      let bytes = 0;
      for (const dataset of planned) {
        checkpoint();
        let entry = cache.get(dataset.fingerprint);
        if (!entry) {
          // Reuse an identical authorized dataset within this capture only.
          // Bound the next query by remaining report budget, never truncate.
          const remaining = request.maxRows - rowCount;
          const bounded = { ...dataset.request, maxRows: Math.min(dataset.request.maxRows, remaining) };
          const data = await executeReportSource(
            tx,
            bounded,
            checkpoint,
            REPORT_SNAPSHOT_LIMITS.pageRows,
            request.maxBytes - bytes
          );
          entry = { data, provenance: describeDataset(dataset.key, dataset.fingerprint, data) };
          cache.set(dataset.fingerprint, entry);
        }
        rowCount += entry.provenance.rowCount;
        bytes += entry.provenance.bytes;
        if (rowCount > request.maxRows || bytes > request.maxBytes) {
          throw new ReportSourceError("SOURCE_LIMIT", "Report-wide row or byte budget exceeded");
        }
        datasets.push({ key: dataset.key, data: entry.data });
        provenance.push({ ...entry.provenance, key: dataset.key });
      }
      checkpoint();
      const metadata: Omit<ReportSnapshotMetadata, "sha256"> = {
        version: 1,
        capturedAt,
        reportingDate: request.reportingDate,
        timezone: request.timezone,
        companyIds,
        consistency: "single-postgresql-repeatable-read",
        historicalKnowledgeReconstructed: false,
        rowCount,
        bytes,
        uniqueReads: cache.size,
        datasets: provenance,
      };
      return { metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) }, datasets };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
  checkpoint();
  return freezeReportData(snapshot);
}
