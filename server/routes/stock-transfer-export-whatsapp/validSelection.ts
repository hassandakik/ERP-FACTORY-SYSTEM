export function hasDistinctIds(values: unknown, limit: number): values is number[] {
  return (
    Array.isArray(values) &&
    values.length > 0 &&
    values.length <= limit &&
    new Set(values).size === values.length &&
    values.every((value) => Number.isSafeInteger(value) && value > 0)
  );
}
