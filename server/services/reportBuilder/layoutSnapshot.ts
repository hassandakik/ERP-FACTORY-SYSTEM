import { compileTemplateSnapshot, type TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { ReportSourceResult } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { describeDataset, normalizeSourceRequest, sha256 } from "./snapshotProvenance";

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
  const { sha256: digest, ...metadata } = snapshot.metadata;
  const fail = (): never => {
    throw new WorksheetLayoutError("SNAPSHOT_MISMATCH", "Snapshot does not match saved template bindings");
  };
  if (sha256(JSON.stringify(metadata)) !== digest || metadata.consistency !== "single-postgresql-repeatable-read")
    fail();
  const expected = compileTemplateSnapshot(definition, metadata.reportingDate, metadata.timezone);
  if (!expected) return fail();
  if (snapshot.datasets.length !== expected.datasets.length || metadata.datasets.length !== expected.datasets.length)
    fail();
  const proofs = new Map(metadata.datasets.map((p) => [p.key, p]));
  const captured = new Map(snapshot.datasets.map((p) => [p.key, p.data]));
  if (proofs.size !== expected.datasets.length || captured.size !== expected.datasets.length) fail();
  for (const entry of expected.datasets) {
    const data = captured.get(entry.key);
    const proof = proofs.get(entry.key);
    const request = normalizeSourceRequest(entry.request);
    const fingerprint = sha256(JSON.stringify(request));
    if (
      !data ||
      !proof ||
      data.source !== request.source ||
      JSON.stringify(data.companyIds) !== JSON.stringify(request.companyIds) ||
      data.from !== (request.from ?? null) ||
      data.asOf !== (request.asOf ?? null) ||
      data.rows.length > request.maxRows ||
      proof.requestSha256 !== fingerprint
    ) {
      throw new WorksheetLayoutError("SNAPSHOT_MISMATCH", "Dataset selection does not match template");
    }
    const actual = describeDataset(entry.key, fingerprint, data);
    if (JSON.stringify(actual) !== JSON.stringify(proof)) fail();
    result.set(entry.key, data);
  }
  return result;
}
