/**
 * A confirmed intercompany payment's bank transfer reference is unique per
 * company pair (ic_payments_pair_transfer_ref, case- and space-insensitive).
 * Recognise that one unique violation through the driver's error wrapping so
 * the route can refuse it as a conflict instead of an internal failure.
 */
const TRANSFER_REFERENCE_CONSTRAINT = "ic_payments_pair_transfer_ref";

export function isDuplicateTransferReference(error: unknown): boolean {
  let current: unknown = error;
  const seen = new Set<object>();
  for (let depth = 0; depth < 6; depth += 1) {
    if (typeof current !== "object" || current === null || seen.has(current)) return false;
    seen.add(current);
    const record = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (record.code === "23505" && record.constraint === TRANSFER_REFERENCE_CONSTRAINT) return true;
    current = record.cause;
  }
  return false;
}

export const DUPLICATE_TRANSFER_REFERENCE = {
  code: "IC_TRANSFER_REFERENCE_DUPLICATE",
  message:
    "This bank transfer reference is already recorded for this company pair. Check the existing transfer or use the bank's own reference for this one.",
} as const;
