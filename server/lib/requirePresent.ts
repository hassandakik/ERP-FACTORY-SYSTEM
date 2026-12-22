/** Fail before posting when a required lookup or validated reference is missing. */
export function requirePresent<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Required record or reference is missing");
  return value;
}
