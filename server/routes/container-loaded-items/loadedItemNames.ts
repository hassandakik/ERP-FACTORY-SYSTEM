/**
 * Names for container loaded items that were saved with only a code: rows
 * auto-populated from a PO line that names no item, or scanned without one.
 * They are shown, and newly saved, with their stock item's name instead.
 */
import { buildAliasMap } from "../../services/helpers/proformaBarcodeHelpers";

/** The typed name, else the stock item's name for the code, else null. */
export function nameOrStockName(
  itemName: string | null | undefined,
  code: string,
  names: Map<string, string>
): string | null {
  return (itemName ?? "").trim() || names.get(code.trim().toUpperCase()) || null;
}

/** The rows, with each nameless one given its stock item's name. */
export async function withStockItemNames<T extends { barcode: string; itemName: string | null }>(
  companyId: number,
  items: T[]
): Promise<T[]> {
  if (items.every((item) => (item.itemName ?? "").trim())) return items;
  const { names } = await buildAliasMap(companyId);
  return items.map((item) => ({ ...item, itemName: nameOrStockName(item.itemName, item.barcode, names) }));
}
