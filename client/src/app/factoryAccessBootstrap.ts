/** Classify only actual HTTP denials; unknown/network errors remain recoverable. */
function httpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  return typeof error.status === "number" ? error.status : undefined;
}

export function isFactoryAccessDenied(error: unknown): boolean {
  return httpStatus(error) === 403;
}

export function shouldRetryFactoryAccess(failureCount: number, error: unknown): boolean {
  const status = httpStatus(error);
  return failureCount < 2 && (status === undefined || status === 408 || status === 429 || status >= 500);
}
