/**
 * Recognises the refusals raised by the database when a supplier has been
 * centralized into Properties (migrations 0039 and 0057). Dependency-free so
 * the shared HTTP helpers can use it. Drizzle wraps driver errors ("Failed
 * query: ..."), so the trigger's own text is looked for along `cause`.
 */

export const CENTRALIZED_SUPPLIER_ERROR_CODE = "SUPPLIER_CENTRALIZED";

const REFUSALS = new Map([
  [
    "Use the Properties supplier; no new original-alias posting or bridge mutation",
    "One of the selected suppliers has moved to Properties and can no longer be posted to. Choose the Properties supplier instead.",
  ],
  [
    "Original supplier history or migration bridge is protected",
    "This entry belongs to a supplier that has moved to Properties, so it cannot be changed or deleted.",
  ],
]);

/** HTTP mapping for routes: 409 Conflict with the reason the user can act on. */
export function centralizedSupplierErrorResponse(
  error: unknown
): { status: 409; body: { message: string; code: typeof CENTRALIZED_SUPPLIER_ERROR_CODE } } | null {
  let current = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const { message, cause } = current as { message?: unknown; cause?: unknown };
    const reason = typeof message === "string" ? REFUSALS.get(message) : undefined;
    if (reason) return { status: 409, body: { message: reason, code: CENTRALIZED_SUPPLIER_ERROR_CODE } };
    current = cause;
  }
  return null;
}
