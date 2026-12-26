import { panelsText } from "@/i18n/catalog/panels";
/** Compare displayed purchase item names A–Z without depending on item insertion order. */
const itemNameCollator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function compareItemNamesAZ(a: string | null | undefined, b: string | null | undefined): number {
  return itemNameCollator.compare((a ?? "").trim(), (b ?? "").trim());
}

/**
 * Name to show for a purchase-order line. Lines imported by barcode keep an
 * empty `itemName`; fall back to the resolved stock item name, then its code.
 */
export function poLineDisplayName(item: {
  itemName?: string | null;
  stockItemName?: string | null;
  stockItemCode?: string | null;
}): string {
  return (
    item.itemName?.trim() ||
    item.stockItemName?.trim() ||
    item.stockItemCode?.trim() ||
    panelsText("panels.unnamedItem")
  );
}
