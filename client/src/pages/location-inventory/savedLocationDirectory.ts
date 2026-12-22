import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";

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
    if (params.has(key) && !/^[1-9][0-9]*$/.test(params.get(key) ?? "")) return false;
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
    read.label !== API.locations.list.path ||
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

const positive = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0;
const optional = (v: unknown) => v == null || typeof v === "string";
const optionalPositiveId = (v: unknown) => v == null || positive(v);

function projectInventoryRow(value: unknown): SavedInventoryRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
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
    !validInventoryGroup(row)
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

function isValidInventoryPage(record: Record<string, unknown> & { data: unknown[] }, paged: boolean) {
  return !(
    (!paged && record.total !== record.data.length) ||
    (paged &&
      (!Number.isSafeInteger(record.page) ||
        !Number.isSafeInteger(record.pageSize) ||
        !Number.isSafeInteger(record.total) ||
        !Number.isSafeInteger(record.totalPages)))
  );
}

export function parseSavedInventoryRows(read: SavedStockQueryRead, now: number, allowPaged = false) {
  let url: URL;
  try {
    url = new URL(read.label, "https://offline.invalid");
  } catch {
    return null;
  }
  if (!isCurrentInventoryRead(read, url, now)) return null;
  try {
    const payload: unknown = JSON.parse(read.body);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const record = payload as Record<string, unknown>;
    if (!Array.isArray(record.data) || record.data.length > 20_000) return null;
    const paged = url.search.length > 0;
    if (paged && !allowPaged) return null;
    if (!isValidInventoryPage({ ...record, data: record.data }, paged)) return null;
    const rows = record.data.map(projectInventoryRow);
    if (rows.some((row) => row === null)) return null;
    return {
      rows: rows as SavedInventoryRow[],
      cachedAt: read.cachedAt,
      page: paged ? (record.page as number) : 1,
      totalPages: paged ? (record.totalPages as number) : 1,
      total: paged ? (record.total as number) : rows.length,
      pageSize: paged ? (record.pageSize as number) : rows.length,
      revision: paged && typeof record.revision === "string" ? record.revision : null,
      label: read.label,
    };
  } catch {
    return null;
  }
}

/** Derivations may use a legacy unpaged capture or every page of one atomic
 * prepared generation. A single page, mixed revision, or missing page is never
 * presented as a complete inventory source. */
export function parseCompleteSavedInventoryGeneration(reads: readonly SavedStockQueryRead[], now: number) {
  const legacy = reads
    .map((read) => parseSavedInventoryRows(read, now))
    .filter((value) => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  const groups = new Map<string, Array<NonNullable<ReturnType<typeof parseSavedInventoryRows>>>>();
  for (const read of reads) {
    const page = parseSavedInventoryRows(read, now, true);
    if (!page || page.revision === null) continue;
    const url = new URL(page.label, "https://offline.invalid");
    if (!url.searchParams.has("page") || !url.searchParams.has("pageSize")) continue;
    url.searchParams.delete("page");
    url.searchParams.sort();
    const key = `${url.pathname}?${url.searchParams}`;
    const values = groups.get(key) ?? [];
    values.push(page);
    groups.set(key, values);
  }
  const complete = [...groups.values()]
    .flatMap((pages) => {
      const ordered = [...pages].sort((a, b) => a.page - b.page);
      const first = ordered[0];
      if (
        !first ||
        first.totalPages < 1 ||
        ordered.length !== first.totalPages ||
        ordered.some(
          (page, index) =>
            page.page !== index + 1 ||
            page.total !== first.total ||
            page.totalPages !== first.totalPages ||
            page.pageSize !== first.pageSize ||
            page.revision !== first.revision
        )
      )
        return [];
      const rows = ordered.flatMap((page) => page.rows);
      if (rows.length !== first.total || new Set(rows.map((row) => row.inventoryId)).size !== rows.length) return [];
      return [{ ...first, rows, cachedAt: Math.max(...ordered.map((page) => page.cachedAt)) }];
    })
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  if (!legacy) return complete ?? null;
  if (!complete) return legacy;
  return complete.cachedAt >= legacy.cachedAt ? complete : legacy;
}

function validInventoryGroup(row: Record<string, unknown>) {
  return optionalPositiveId(row.stockGroupId) && optional(row.stockGroupName) && optional(row.categoryName);
}

function isCurrentInventoryRead(read: SavedStockQueryRead, url: URL, now: number) {
  if (
    read.page !== "/inventory" ||
    url.pathname !== API.inventory.root.path ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants)
  )
    return false;
  return true;
}
