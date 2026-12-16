/**
 * Read calls used by the ERP Stock Items page. They keep the exact request and
 * error handling the page used inline (plain `fetch` with the session cookie);
 * moving them onto the shared `apiGet` pipeline is a separate change because
 * that pipeline adds headers and throws on 401.
 */

/** Paths the Stock Items page reads, keys and writes (one place, so keys match URLs). */
export const STOCK_ITEMS_PATHS = {
  stockItems: "/api/stock-items",
  codeAliases: "/api/stock-items/all-code-aliases",
  lastSalesExport: "/api/stock-items/last-sales-export",
  costDubai: "/api/stock-items/cost-dubai",
  locationPricesAll: "/api/stock-item-location-prices/all",
  bulkDelete: "/api/stock-items/bulk-delete",
  bulkAssignCategory: "/api/stock-items/bulk-assign-category",
  quickAdjust: "/api/inventory/quick-adjust",
  stockGrades: "/api/stock-grades",
  stockGrade: (id: number) => `/api/stock-grades/${id}`,
  stockCategories: "/api/stock-categories",
  stockCategory: (id: number) => `/api/stock-categories/${id}`,
} as const;
const PATHS = STOCK_ITEMS_PATHS;

/** One page of stock items for the given query string (page, pageSize and filters). */
export async function fetchStockItemsPage<T>(params: URLSearchParams): Promise<T> {
  const res = await fetch(`${PATHS.stockItems}?${params}`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch stock items");
  return res.json();
}

/** Every alias code of the company's stock items; a failed read is an empty list. */
export async function fetchStockItemCodeAliases<T>(): Promise<T[]> {
  const res = await fetch(PATHS.codeAliases, { credentials: "include" });
  if (!res.ok) return [];
  return res.json();
}

/** Each item's last sales, in item order. */
export async function fetchStockItemsLastSales<T>(): Promise<T[]> {
  const res = await fetch(PATHS.lastSalesExport, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch sales history");
  return res.json();
}

/**
 * The raw responses the stock items export reads next to the items: location
 * prices and Dubai costs (only when rates may be shown, else null) and aliases.
 * The caller checks `ok` and reads the bodies, as the export always did.
 */
export function fetchStockItemExportExtras(allowStockRates: boolean) {
  return [
    allowStockRates ? fetch(PATHS.locationPricesAll, { credentials: "include" }) : Promise.resolve(null),
    allowStockRates ? fetch(PATHS.costDubai, { credentials: "include" }) : Promise.resolve(null),
    fetch(PATHS.codeAliases, { credentials: "include" }),
  ] as const;
}

/** One stock item's movement details for the period; null when the item does not exist. */
export async function fetchStockItemDetails<T>(
  itemId: number | null,
  fromDate: string,
  toDate: string
): Promise<T | null> {
  const query = new URLSearchParams();
  if (fromDate) query.set("from", fromDate);
  if (toDate) query.set("to", toDate);
  const suffix = query.toString();
  const response = await fetch(`${PATHS.stockItems}/${itemId}/details${suffix ? `?${suffix}` : ""}`, {
    credentials: "include",
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: response.statusText }));
    throw new Error(body.message || response.statusText);
  }
  return response.json();
}
