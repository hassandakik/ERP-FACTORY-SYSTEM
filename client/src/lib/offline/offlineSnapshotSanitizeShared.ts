/** Shared input, field picking and scope checks for the offline snapshot sanitizers. */
export type Row = Record<string, unknown>;

export const pick = (row: Row, keys: readonly string[]) =>
  Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));

/** One parsed live response, with the request URL it must be scoped to. */
export interface SnapshotSanitizeInput {
  parsedUrl: URL;
  path: string;
  parsed: unknown;
  activeCompanyId?: number;
}

/** Returns the minimized JSON body, or throws an OFFLINE_* error for an unsafe response. */
export type SnapshotSanitizer = (input: SnapshotSanitizeInput) => string;

/** A JSON object: not null and not an array. */
export const isPlainObject = (value: unknown): value is Row =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Any non-null object, arrays included. */
export const isObjectValue = (value: unknown): value is object => !!value && typeof value === "object";

export function requirePlainObject(value: unknown, code: string): Row {
  if (!isPlainObject(value)) throw new Error(code);
  return value;
}

/** The named fields of an object-valued field, or null when the field is not an object. */
export const pickObject = (value: unknown, keys: readonly string[]) =>
  isObjectValue(value) ? pick(value as Row, keys) : null;

/** List entries that are objects keep only the named fields; other entries are kept as they are. */
export const pickEach = (values: unknown[], keys: readonly string[]) =>
  values.map((value) => (isObjectValue(value) ? pick(value as Row, keys) : value));

/** Every list entry must be a JSON object; each keeps only the named fields. */
export const pickEachObject = (values: unknown[], keys: readonly string[], code: string) =>
  values.map((value) => pick(requirePlainObject(value, code), keys));

/** The array stored in a field, or an empty list. */
export const arrayField = (record: Row, key: string): unknown[] => {
  const value = record[key];
  return Array.isArray(value) ? value : [];
};

export const hasUnexpectedParams = (url: URL, allowed: readonly string[]) =>
  [...url.searchParams.keys()].some((key) => !allowed.includes(key));

/** The capture's startDate and endDate are exactly the requested ones. */
export const matchesRequestedDates = (scope: Row | undefined, url: URL) =>
  !!scope && scope.startDate === url.searchParams.get("startDate") && scope.endDate === url.searchParams.get("endDate");

/** An atomic offline capture: the reviewed basis, the active company, and marked complete. */
export const isCompleteCapture = (record: Row, basisVersion: string, companyId: number | undefined) =>
  record.basisVersion === basisVersion && record.companyId === companyId && record.complete === true;
