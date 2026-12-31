import { isAbortError } from "@/lib/abortError";

// Only for idempotent picker and schedule reads. Never replay a voucher write.
export function retryVoucherRead(attempt: number, error: unknown): boolean {
  if (attempt > 0) return false;
  if (isAbortError(error)) return true;
  const status = (error as { status?: number } | null)?.status;
  if (status) return [408, 502, 503, 504].includes(status);
  return error instanceof SyntaxError ||
    (error instanceof Error && /failed to fetch|networkerror|network request failed|load failed|request timeout/i.test(error.message));
}
