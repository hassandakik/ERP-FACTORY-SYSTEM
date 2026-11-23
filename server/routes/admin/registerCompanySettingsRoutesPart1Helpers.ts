// Extracted from ./registerCompanySettingsRoutesPart1.ts
import { storage } from "../../storage";

/**
 * Both resets delete vouchers in bulk. The closed-period guard refuses any of
 * them dated inside closed books, which mid-loop would leave a partial reset,
 * so refuse up front instead.
 */
export async function closedBooksResetRefusal(companyId: number): Promise<string | null> {
  const closures = await storage.getFiscalPeriodClosures(companyId);
  const closedThrough = closures
    .filter((closure) => closure.status === "CLOSED")
    .map((closure) => String(closure.periodEndDate))
    .sort()
    .pop();
  return closedThrough
    ? `This company's books are closed through ${closedThrough}. A data reset would delete closed-period vouchers, so it is not allowed.`
    : null;
}

/** The soft reset's marker as written to its audit row, or null for a row without one. */
export function softResetMarker(changes: unknown): { resetAt: Date; voucherIds: number[] | null } | null {
  const record = changes as Record<string, { old?: unknown; new?: unknown } | undefined> | null;
  const marker = record?.resetMarker?.new as { resetAt?: unknown; voucherCount?: unknown } | undefined;
  const resetAt = typeof marker?.resetAt === "string" ? new Date(marker.resetAt) : null;
  if (!resetAt || Number.isNaN(resetAt.getTime())) return null;
  const voucherCount = Number(marker?.voucherCount);
  const pages = record?.vouchers?.old;
  const voucherIds = Array.isArray(pages)
    ? pages.flatMap((page) => (Array.isArray(page) ? page : [])).map((row) => Number((row as { id?: unknown })?.id))
    : [];
  const complete =
    Number.isInteger(voucherCount) &&
    voucherIds.length === voucherCount &&
    voucherIds.every((id) => Number.isInteger(id) && id > 0);
  return { resetAt, voucherIds: complete ? voucherIds : null };
}
