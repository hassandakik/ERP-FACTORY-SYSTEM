import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";

export interface SavedInventoryLocation {
  id: number;
  code: string;
  name: string;
  city: string | null;
  state: string | null;
  country: string | null;
}

export interface SavedInventoryRow {
  inventoryId: number;
  locationId: number;
  locationName: string;
  stockItemId: number;
  stockItemCode: string;
  stockItemName: string;
  stockItemUom: string;
  quantity: string;
  stockGroupId: number | null;
  stockGroupName: string | null;
  categoryName: string | null;
}

export function isOfflineLocationDirectoryRoute(path: string, search: string): boolean {
  if (path !== "/inventory") return false;
  const params = new URLSearchParams(search);
  const allowed = new Set(["tab", "locationId", "page", "pageSize"]);
  if ([...params.keys()].some((key) => !allowed.has(key) || params.getAll(key).length !== 1)) return false;
  if (params.has("tab") && params.get("tab") !== "by-location") return false;
  for (const key of ["locationId", "page", "pageSize"])
    if (params.has(key) && !/^[1-9][0-9]*$/.test(params.get(key)!)) return false;
  return true;
}

function optionalText(value: unknown): string | null | undefined {
  return value === null || value === undefined ? null : typeof value === "string" ? value : undefined;
}

function projectLocation(value: unknown): SavedInventoryLocation | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const city = optionalText(row.city);
  const state = optionalText(row.state);
  const country = optionalText(row.country);
  if (
    !Number.isSafeInteger(row.id) ||
    (row.id as number) <= 0 ||
    typeof row.code !== "string" ||
    !row.code.trim() ||
    typeof row.name !== "string" ||
    !row.name.trim() ||
    city === undefined ||
    state === undefined ||
    country === undefined
  )
    return null;
  return { id: row.id as number, code: row.code, name: row.name, city, state, country };
}

export function parseSavedLocationDirectory(read: SavedStockQueryRead, now: number) {
  if (
    read.page !== "/inventory" ||
    read.label !== "/api/locations" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length !== 0
  )
    return null;
  try {
    const payload: unknown = JSON.parse(read.body);
    if (!Array.isArray(payload) || payload.length > 1000) return null;
    const locations = payload.map(projectLocation);
    if (locations.some((row) => row === null)) return null;
    return { locations: locations as SavedInventoryLocation[], cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

function projectInventoryRow(value: unknown): SavedInventoryRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const positive = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
  const optional = (v: unknown) => v == null || typeof v === "string";
  const optionalPositiveId = (v: unknown) => v == null || positive(v);
  if (
    !positive(row.inventoryId) ||
    !positive(row.locationId) ||
    !positive(row.stockItemId) ||
    typeof row.locationName !== "string" ||
    !row.locationName.trim() ||
    typeof row.stockItemCode !== "string" ||
    !row.stockItemCode.trim() ||
    typeof row.stockItemName !== "string" ||
    !row.stockItemName.trim() ||
    typeof row.stockItemUom !== "string" ||
    typeof row.quantity !== "string" ||
    !Number.isFinite(Number(row.quantity)) ||
    !optionalPositiveId(row.stockGroupId) ||
    !optional(row.stockGroupName) ||
    !optional(row.categoryName)
  )
    return null;
  return {
    inventoryId: row.inventoryId as number,
    locationId: row.locationId as number,
    locationName: row.locationName,
    stockItemId: row.stockItemId as number,
    stockItemCode: row.stockItemCode,
    stockItemName: row.stockItemName,
    stockItemUom: row.stockItemUom,
    quantity: row.quantity,
    stockGroupId: (row.stockGroupId as number | null) ?? null,
    stockGroupName: (row.stockGroupName as string | null) ?? null,
    categoryName: (row.categoryName as string | null) ?? null,
  };
}

export function parseSavedInventoryRows(read: SavedStockQueryRead, now: number, allowPaged = false) {
  let url: URL;
  try {
    url = new URL(read.label, "https://offline.invalid");
  } catch {
    return null;
  }
  if (
    read.page !== "/inventory" ||
    url.pathname !== "/api/inventory" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants)
  )
    return null;
  try {
    const payload: unknown = JSON.parse(read.body);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const record = payload as Record<string, unknown>;
    if (!Array.isArray(record.data) || record.data.length > 20_000) return null;
    const paged = url.search.length > 0;
    if (paged && !allowPaged) return null;
    if (
      (!paged && record.total !== record.data.length) ||
      (paged &&
        (!Number.isSafeInteger(record.page) ||
          !Number.isSafeInteger(record.pageSize) ||
          !Number.isSafeInteger(record.total) ||
          !Number.isSafeInteger(record.totalPages)))
    )
      return null;
    const rows = record.data.map(projectInventoryRow);
    if (rows.some((row) => row === null)) return null;
    return {
      rows: rows as SavedInventoryRow[],
      cachedAt: read.cachedAt,
      page: paged ? (record.page as number) : 1,
      totalPages: paged ? (record.totalPages as number) : 1,
      label: read.label,
    };
  } catch {
    return null;
  }
}
