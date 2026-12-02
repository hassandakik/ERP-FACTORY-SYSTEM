/**
 * Request checks for preparing the full-company Historical Replay. The scope
 * middleware rewrites supplierIds and forceSupplierIds before the Prepare
 * guard runs, so a force request is refused here rather than silently dropped.
 */
export type PrepareScopeInput = { supplierIds: number[] } | { status: number; body: { message: string; code: string } };

function positiveIntegerIds(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.map((entry) => Number(entry));
  if (ids.some((entry) => !Number.isInteger(entry) || entry <= 0)) return null;
  return [...new Set(ids)].sort((left, right) => left - right);
}

export function readPrepareScopeInput(
  body: { supplierIds?: unknown; forceSupplierIds?: unknown } | undefined
): PrepareScopeInput {
  if (Array.isArray(body?.forceSupplierIds) && body.forceSupplierIds.length > 0) {
    return {
      status: 409,
      body: {
        message: "Historical Replay no longer permits force-applying quantity mismatches. Resolve the timeline first.",
        code: "HISTORICAL_REPLAY_FORCE_APPLY_FORBIDDEN",
      },
    };
  }
  const supplierIds = positiveIntegerIds(body?.supplierIds);
  if (!supplierIds || supplierIds.length === 0) {
    return {
      status: 400,
      body: {
        message: "Select at least one supplier to confirm intent before preparing the full-company replay.",
        code: "HISTORICAL_REPLAY_EMPTY_SCOPE",
      },
    };
  }
  return { supplierIds };
}
