import { savedReadHasVariants, type SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";

export type SafeBalanceRow = {
  id: number;
  code: string;
  name: string;
  balance: number;
  balanceSide: "Dr" | "Cr";
};

function amount(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) ? Math.abs(parsed) : null;
}

function side(value: unknown, rawBalance: unknown): "Dr" | "Cr" | null {
  if (value === "Dr" || value === "Cr") return value;
  const parsed = typeof rawBalance === "number" ? rawBalance : Number(rawBalance);
  return Number.isFinite(parsed) ? (parsed < 0 ? "Cr" : "Dr") : null;
}

export function parseSavedAccountBalances(read: SavedStockQueryRead, now: number, companyId: number) {
  if (
    read.page !== "/accounts" ||
    read.label !== API.offlineReports.accountBalances.path ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    savedReadHasVariants(read)
  )
    return null;
  try {
    const payload: unknown = JSON.parse(read.body);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const record = payload as Record<string, unknown>;
    if (
      record.basisVersion !== "offline-account-balances-book-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      !Array.isArray(record.rows) ||
      record.rows.length > 10_000
    )
      return null;
    const rows = record.rows.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return null;
      const row = value as Record<string, unknown>;
      const id = Number(row.accountId ?? row.id);
      const balance = amount(row.balance);
      const balanceSide = side(row.balanceSide, row.balance);
      if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        typeof row.name !== "string" ||
        !row.name.trim() ||
        balance === null ||
        !balanceSide
      )
        return null;
      return { id, code: typeof row.code === "string" ? row.code : "", name: row.name, balance, balanceSide };
    });
    if (rows.some((row) => row === null)) return null;
    return {
      rows: rows as SafeBalanceRow[],
      cachedAt: read.cachedAt,
      asOfDate: typeof record.asOfDate === "string" ? record.asOfDate : null,
      allPosted: record.allPosted === true,
    };
  } catch {
    return null;
  }
}

export function parseSavedPartyBalances(
  read: SavedStockQueryRead,
  now: number,
  companyId: number,
  label: typeof API.offlineReports.customerBalances.path | typeof API.offlineReports.supplierBalances.path
) {
  if (
    read.page !== "/parties" ||
    read.label !== label ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    savedReadHasVariants(read)
  )
    return null;
  try {
    const payload: unknown = JSON.parse(read.body);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const record = payload as Record<string, unknown>;
    const basisVersion = label.includes("customer-") ? "offline-customer-balances-v1" : "offline-supplier-balances-v1";
    if (
      record.basisVersion !== basisVersion ||
      record.companyId !== companyId ||
      record.complete !== true ||
      !Array.isArray(record.rows) ||
      record.rows.length > 10_000
    )
      return null;
    const rows = record.rows.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return null;
      const row = value as Record<string, unknown>;
      const balance = amount(row.balance);
      const balanceSide = side(row.balanceSide, row.balance);
      if (
        !Number.isSafeInteger(row.id) ||
        Number(row.id) <= 0 ||
        typeof row.legalName !== "string" ||
        !row.legalName.trim() ||
        balance === null ||
        !balanceSide
      )
        return null;
      return {
        id: Number(row.id),
        code: typeof row.code === "string" ? row.code : "",
        name: row.legalName,
        balance,
        balanceSide,
      };
    });
    return rows.some((row) => row === null) ? null : { rows: rows as SafeBalanceRow[], cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}
