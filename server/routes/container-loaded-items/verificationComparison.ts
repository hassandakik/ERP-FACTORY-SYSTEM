/**
 * The one proforma-vs-loaded comparison used by the container verification
 * screen and both of its Excel exports. The three used to carry their own
 * copies of this loop, and the copies had drifted apart.
 *
 * Rows are matched by stock-item code: alias codes resolve to the primary
 * code, and codes are compared without regard to case or surrounding spaces,
 * so "eg11824 " on a proforma and "EG11824" in the container are one item.
 * When a code appears on several rows, quantities add up and the per-bale
 * price and weight become quantity-weighted averages of the rows that carry
 * them, rather than whatever the first row happened to say.
 *
 * An item's name comes from the proforma, then the loaded row, then the stock
 * item the code belongs to; only when none of those has one does the code
 * stand in for the name.
 */
import type Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import { resolveBarcode } from "../../services/helpers/proformaBarcodeHelpers";
import { diff, times } from "./reportsTimes";

export interface ComparisonSourceRow {
  barcode: string | null;
  itemName: string | null;
  qty: number;
  weightPerBale: string | number | null;
  pricePerBale: string | number | null;
}

export type QtyStatus = "LOADED_NOT_IN_PROFORMA" | "MISSING_FROM_LOADED" | "OVER_LOADED" | "UNDER_LOADED" | "MATCH";
export type PriceStatus = "PRICE_UNKNOWN" | "PRICE_MATCH" | "PRICE_DIFF";

export interface ComparisonRow {
  barcode: string;
  itemName: string;
  expectedQty: number;
  loadedQty: number;
  expectedWeightPerBale: number;
  loadedWeightPerBale: number;
  expectedWeightTotal: number;
  loadedWeightTotal: number;
  expectedPricePerBale: number;
  loadedPricePerBale: number;
  expectedTotalValue: number;
  loadedTotalValue: number;
  statusQty: QtyStatus;
  priceStatus: PriceStatus;
  priceDiffPerBale: number;
  totalPriceDiff: number;
}

interface Group {
  barcode: string;
  itemName: string;
  qty: number;
  pricedQty: number;
  priceValue: Decimal;
  weighedQty: number;
  weightTotal: Decimal;
}

const emptyGroup = (barcode: string): Group => ({
  barcode,
  itemName: "",
  qty: 0,
  pricedQty: 0,
  priceValue: toMoney(0),
  weighedQty: 0,
  weightTotal: toMoney(0),
});

const NO_ROWS = emptyGroup("");

function resolvedCode(barcode: string | null | undefined, aliasMap: Map<string, string>): string {
  return resolveBarcode(String(barcode ?? "").trim(), aliasMap).trim();
}

/** The key two codes must share to be the same item. */
export function comparisonKey(barcode: string | null | undefined, aliasMap: Map<string, string>): string {
  return resolvedCode(barcode, aliasMap).toUpperCase();
}

function addRow(group: Group, row: ComparisonSourceRow) {
  const qty = Number(row.qty) || 0;
  const name = (row.itemName ?? "").trim();
  if (!group.itemName) group.itemName = name;
  group.qty += qty;
  if (qty <= 0) return;
  const price = toMoney(row.pricePerBale);
  const weight = toMoney(row.weightPerBale);
  if (price.gt(0)) {
    group.pricedQty += qty;
    group.priceValue = group.priceValue.plus(price.times(qty));
  }
  if (weight.gt(0)) {
    group.weighedQty += qty;
    group.weightTotal = group.weightTotal.plus(weight.times(qty));
  }
}

function groupRows(rows: ComparisonSourceRow[], aliasMap: Map<string, string>) {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = comparisonKey(row.barcode, aliasMap);
    let group = groups.get(key);
    if (!group) {
      group = emptyGroup(resolvedCode(row.barcode, aliasMap));
      groups.set(key, group);
    }
    addRow(group, row);
  }
  return groups;
}

