import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import {
  ReportSourceError,
  type ReportSourceDescriptor,
  type ReportSourceId,
  type ReportSourceRequest,
  type ReportSourceResult,
} from "@shared/reportBuilder/dataSources";
import {
  REPORT_SNAPSHOT_LIMITS,
  reportSnapshotRequestSchema,
  type ReportSnapshot,
  type ReportSnapshotMetadata,
  type ReportSnapshotRequest,
  type ReportDatasetProvenance,
} from "@shared/reportBuilder/snapshot";
import {
  assertIndependentReportTransaction,
  authorizeReportSource,
  executeReportSource,
  listReportSourceDescriptors,
  type ReportSourceGrant,
} from "../source-engine/sourceEngine";
import { describeDataset, freezeReportData, normalizeSourceRequest, reportDateAt, sha256 } from "../automation-grant/snapshotProvenance";

export interface ReportSnapshotOptions {
  signal?: AbortSignal;
}

interface PlannedDataset {
  key: string;
  request: ReportSourceRequest;
  fingerprint: string;
}

/** Everything the capture transaction needs; built and authorized before it opens. */
interface CapturePlan {
  request: ReportSnapshotRequest;
  planned: readonly PlannedDataset[];
  descriptors: ReadonlyMap<ReportSourceId, ReportSourceDescriptor>;
  companyIds: number[];
  checkpoint: () => void;
}

interface CapturedDatasets {
  datasets: { key: string; data: ReportSourceResult }[];
  provenance: ReportDatasetProvenance[];
  rowCount: number;
  bytes: number;
  uniqueReads: number;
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

function planDatasets(request: ReportSnapshotRequest): PlannedDataset[] {
  return request.datasets.map((dataset) => {
    const sourceRequest = normalizeSourceRequest(dataset.request);
    return { key: dataset.key, request: sourceRequest, fingerprint: sha256(JSON.stringify(sourceRequest)) };
  });
}

async function authorizePlannedDatasets(
  planned: readonly PlannedDataset[],
  grant: ReportSourceGrant,
  checkpoint: () => void
): Promise<void> {
  const authorized = new Set<string>();
  for (const dataset of planned) {
    checkpoint();
    if (!authorized.has(dataset.fingerprint)) {
      await authorizeReportSource(dataset.request, grant);
      authorized.add(dataset.fingerprint);
    }
  }
}

/** The first statement establishes the MVCC snapshot and records database statement time. */
async function establishCaptureTime(tx: DbTransaction): Promise<string> {
  // Local settings do not leak onto the pooled connection.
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
  return capturedAt;
}

function assertReportingDate(plan: CapturePlan, capturedAt: string): void {
  const { request, planned, descriptors } = plan;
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
}

async function readPlannedDatasets(tx: DbTransaction, plan: CapturePlan): Promise<CapturedDatasets> {
  const { request, planned, checkpoint } = plan;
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
  return { datasets, provenance, rowCount, bytes, uniqueReads: cache.size };
}

async function captureInTransaction(
  tx: DbTransaction,
  plan: CapturePlan
): Promise<{ metadata: ReportSnapshotMetadata; datasets: { key: string; data: ReportSourceResult }[] }> {
  plan.checkpoint();
  const capturedAt = await establishCaptureTime(tx);
  assertReportingDate(plan, capturedAt);
  const captured = await readPlannedDatasets(tx, plan);
  plan.checkpoint();
  const metadata: Omit<ReportSnapshotMetadata, "sha256"> = {
    version: 1,
    capturedAt,
    reportingDate: plan.request.reportingDate,
    timezone: plan.request.timezone,
    companyIds: plan.companyIds,
    consistency: "single-postgresql-repeatable-read",
    historicalKnowledgeReconstructed: false,
    rowCount: captured.rowCount,
    bytes: captured.bytes,
    uniqueReads: captured.uniqueReads,
    datasets: captured.provenance,
  };
  return { metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) }, datasets: captured.datasets };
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
  const planned = planDatasets(request);
  await authorizePlannedDatasets(planned, grant, checkpoint);
  checkpoint();

  const plan: CapturePlan = {
    request,
    planned,
    descriptors: new Map(listReportSourceDescriptors().map((descriptor) => [descriptor.id, descriptor])),
    companyIds: [...new Set(planned.flatMap((dataset) => dataset.request.companyIds))].sort((a, b) => a - b),
    checkpoint,
  };
  const snapshot = await db.transaction((tx) => captureInTransaction(tx, plan), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
  checkpoint();
  return freezeReportData(snapshot);
}
