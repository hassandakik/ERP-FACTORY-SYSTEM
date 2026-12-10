import { compileTemplateSnapshot, type TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { ReportSourceResult } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { describeDataset, normalizeSourceRequest, sha256 } from "../automation-grant/snapshotProvenance";

type ExpectedDataset = NonNullable<ReturnType<typeof compileTemplateSnapshot>>["datasets"][number];
type DatasetProof = ReportSnapshot["metadata"]["datasets"][number];
type SourceRequest = ReturnType<typeof normalizeSourceRequest>;

const mismatch = (): never => {
  throw new WorksheetLayoutError("SNAPSHOT_MISMATCH", "Snapshot does not match saved template bindings");
};

/** Verifies the snapshot digest and that it captured exactly the datasets the template compiles to. */
function expectedSnapshotDatasets(
  definition: TemplateDefinition,
  snapshot: ReportSnapshot
): readonly ExpectedDataset[] {
  const { sha256: digest, ...metadata } = snapshot.metadata;
  if (sha256(JSON.stringify(metadata)) !== digest || metadata.consistency !== "single-postgresql-repeatable-read")
    mismatch();
  const expected = compileTemplateSnapshot(definition, metadata.reportingDate, metadata.timezone);
  if (!expected) return mismatch();
  if (snapshot.datasets.length !== expected.datasets.length || metadata.datasets.length !== expected.datasets.length)
    mismatch();
  return expected.datasets;
}

function selectionMatches(data: ReportSourceResult, request: SourceRequest): boolean {
  return (
    data.source === request.source &&
    JSON.stringify(data.companyIds) === JSON.stringify(request.companyIds) &&
    data.from === (request.from ?? null) &&
    data.asOf === (request.asOf ?? null) &&
    !(data.rows.length > request.maxRows)
  );
}

function verifiedDataset(
  entry: ExpectedDataset,
  data: ReportSourceResult | undefined,
  proof: DatasetProof | undefined
): ReportSourceResult {
  const request = normalizeSourceRequest(entry.request);
  const fingerprint = sha256(JSON.stringify(request));
  if (!data || !proof || !selectionMatches(data, request) || proof.requestSha256 !== fingerprint) {
    throw new WorksheetLayoutError("SNAPSHOT_MISMATCH", "Dataset selection does not match template");
  }
  const actual = describeDataset(entry.key, fingerprint, data);
  if (JSON.stringify(actual) !== JSON.stringify(proof)) mismatch();
  return data;
}

/** Internal trusted capture only; digest verification is integrity, not authorization. */
export function resolveLayoutDatasets(
  definition: TemplateDefinition,
  snapshot: ReportSnapshot | null
): Map<string, ReportSourceResult> {
  const result = new Map<string, ReportSourceResult>();
  if (!definition.bindings.length) {
    if (snapshot !== null)
      throw new WorksheetLayoutError("SNAPSHOT_MISMATCH", "Unexpected snapshot for static template");
    return result;
  }
  if (!snapshot) throw new WorksheetLayoutError("MISSING_DATASET", "Template requires a captured snapshot");
  const expected = expectedSnapshotDatasets(definition, snapshot);
  const proofs = new Map(snapshot.metadata.datasets.map((p) => [p.key, p]));
  const captured = new Map(snapshot.datasets.map((p) => [p.key, p.data]));
  if (proofs.size !== expected.length || captured.size !== expected.length) mismatch();
  for (const entry of expected) {
    result.set(entry.key, verifiedDataset(entry, captured.get(entry.key), proofs.get(entry.key)));
  }
  return result;
}
