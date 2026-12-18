export type Row = Record<string, unknown>;
export const pick = (row: Row, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));

// Keep the diagnostic code stable for callers. The workspace supplies the user-facing message.
export class OfflineSnapshotError extends Error {
  constructor(readonly code: `OFFLINE_${string}`) {
    super(code);
    this.name = "OfflineSnapshotError";
  }
}

export function isSnapshotRow(value: unknown): value is Row {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function matchesSnapshotBasis(record: Row, version: string, activeCompanyId: number | undefined) {
  return record.basisVersion === version && record.companyId === activeCompanyId && record.complete === true;
}

// These views only support the default capture, never a header-specific variant.
export function isCurrentDefaultRead(read: { cachedAt: number; expiresAt: number; variants?: unknown }, now: number) {
  return read.expiresAt > now && read.cachedAt <= now && Array.isArray(read.variants) && read.variants.length === 0;
}
