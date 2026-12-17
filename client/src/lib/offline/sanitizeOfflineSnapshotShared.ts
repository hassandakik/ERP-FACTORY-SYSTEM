/** Shared helpers for the offline snapshot sanitizers. */
export type Row = Record<string, unknown>;

/** One saved response, as seen by a path-specific sanitizer. */
export interface SanitizeInput {
  parsedUrl: URL;
  path: string;
  parsed: unknown;
  activeCompanyId: number | undefined;
}

export type OfflineSnapshotSanitizer = (input: SanitizeInput) => string;

export const pick = (row: Row, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));

/** The response as a plain JSON object, or the given error when it is missing, a list or a primitive. */
export function objectRecord(parsed: unknown, error: string): Row {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(error);
  return parsed as Row;
}

export const isPlainObject = (value: unknown): boolean => !!value && typeof value === "object" && !Array.isArray(value);

/** The listed fields of a nested object, or null when it is absent or not an object. */
export const pickObject = (value: unknown, keys: string[]) =>
  value && typeof value === "object" ? pick(value as Row, keys) : null;

/** The listed fields of each object in a list; any other entry is kept as it is. */
export const pickEach = (values: unknown[], keys: string[]) =>
  values.map((value) => (value && typeof value === "object" ? pick(value as Row, keys) : value));

/** Each entry must be a plain object; it keeps only the listed fields. */
export const pickEachStrict = (values: unknown[], keys: string[], error: string) =>
  values.map((value) => {
    if (!isPlainObject(value)) throw new Error(error);
    return pick(value as Row, keys);
  });

/** True when the URL carries any query parameter outside the allowed names. */
export const hasOtherParams = (url: URL, allowed: readonly string[]) =>
  [...url.searchParams.keys()].some((key) => !allowed.includes(key));
