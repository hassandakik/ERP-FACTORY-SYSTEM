import type { StockItemDetails } from "./useStockItemDetailStateTypes";

/** One stock item's movement details for the period; null when the item does not exist. */
export async function fetchStockItemDetails(
  itemId: number | null,
  fromDate: string,
  toDate: string
): Promise<StockItemDetails | null> {
  const query = new URLSearchParams();
  if (fromDate) query.set("from", fromDate);
  if (toDate) query.set("to", toDate);
  const suffix = query.toString();
  const response = await fetch(`/api/stock-items/${itemId}/details${suffix ? `?${suffix}` : ""}`, {
    credentials: "include",
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: response.statusText }));
    throw new Error(body.message || response.statusText);
  }
  return response.json();
}
