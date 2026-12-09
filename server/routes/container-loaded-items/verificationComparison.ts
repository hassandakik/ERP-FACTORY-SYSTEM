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
import { resolveBarcode } from "../helpers/proformaBarcodeHelpers";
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

/** The key two codes must share to be the same item. */
export function comparisonKey(barcode: string | null | undefined, aliasMap: Map<string, string>): string {
  return resolveBarcode(String(barcode ?? "").trim(), aliasMap)
    .trim()
    .toUpperCase();
}

function groupRows(rows: ComparisonSourceRow[], aliasMap: Map<string, string>) {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = comparisonKey(row.barcode, aliasMap);
    const qty = Number(row.qty) || 0;
    const price = toMoney(row.pricePerBale);
    const weight = toMoney(row.weightPerBale);
    let group = groups.get(key);
    if (!group) {
      group = {
        barcode: resolveBarcode(String(row.barcode ?? "").trim(), aliasMap).trim(),
        itemName: "",
        qty: 0,
        pricedQty: 0,
        priceValue: toMoney(0),
        weighedQty: 0,
        weightTotal: toMoney(0),
      };
      groups.set(key, group);
    }
    if (!group.itemName && row.itemName?.trim()) group.itemName = row.itemName.trim();
    group.qty += qty;
    if (price.gt(0) && qty > 0) {
      group.pricedQty += qty;
      group.priceValue = group.priceValue.plus(price.times(qty));
    }
    if (weight.gt(0) && qty > 0) {
      group.weighedQty += qty;
      group.weightTotal = group.weightTotal.plus(weight.times(qty));
    }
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

export function compareProformaToLoaded({
  proformaLines,
  loadedItems,
  aliasMap,
  stockItemNames,
}: {
  proformaLines: ComparisonSourceRow[];
  loadedItems: ComparisonSourceRow[];
  aliasMap: Map<string, string>;
  /** Stock-item name by upper-cased primary code. */
  stockItemNames: Map<string, string>;
}): ComparisonRow[] {
  const expected = groupRows(proformaLines, aliasMap);
  const loaded = groupRows(loadedItems, aliasMap);
  const keys = new Set([...expected.keys(), ...loaded.keys()]);
  const rows: ComparisonRow[] = [];

  for (const key of keys) {
    const exp = expected.get(key);
    const got = loaded.get(key);
    const barcode = exp?.barcode || got?.barcode || key;
    const expectedQty = exp?.qty ?? 0;
    const loadedQty = got?.qty ?? 0;
    const expectedPricePerBale = exp ? perBale(exp.priceValue, exp.pricedQty, 2) : 0;
    const loadedPricePerBale = got ? perBale(got.priceValue, got.pricedQty, 2) : 0;
    const expectedWeightPerBale = exp ? perBale(exp.weightTotal, exp.weighedQty, 3) : 0;
    const loadedWeightPerBale = got ? perBale(got.weightTotal, got.weighedQty, 3) : 0;

    const priceDiffPerBale = diff(loadedPricePerBale, expectedPricePerBale);
    let priceStatus: PriceStatus;
    if (!expectedPricePerBale || !loadedPricePerBale) priceStatus = "PRICE_UNKNOWN";
    else if (Math.abs(priceDiffPerBale) < 0.01) priceStatus = "PRICE_MATCH";
    else priceStatus = "PRICE_DIFF";

    rows.push({
      barcode,
      itemName: exp?.itemName || got?.itemName || stockItemNames.get(key) || barcode,
      expectedQty,
      loadedQty,
      expectedWeightPerBale,
      loadedWeightPerBale,
      expectedWeightTotal: times(expectedQty, expectedWeightPerBale),
      loadedWeightTotal: times(loadedQty, loadedWeightPerBale || expectedWeightPerBale),
      expectedPricePerBale,
      loadedPricePerBale,
      expectedTotalValue: times(expectedQty, expectedPricePerBale),
      loadedTotalValue: times(loadedQty, loadedPricePerBale || expectedPricePerBale),
      statusQty: qtyStatus(expectedQty, loadedQty),
      priceStatus,
      priceDiffPerBale,
      totalPriceDiff: times(loadedQty, priceDiffPerBale),
    });
  }
  return rows;
}
