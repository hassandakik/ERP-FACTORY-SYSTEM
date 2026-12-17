import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { offlineApi } from "@/lib/api/offlineEndpoints";

export interface SavedContainer {
  id: number;
  containerNumber: string;
  status: string;
  importDate: string;
  eta: string | null;
  itemName: string | null;
}

export function isOfflineContainersRoute(path: string, search: string): boolean {
  return path === "/containers" && search === "";
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function projectContainer(value: unknown): SavedContainer | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<SavedContainer>;
  if (
    !Number.isSafeInteger(row.id) ||
    (row.id ?? 0) <= 0 ||
    typeof row.containerNumber !== "string" ||
    !row.containerNumber.trim() ||
    typeof row.status !== "string" ||
    !row.status.trim() ||
    !isDate(row.importDate) ||
    (row.eta !== null && row.eta !== undefined && !isDate(row.eta)) ||
    (row.itemName !== null && row.itemName !== undefined && typeof row.itemName !== "string")
  )
    return null;
  return {
    id: row.id as number,
    containerNumber: row.containerNumber,
    status: row.status,
    importDate: row.importDate,
    eta: row.eta ?? null,
    itemName: row.itemName ?? null,
  };
}

export function parseSavedContainers(read: SavedStockQueryRead, now: number) {
  if (
    read.page !== "/containers" ||
    read.label !== offlineApi.containersActive ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length !== 0
  )
    return null;
  try {
    const payload: unknown = JSON.parse(read.body);
    if (!Array.isArray(payload) || payload.length > 1000) return null;
    const containers = payload.map(projectContainer);
    if (containers.some((row) => row === null)) return null;
    return { containers: containers as SavedContainer[], cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}