function perBale(total: Decimal, qty: number, places: number): number {
  return qty > 0 ? total.dividedBy(qty).toDecimalPlaces(places).toNumber() : 0;
}

function qtyStatus(expectedQty: number, loadedQty: number): QtyStatus {
  if (expectedQty === 0 && loadedQty > 0) return "LOADED_NOT_IN_PROFORMA";
  if (expectedQty > 0 && loadedQty === 0) return "MISSING_FROM_LOADED";
  if (loadedQty > expectedQty) return "OVER_LOADED";
  if (loadedQty < expectedQty) return "UNDER_LOADED";
  return "MATCH";
}

function priceStatus(expected: number, loaded: number, diffPerBale: number): PriceStatus {
  if (!expected || !loaded) return "PRICE_UNKNOWN";
  return Math.abs(diffPerBale) < 0.01 ? "PRICE_MATCH" : "PRICE_DIFF";
}

function buildRow(key: string, exp: Group, got: Group, stockName: string | undefined): ComparisonRow {
  const barcode = exp.barcode || got.barcode || key;
  const expectedPricePerBale = perBale(exp.priceValue, exp.pricedQty, 2);
  const loadedPricePerBale = perBale(got.priceValue, got.pricedQty, 2);
  const expectedWeightPerBale = perBale(exp.weightTotal, exp.weighedQty, 3);
  const loadedWeightPerBale = perBale(got.weightTotal, got.weighedQty, 3);
  const priceDiffPerBale = diff(loadedPricePerBale, expectedPricePerBale);
  return {
    barcode,
    itemName: exp.itemName || got.itemName || stockName || barcode,
    expectedQty: exp.qty,
    loadedQty: got.qty,
    expectedWeightPerBale,
    loadedWeightPerBale,
    expectedWeightTotal: times(exp.qty, expectedWeightPerBale),
    loadedWeightTotal: times(got.qty, loadedWeightPerBale || expectedWeightPerBale),
    expectedPricePerBale,
    loadedPricePerBale,
    expectedTotalValue: times(exp.qty, expectedPricePerBale),
    loadedTotalValue: times(got.qty, loadedPricePerBale || expectedPricePerBale),
    statusQty: qtyStatus(exp.qty, got.qty),
    priceStatus: priceStatus(expectedPricePerBale, loadedPricePerBale, priceDiffPerBale),
    priceDiffPerBale,
    totalPriceDiff: times(got.qty, priceDiffPerBale),
  };
}

export function compareProformaToLoaded({
  proformaLines,
  loadedItems,
  aliasMap,
  stockItemNames,
  destinationCodes = new Map<string, string>(),
}: {
  proformaLines: ComparisonSourceRow[];
  loadedItems: ComparisonSourceRow[];
  aliasMap: Map<string, string>;
  /** Comparison-only candidates for this container and proforma destination. */
  destinationCodes?: ReadonlyMap<string, string>;
  /** Stock-item name by upper-cased primary code. */
  stockItemNames: Map<string, string>;
}): ComparisonRow[] {
  const expected = groupRows(proformaLines, aliasMap);
  const loadedKeys = new Set(loadedItems.map((row) => comparisonKey(row.barcode, aliasMap)));
  const comparableItems = loadedItems.map((row) => {
    const original = (row.barcode ?? "").trim().toUpperCase();
    const key = comparisonKey(row.barcode, aliasMap);
    const target = destinationCodes.get(original);
    if (!target || key !== original || expected.has(key) || loadedKeys.has(target) || !expected.has(target)) return row;
    return { ...row, barcode: target };
  });
  const loaded = groupRows(comparableItems, aliasMap);
  const keys = new Set([...expected.keys(), ...loaded.keys()]);
  return [...keys].map((key) =>
    buildRow(key, expected.get(key) ?? NO_ROWS, loaded.get(key) ?? NO_ROWS, stockItemNames.get(key))
  );
}
