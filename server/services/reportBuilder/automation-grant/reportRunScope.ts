import type { ReportSnapshotRequest } from "@shared/reportBuilder/snapshot";

/** Sorted distinct source companies that a compiled snapshot request commits a run to. */
export function snapshotRequestCompanyIds(request: ReportSnapshotRequest | null | undefined): number[] {
  return [...new Set(request?.datasets.flatMap((d) => d.request.companyIds) ?? [])].sort((a, b) => a - b);
}
