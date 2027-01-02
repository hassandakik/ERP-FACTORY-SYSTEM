import { defined } from "@shared/defined";
import type { InventoryItem } from "../pos-components/posTypes";
import Decimal from "decimal.js";
import { roundZmwLineAmount } from "@shared/posZmwMoney";
import { formatMoneyDisplay, formatNativeMoney } from "@/lib/moneyDisplay";
import { normalizeSearchText } from "@shared/searchNormalization";
import { posText } from "@/i18n/catalog/pos";

export interface POSColumn {
  key: "itemName" | "quantity" | "rate" | "amount" | "plBale" | "totalPL" | "delete";
  label: string;
  width: string;
}

export const POS_COLUMNS: POSColumn[] = [
  {
    key: "itemName",
    get label() {
      return posText("pos.item2");
    },
    width: "flex-1 min-w-28",
  },
  {
    key: "quantity",
    get label() {
      return posText("pos.qty");
    },
    width: "w-16 shrink-0",
  },
  {
    key: "rate",
    get label() {
      return posText("pos.rate");
    },
    width: "w-20 shrink-0",
  },
  {
    key: "amount",
    get label() {
      return posText("pos.amt");
    },
    width: "w-24 shrink-0",
  },
  { key: "plBale", label: "P/L", width: "w-16 shrink-0" },
  { key: "totalPL", label: "T.P/L", width: "w-16 shrink-0" },
  { key: "delete", label: "", width: "w-8 shrink-0" },
];

/** Keep the native line and total on the posting engine's ngwee boundary. */
export function posDisplayLineAmount(currency: string, quantity: number, unit: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unit)) return Number.NaN;
  return currency === "ZMW"
    ? roundZmwLineAmount(quantity, unit).toNumber()
    : new Decimal(quantity).times(unit).toNumber();
}

export function sumPosDisplayAmounts(rows: readonly { amount: number }[]): number {
  return rows
    .reduce((total, row) => total.plus(Number.isFinite(row.amount) ? row.amount : 0), new Decimal(0))
    .toNumber();
}

/** Profit is a USD cost-basis calculation; translate only the display value. */
export function posProfitCurrency(currency: string, exchangeRate: number | null): string {
  return currency === "USD" || (exchangeRate && Number.isFinite(exchangeRate) && exchangeRate > 0) ? currency : "USD";
}

export function posDisplayProfit(
  rateUSD: number,
  configuredPrice: number | undefined,
  quantity: number,
  currency: string,
  exchangeRate: number | null
): number | null {
  if (
    configuredPrice == null ||
    configuredPrice <= 0 ||
    !Number.isFinite(configuredPrice) ||
    !Number.isFinite(rateUSD) ||
    !Number.isFinite(quantity)
  )
    return null;
  const displayCurrency = posProfitCurrency(currency, exchangeRate);
  const profit = new Decimal(rateUSD).minus(configuredPrice).times(quantity);
  return profit
    .times(displayCurrency === "USD" ? 1 : defined(exchangeRate, "profit exchange rate"))
    .toDecimalPlaces(displayCurrency === "CFA" ? 0 : 2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

export function formatDisplayAmount(activeCurrency: string, v: number): string {
  if (activeCurrency === "CFA") return `CFA ${Math.round(v).toLocaleString()}`;
  if (activeCurrency === "USD") return formatNativeMoney(v, "USD", 3);
  return formatMoneyDisplay(v, { currency: activeCurrency });
}

// Keep POS search normalization in one place so the visible picker and keyboard
// navigation always resolve the exact same item for a highlighted row.
export function normalize(s: string): string {
  return normalizeSearchText(s);
}

export function getFilteredInventory(inventory: InventoryItem[], searchTerm: string): InventoryItem[] {
  if (!searchTerm) return inventory;
  const searchNorm = normalize(searchTerm);
  return inventory.filter(
    (item) => normalize(item.name).includes(searchNorm) || normalize(item.code).includes(searchNorm)
  );
}

export function comparePosItemsByCode(a: InventoryItem, b: InventoryItem): number {
  const codeOrder = a.code.localeCompare(b.code, undefined, {
    numeric: true,
    sensitivity: "base",
  });
  if (codeOrder !== 0) return codeOrder;

  return a.name.localeCompare(b.name, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

/**
 * Canonical desktop picker list.
 *
 * The old picker sorted independently while keyboard navigation used the raw
 * inventory order. That meant the highlighted item on screen could have a
 * different item at the same array index when Enter/Tab was pressed.
 */
export function getPosPickerInventory(inventory: InventoryItem[], searchTerm: string): InventoryItem[] {
  const filtered = searchTerm
    ? getFilteredInventory(inventory, searchTerm)
    : inventory.filter((item) => item.stock !== 0);

  return [...filtered].sort(comparePosItemsByCode);
}

/**
 * Keyboard selection must not silently target a sold-out result. Keep those
 * items visible in the picker so users can see stock status, but select the
 * first sellable result unless the current user can sell negative stock.
 */
export function isPosKeyboardSellable(item: InventoryItem, canSellNegativeStock = false): boolean {
  const stock = Number(item.stock);
  return canSellNegativeStock || !Number.isFinite(stock) || stock > 0;
}

export function getPosKeyboardHighlightedIndex(
  items: InventoryItem[],
  index: number,
  canSellNegativeStock = false
): number {
  if (items[index] && isPosKeyboardSellable(items[index], canSellNegativeStock)) return index;
  return items.findIndex((item) => isPosKeyboardSellable(item, canSellNegativeStock));
}

export function stepPosKeyboardHighlight(
  items: InventoryItem[],
  index: number,
  direction: -1 | 1,
  canSellNegativeStock = false
): number {
  const current = getPosKeyboardHighlightedIndex(items, index, canSellNegativeStock);
  if (current === -1) return -1;
  for (let i = current + direction; i >= 0 && i < items.length; i += direction) {
    if (isPosKeyboardSellable(items[i], canSellNegativeStock)) return i;
  }
  return current;
}
