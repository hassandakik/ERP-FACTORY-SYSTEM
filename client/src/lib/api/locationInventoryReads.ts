/**
 * Read calls used by the ERP Location Inventory page. They keep the exact request and
 * error handling the page used inline (plain `fetch` with the session cookie);
 * moving them onto the shared `apiGet` pipeline is a separate change because
 * that pipeline adds headers and throws on 401.
 */
import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { API } from "@/lib/api/endpoints";
import { panelsText } from "@/i18n/catalog/panels";
import { shellText } from "@/i18n/catalog/shell";

/** Paths the Location Inventory page reads, keys and writes (one place, so keys match URLs). */
export const LOCATION_INVENTORY_PATHS = {
  whatsappCapability: "/api/location-inventory/whatsapp/capability",
  whatsappGroups: "/api/location-inventory/whatsapp/groups",
  myLocations: "/api/my-locations",
  inventory: "/api/inventory",
  negativeInventory: "/api/inventory/negative",
  stockCategories: "/api/stock-categories",
  stockGroupArchives: "/api/stock-group-archives",
  location: (id: number) => `/api/locations/${id}`,
  locationInventory: (id: number) => `/api/locations/${id}/inventory`,
  whatsappSettings: (id: number) => `/api/locations/${id}/whatsapp-settings`,
  whatsappTest: (id: number) => `/api/locations/${id}/whatsapp-test`,
} as const;
const PATHS = LOCATION_INVENTORY_PATHS;

async function readJsonOrThrowText<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include" });
  await throwIfResNotOk(res);
  return (await res.json()) as T;
}

/** Whether the user may manage location WhatsApp groups; any failure reads as "no". */
export async function fetchLocationWhatsappCapability(): Promise<{ canManage: boolean }> {
  const res = await fetch(PATHS.whatsappCapability, { credentials: "include" });
  if (!res.ok) return { canManage: false };
  return res.json();
}

/** Groups of the connected WhatsApp account; the error carries the server's message. */
export async function fetchLocationWhatsappGroups<T>(): Promise<T[]> {
  const res = await fetch(PATHS.whatsappGroups, { credentials: "include" });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || panelsText("panels.failedToFetchWhatsapp", { status: res.status }));
  }
  return res.json();
}

/** The session company's locations (the company comes from the session, never the URL). */
export async function fetchCompanyLocations<T>(): Promise<T[]> {
  const res = await fetch(API.locations.list.path, { credentials: "include" });
  if (!res.ok) throw new Error(panelsText("panels.failedToFetchLocations", { status: res.status }));
  return res.json();
}

export function fetchNegativeInventory<T>(): Promise<T[]> {
  return readJsonOrThrowText<T[]>(PATHS.negativeInventory);
}

export function fetchStockCategories<T>(): Promise<T[]> {
  return readJsonOrThrowText<T[]>(PATHS.stockCategories);
}

/** Every inventory row of every location: all pages of `/api/inventory` at the largest page size. */
export async function fetchAllLocationInventory<T>(): Promise<T[]> {
  // Fetch the first page at the maximum allowed page size.
  const PAGE_SIZE = 5000;
  const first = await readJsonOrThrowText<T[] | { data: T[]; totalPages?: number }>(
    `${PATHS.inventory}?page=1&pageSize=${PAGE_SIZE}&valuation=financial`,
  );

  // Legacy non-paginated response — return as-is.
  if (Array.isArray(first)) return first;

  const { data, totalPages } = first;
  if (!totalPages || totalPages <= 1) return data;

  // Fetch any remaining pages in parallel so large inventories are not truncated.
  const remaining = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, i) => i + 2).map(async (page) => {
      const d = await readJsonOrThrowText<T[] | { data?: T[] }>(
        `${PATHS.inventory}?page=${page}&pageSize=${PAGE_SIZE}&valuation=financial`,
      );
      return Array.isArray(d) ? d : (d.data ?? []);
    }),
  );
  return [...data, ...remaining.flat()];
}

export interface StockSlice {
  companyId: number;
  canViewCosts?: boolean;
  costCurrency?: string | null;
  columns: { id: number; name: string }[];
  rows: {
    locationId: number;
    itemId: number;
    name: string;
    code: string | null;
    unit: string | null;
    stockGroupName?: string | null;
    quantity: string;
    totalValue?: string | null;
  }[];
}

export async function fetchCompanyStock(companyId: number, signal: AbortSignal) {
  const stock: StockSlice = { companyId, columns: [], rows: [] };
  let after = 0;
  for (;;) {
    const query = new URLSearchParams({ profile: "company-stock", targetCompanyId: String(companyId) });
    if (after) query.set("after", String(after));
    const response = await fetch(PATHS.inventory + "?" + query, { signal, cache: "no-store", credentials: "include" });
    await throwIfResNotOk(response);
    const page: StockSlice & { next: number | null } = await response.json();
    if (page.companyId !== companyId || !Array.isArray(page.rows) || !Array.isArray(page.columns))
      throw new Error(shellText("shell.couldNotLoadTheData"));
    // A restricted or older page cannot establish financial visibility for the entire slice.
    stock.canViewCosts =
      stock.canViewCosts !== false &&
      page.canViewCosts === true &&
      typeof page.costCurrency === "string" &&
      page.costCurrency.length > 0 &&
      (stock.costCurrency === undefined || stock.costCurrency === page.costCurrency) &&
      page.rows.every(
        (row) =>
          typeof row.totalValue === "string" && row.totalValue.trim() !== "" && Number.isFinite(Number(row.totalValue)),
      );
    stock.costCurrency = stock.canViewCosts ? page.costCurrency : null;
    stock.columns.push(...page.columns);
    stock.rows.push(...page.rows);
    if (page.next === null) {
      if (!stock.canViewCosts) stock.rows = stock.rows.map(({ totalValue: _value, ...row }) => row);
      return stock;
    }
    if (!Number.isSafeInteger(page.next) || page.next <= after) throw new Error(shellText("shell.couldNotLoadTheData"));
    after = page.next;
  }
}
