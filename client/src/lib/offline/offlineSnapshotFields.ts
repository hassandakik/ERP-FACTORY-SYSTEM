export type Row = Record<string, unknown>;
export const pick = (row: Row, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));
