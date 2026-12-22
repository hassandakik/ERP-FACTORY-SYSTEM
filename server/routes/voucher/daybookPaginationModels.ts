// Extracted from ./daybookPaginationRoutes
import { parseMoneyInput } from "../../lib/money";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";

/** Appends a value to the query's parameter list and returns its `$n` placeholder. */
export type DaybookBind = (value: unknown) => string;
type PermissionContext = Awaited<ReturnType<typeof getActiveCompanyPermissionContext>>;

export interface DaybookRequestFilters {
  hideHistoricalOtw: boolean;
  voucherType: string;
  statusFilter: string;
  search: string;
  minAmount: number;
  maxAmount: number;
}

export interface DaybookScope {
  retailDocuments: boolean;
  current: PermissionContext | null;
  isPos: boolean;
  ccRaw: unknown;
  locationIds: number[];
}

export function queryAmount(value: unknown): number {
  return parseMoneyInput(String(value ?? ""))?.toNumber() ?? NaN;
}

export function offlineDaybookRow(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as { _type?: unknown; data?: unknown };
  if (!row.data || typeof row.data !== "object" || Array.isArray(row.data)) return null;
  const data = row.data as Record<string, unknown>;
  if (row._type === "voucher") {
    return {
      _type: "voucher",
      data: Object.fromEntries(
        [
          "id",
          "voucherNumber",
          "voucherDate",
          "voucherType",
          "description",
          "optional",
          "totalAmount",
          "currency",
          "locationName",
        ]
          .filter((key) => data[key] !== undefined)
          .map((key) => [key, data[key]])
      ),
    };
  }
  if (row._type === "offload") {
    return {
      _type: "offload",
      data: Object.fromEntries(
        ["id", "containerNumber", "offloadedAt", "locationName", "suspended"]
          .filter((key) => data[key] !== undefined)
          .map((key) => [key, data[key]])
      ),
    };
  }
  return null;
}
