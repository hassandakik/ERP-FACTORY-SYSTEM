import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { offlineApi } from "@/lib/api/offlineEndpoints";

interface SavedDaybookRow {
  id: number;
  reference: string;
  date: string;
  type: string;
  description: string;
  status: string;
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function projectRow(row: unknown): SavedDaybookRow | null {
  if (!row || typeof row !== "object") return null;
  const { _type, data } = row as { _type?: unknown; data?: Record<string, unknown> };
  if (
    !data ||
    typeof data !== "object" ||
    typeof data.id !== "number" ||
    !Number.isSafeInteger(data.id) ||
    data.id <= 0
  )
    return null;
  if (
    _type === "voucher" &&
    typeof data.voucherNumber === "string" &&
    isDate(data.voucherDate) &&
    typeof data.voucherType === "string" &&
    typeof data.optional === "boolean" &&
    (data.description === null || typeof data.description === "string")
  ) {
    return {
      id: data.id,
      reference: data.voucherNumber,
      date: data.voucherDate,
      type: data.voucherType,
      description: data.description ?? "",
      status: data.optional ? "Optional" : "Active",
    };
  }
  const date = typeof data.offloadedAt === "string" ? data.offloadedAt.slice(0, 10) : "";
  if (
    _type === "offload" &&
    typeof data.containerNumber === "string" &&
    isDate(date) &&
    (data.locationName === null || typeof data.locationName === "string") &&
    (data.suspended === undefined || typeof data.suspended === "boolean")
  ) {
    return {
      id: data.id,
      reference: data.containerNumber,
      date,
      type: "Offload",
      description: data.locationName ?? "",
      status: data.suspended ? "Suspended" : "Offloaded",
    };
  }
  return null;
}

const allowed = new Set([
  "profile",
  "page",
  "pageSize",
  "startDate",
  "endDate",
  "sort",
  "sortOrder",
  "hideHistoricalOtw",
]);

export function parseSavedDaybook(read: SavedStockQueryRead, now: number) {
  if (
    read.page !== "/daybook" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length !== 0
  )
    return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    const params = url.searchParams;
    if (
      url.origin !== "https://offline.invalid" ||
      url.pathname !== offlineApi.daybook ||
      url.hash ||
      params.get("profile") !== "page"
    )
      return null;
    for (const key of params.keys()) {
      if (!allowed.has(key) || params.getAll(key).length !== 1) return null;
    }
    const startDate = params.get("startDate"),
      endDate = params.get("endDate");
    const sort = params.get("sortOrder"),
      hidden = params.get("hideHistoricalOtw");
    if (
      !isDate(startDate) ||
      !isDate(endDate) ||
      startDate > endDate ||
      (sort !== "asc" && sort !== "desc") ||
      params.get("sort") !== sort ||
      (hidden !== null && hidden !== "1")
    )
      return null;
    const page = Number(params.get("page")),
      pageSize = Number(params.get("pageSize"));
    const value = JSON.parse(read.body);
    if (
      !Number.isSafeInteger(page) ||
      page <= 0 ||
      !Number.isSafeInteger(pageSize) ||
      pageSize <= 0 ||
      pageSize > 250 ||
      value.page !== page ||
      value.limit !== pageSize ||
      !Number.isSafeInteger(value.total) ||
      value.total < 0 ||
      value.totalPages !== Math.ceil(value.total / pageSize) ||
      page > Math.max(1, value.totalPages) ||
      !Array.isArray(value.items) ||
      value.items.length > Math.min(pageSize, value.total)
    )
      return null;
    const rows = (value.items as unknown[]).map(projectRow);
    if (rows.some((row) => row === null || row.date < startDate || row.date > endDate)) return null;
    return {
      key: JSON.stringify([startDate, endDate, sort, hidden, pageSize]),
      startDate,
      endDate,
      sort,
      hidden,
      page,
      pageSize,
      total: value.total as number,
      totalPages: value.totalPages as number,
      revision: typeof value.revision === "string" && /^[a-f0-9]{64}$/.test(value.revision) ? value.revision : null,
      cachedAt: read.cachedAt,
      rows: rows as SavedDaybookRow[],
    };
  } catch {
    return null;
  }
}
