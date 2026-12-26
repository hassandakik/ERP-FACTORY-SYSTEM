import { stockItemsText } from "@/i18n/catalog/stock-items";
/** Accessible name and test id for a stock item's selection checkbox. */
export function selectItemCheckboxProps(item: { id: number; name: string }, testIdPrefix: string) {
  return {
    "aria-label": stockItemsText("stock-items.select", { name: item.name }),
    "data-testid": `${testIdPrefix}-${item.id}`,
  };
}
