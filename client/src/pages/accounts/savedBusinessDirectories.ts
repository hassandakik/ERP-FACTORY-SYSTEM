import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { offlineApi } from "@/lib/api/offlineEndpoints";
export type SafeDirectoryRow = { id: number; code: string; name: string; active: boolean };
export function parseSavedBusinessDirectory(
  read: SavedStockQueryRead,
  now: number,
  label: typeof offlineApi.ledgerAccounts | typeof offlineApi.suppliers | typeof offlineApi.customers,
  page: "/accounts" | "/parties"
) {
  if (
    read.page !== page ||
    read.label !== label ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  try {
    const payload: unknown = JSON.parse(read.body);
    if (!Array.isArray(payload) || payload.length > 10000) return null;
    const nameKey = label === offlineApi.ledgerAccounts ? "name" : "legalName";
    const rows = payload.map((value) => {
      if (!value || typeof value !== "object") return null;
      const r = value as Record<string, unknown>;
      return Number.isSafeInteger(r.id) &&
        (r.id as number) > 0 &&
        typeof r.code === "string" &&
        !!r.code.trim() &&
        typeof r[nameKey] === "string" &&
        !!(r[nameKey] as string).trim() &&
        typeof r.active === "boolean"
        ? { id: r.id as number, code: r.code, name: r[nameKey] as string, active: r.active }
        : null;
    });
    return rows.some((r) => r === null) ? null : { rows: rows as SafeDirectoryRow[], cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}
