import { MoneyDecimal, sumMoney } from "../../../lib/money";
import type { HistoricalLocationInventoryRow } from "../../helpers/inventoryHistoryHelpers";

export type OpeningQuality =
  "missing_cost" | "missing_weight" | "missing_item_metadata" | "valuation_anomaly" | "shortage";
export type OpeningRow = {
  locationId: number;
  stockItemId: number;
  code: string;
  name: string;
  groupId: number | null;
  groupName: string;
  groupCode: string;
  uom: string;
  quantity: string;
  weightKg: string | null;
  carryingValue: string;
  ownedQuantity: string;
  ownedValue: string;
  shortageValue: string;
  anomalyValue: string;
  averageCost: string | null;
  quality: OpeningQuality[];
};

export function openingCutoff(startDate: string): string {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !Number.isFinite(start.getTime()) ||
    start.toISOString().slice(0, 10) !== startDate ||
    startDate <= "0001-01-01"
  ) {
    throw new Error("STOCK_OPENING_INVALID_START_DATE");
  }
  start.setUTCDate(start.getUTCDate() - 1);
  return start.toISOString().slice(0, 10);
}

// Database numerics are exact strings. Do not coerce invalid evidence to zero.
export function exactStockNumber(value: string) {
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) throw new Error("STOCK_OPENING_INVALID_NUMERIC_EVIDENCE");
  const result = new MoneyDecimal(value);
  if (!result.isFinite()) throw new Error("STOCK_OPENING_INVALID_NUMERIC_EVIDENCE");
  return result;
}

const OPENING_QUALITIES: readonly OpeningQuality[] = [
  "missing_item_metadata",
  "missing_cost",
  "missing_weight",
  "valuation_anomaly",
  "shortage",
];

export function projectOpeningRow(locationId: number, row: HistoricalLocationInventoryRow): OpeningRow {
  const qty = exactStockNumber(row.quantity);
  const value = exactStockNumber(row.totalValue);
  const hasStock = qty.gt(0);
  const ownedValue = hasStock ? MoneyDecimal.max(value, 0) : new MoneyDecimal(0);
  const shortageValue = qty.lt(0) ? MoneyDecimal.min(value, 0) : new MoneyDecimal(0);
  const anomalyValue = value.minus(ownedValue).minus(shortageValue);
  const uom = row.stockItemUom.trim().toUpperCase();
  // KG is exact; a bale/PCS name or category is not historical weight evidence.
  const weightKg = qty.isZero() ? "0" : ["KG", "KGS"].includes(uom) ? qty.toFixed() : null;
  const costed = hasStock && value.gt(0);
  const flags: Record<OpeningQuality, boolean> = {
    missing_item_metadata: [row.stockItemCode, row.stockItemName, uom].some((text) => !text),
    missing_cost: hasStock && !costed,
    missing_weight: weightKg === null,
    valuation_anomaly: !anomalyValue.isZero(),
    shortage: qty.lt(0),
  };
  return {
    locationId,
    stockItemId: row.stockItemId,
    code: row.stockItemCode,
    name: row.stockItemName,
    groupId: row.stockGroupId,
    groupName: row.stockGroupName,
    groupCode: row.stockGroupCode,
    uom,
    quantity: qty.toFixed(),
    weightKg,
    carryingValue: value.toFixed(),
    ownedQuantity: hasStock ? qty.toFixed() : "0",
    ownedValue: ownedValue.toFixed(),
    shortageValue: shortageValue.toFixed(),
    anomalyValue: anomalyValue.toFixed(),
    averageCost: costed ? value.div(qty).toDecimalPlaces(6).toFixed() : null,
    quality: OPENING_QUALITIES.filter((flag) => flags[flag]),
  };
}

export function summarizeOpeningRows(rows: readonly OpeningRow[]) {
  const carrying = sumMoney(rows.map((row) => row.carryingValue));
  const owned = sumMoney(rows.map((row) => row.ownedValue));
  const shortage = sumMoney(rows.map((row) => row.shortageValue));
  const anomaly = sumMoney(rows.map((row) => row.anomalyValue));
  const missingWeight = rows.some((row) => row.weightKg === null);
  const quantities = new Map<string, OpeningRow[]>();
  for (const row of rows) {
    const bucket = quantities.get(row.uom) ?? [];
    bucket.push(row);
    quantities.set(row.uom, bucket);
  }
  return {
    carryingValue: carrying.toFixed(),
    ownedValue: owned.toFixed(),
    shortageValue: shortage.toFixed(),
    anomalyValue: anomaly.toFixed(),
    financialValue: owned.plus(shortage).toFixed(),
    weightKg: missingWeight ? null : sumMoney(rows.map((row) => row.weightKg)).toFixed(),
    missingCostRows: rows.filter((row) => row.quality.includes("missing_cost")).length,
    missingWeightRows: rows.filter((row) => row.quality.includes("missing_weight")).length,
    anomalyRows: rows.filter((row) => row.quality.includes("valuation_anomaly")).length,
    missingMetadataRows: rows.filter((row) => row.quality.includes("missing_item_metadata")).length,
    quantitiesByUom: [...quantities]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([uom, bucket]) => {
        const qty = sumMoney(bucket.map((row) => row.quantity));
        const ownedQty = sumMoney(bucket.map((row) => row.ownedQuantity));
        const ownedCost = sumMoney(bucket.map((row) => row.ownedValue));
        const missingCost = bucket.some(
          (row) => row.quality.includes("missing_cost") || row.quality.includes("missing_item_metadata")
        );
        return {
          uom,
          quantity: qty.toFixed(),
          ownedQuantity: ownedQty.toFixed(),
          averageOwnedCost:
            ownedQty.gt(0) && !missingCost ? ownedCost.div(ownedQty).toDecimalPlaces(6).toFixed() : null,
        };
      }),
  };
}

export function groupOpeningRows(rows: readonly OpeningRow[]) {
  const buckets = new Map<number | null, OpeningRow[]>();
  for (const row of rows) {
    const bucket = buckets.get(row.groupId) ?? [];
    bucket.push(row);
    buckets.set(row.groupId, bucket);
  }
  return [...buckets]
    .map(([groupId, bucket]) => ({
      groupId,
      groupName: bucket[0].groupName,
      groupCode: bucket[0].groupCode,
      ...summarizeOpeningRows(bucket),
    }))
    .sort((a, b) => a.groupCode.localeCompare(b.groupCode) || (a.groupId ?? 0) - (b.groupId ?? 0));
}
