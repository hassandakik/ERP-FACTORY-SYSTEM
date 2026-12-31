import { sumMoney } from "../../../lib/money";
import { classifyMovement, type ScopedMovement } from "./inwardsMath";
import {
  exactStockNumber,
  groupOpeningRows,
  projectOpeningRow,
  summarizeOpeningRows,
  type OpeningRow,
} from "./openingBalanceMath";

type ClosingBucket = {
  stockItemId: number;
  locationId: number;
  opening: OpeningRow | null;
  historical: OpeningRow | null;
  movements: ScopedMovement[];
};

function bucketKey(locationId: number, stockItemId: number) {
  return `${locationId}:${stockItemId}`;
}

function buildBuckets(
  opening: readonly OpeningRow[],
  movements: readonly ScopedMovement[],
  historical: readonly OpeningRow[]
) {
  const buckets = new Map<string, ClosingBucket>();
  const ensure = (locationId: number, stockItemId: number) => {
    const key = bucketKey(locationId, stockItemId);
    const bucket: ClosingBucket = buckets.get(key) ?? {
      locationId,
      stockItemId,
      opening: null,
      historical: null,
      movements: [],
    };
    buckets.set(key, bucket);
    return bucket;
  };
  for (const row of opening) {
    const bucket = ensure(row.locationId, row.stockItemId);
    if (bucket.opening) throw new Error("STOCK_CLOSING_DUPLICATE_OPENING");
    bucket.opening = row;
  }
  for (const row of historical) {
    const bucket = ensure(row.locationId, row.stockItemId);
    if (bucket.historical) throw new Error("STOCK_CLOSING_DUPLICATE_HISTORICAL");
    bucket.historical = row;
  }
  const seen = new Set<string>();
  for (const row of movements) {
    if (row.locationId === null) throw new Error("STOCK_CLOSING_UNALLOCATED_MOVEMENT");
    const key = `${row.source}:${row.lineId}`;
    if (seen.has(key)) throw new Error("STOCK_PERIOD_DUPLICATE_MOVEMENT");
    seen.add(key);
    // Strict numeric validation; the shared money helper's permissive parsing
    // must not turn invalid database evidence into a zero balance.
    exactStockNumber(row.quantity);
    exactStockNumber(row.value);
    ensure(row.locationId, row.stockItemId).movements.push(row);
  }
  return [...buckets.values()];
}

function movementTotal(rows: ScopedMovement[], outward = false) {
  const multiplier = outward ? -1 : 1;
  return {
    quantity: sumMoney(rows.map((row) => row.quantity))
      .times(multiplier)
      .toFixed(),
    value: sumMoney(rows.map((row) => row.value))
      .times(multiplier)
      .toFixed(),
    lines: rows.length,
  };
}

function calculatedRow(bucket: ClosingBucket, quantity: string, value: string): OpeningRow {
  const metadata = bucket.historical ?? bucket.opening;
  const firstMovement = bucket.movements[0];
  return projectOpeningRow(bucket.locationId, {
    stockItemId: bucket.stockItemId,
    stockItemCode: metadata?.code ?? "",
    stockItemName: metadata?.name ?? "",
    stockGroupId: metadata ? metadata.groupId : (firstMovement?.stockGroupId ?? null),
    stockGroupName: metadata?.groupName ?? "",
    stockGroupCode: metadata?.groupCode ?? "",
    stockItemUom: metadata?.uom ?? firstMovement?.uom ?? "",
    quantity,
    totalValue: value,
    averageRate: "0",
    categoryId: null,
    categoryName: null,
    stockItemActive: true,
  });
}

function byDirection(movements: readonly ScopedMovement[]) {
  const receipts: ScopedMovement[] = [];
  const issues: ScopedMovement[] = [];
  const bridge: ScopedMovement[] = [];
  for (const row of movements) {
    const category = classifyMovement(row);
    if (category === "outward") issues.push(row);
    else if (category === "bridge") bridge.push(row);
    else receipts.push(row);
  }
  return { receipts, issues, bridge };
}

const heldStock = (row: OpeningRow | null) => ({
  quantity: exactStockNumber(row?.quantity ?? "0"),
  value: exactStockNumber(row?.carryingValue ?? "0"),
});

/** The unit or group of the item is not the same everywhere it was read. */
function unitOrGroupDiffers({ opening, historical, movements }: ClosingBucket, groupId: number | null) {
  const uoms = new Set(
    [opening?.uom, historical?.uom, ...movements.map((row) => row.uom)]
      .filter((uom): uom is string => uom !== undefined)
      .map((uom) => uom.trim().toUpperCase())
  );
  if (uoms.size > 1 || movements.some((row) => row.stockGroupId !== groupId)) return true;
  return opening !== null && historical !== null && opening.groupId !== historical.groupId;
}

function reconcileBucket(bucket: ClosingBucket) {
  const { receipts, issues, bridge } = byDirection(bucket.movements);
  const inward = movementTotal(receipts);
  const outward = movementTotal(issues, true);
  const corrections = movementTotal(bridge);
  const { quantity: openingQty, value: openingCost } = heldStock(bucket.opening);
  const qty = openingQty.plus(inward.quantity).minus(outward.quantity).plus(corrections.quantity);
  const value = openingCost.plus(inward.value).minus(outward.value).plus(corrections.value);
  const closing = calculatedRow(bucket, qty.toFixed(), value.toFixed());
  const { quantity: historicalQuantity, value: historicalValue } = heldStock(bucket.historical);
  const quantityDifference = qty.minus(historicalQuantity);
  const valueDifference = value.minus(historicalValue);
  const metadataMismatch = unitOrGroupDiffers(bucket, closing.groupId);
  const matches = quantityDifference.isZero() && valueDifference.isZero() && !metadataMismatch;
  return {
    locationId: bucket.locationId,
    stockItemId: bucket.stockItemId,
    groupId: closing.groupId,
    uom: closing.uom,
    opening: bucket.opening,
    inward,
    outward,
    corrections,
    calculated: closing,
    historical: bucket.historical,
    historicalQuantity: historicalQuantity.toFixed(),
    historicalCarryingValue: historicalValue.toFixed(),
    quantityDifference: quantityDifference.toFixed(),
    valueDifference: valueDifference.toFixed(),
    matches,
    metadataMismatch,
    fallbackCostLines: bucket.movements.filter((row) => row.basis !== "posted").length,
    zeroMovementCostLines: bucket.movements.filter(
      (row) => !exactStockNumber(row.quantity).isZero() && exactStockNumber(row.value).isZero()
    ).length,
  };
}

export type ClosingReconciliationRow = ReturnType<typeof reconcileBucket>;

function summarizeDifferences(rows: ClosingReconciliationRow[]) {
  const units = [...new Set(rows.map((row) => row.uom))].sort();
  return {
    comparedRows: rows.length,
    matchedRows: rows.filter((row) => row.matches).length,
    mismatchedRows: rows.filter((row) => !row.matches).length,
    metadataMismatchRows: rows.filter((row) => row.metadataMismatch).length,
    costDifference: sumMoney(rows.map((row) => row.valueDifference)).toFixed(),
    absoluteCostDifference: sumMoney(rows.map((row) => exactStockNumber(row.valueDifference).abs())).toFixed(),
    byUom: units.map((uom) => {
      const bucket = rows.filter((row) => row.uom === uom);
      return {
        uom,
        quantityDifference: sumMoney(bucket.map((row) => row.quantityDifference)).toFixed(),
        absoluteQuantityDifference: sumMoney(
          bucket.map((row) => exactStockNumber(row.quantityDifference).abs())
        ).toFixed(),
      };
    }),
  };
}

function reconcileByDimension(rows: ClosingReconciliationRow[], key: "locationId" | "groupId") {
  const groups = new Map<number | null, ClosingReconciliationRow[]>();
  for (const row of rows) {
    const bucket = groups.get(row[key]) ?? [];
    bucket.push(row);
    groups.set(row[key], bucket);
  }
  return [...groups].map(([id, bucket]) => ({ id, ...summarizeDifferences(bucket) }));
}

/** Closing is a roll-forward, never overwritten with the observed snapshot.
 * Comparison uses the full union of item/location keys, including dormant,
 * disposed and newly received items. Absent historical rows imply zero in
 * the historical seed/replay, not that a cost was independently certified. */
export function reconcileClosingBalance(
  opening: readonly OpeningRow[],
  movements: readonly ScopedMovement[],
  historical: readonly OpeningRow[]
) {
  const rows = buildBuckets(opening, movements, historical)
    .map(reconcileBucket)
    .sort((a, b) => a.locationId - b.locationId || a.stockItemId - b.stockItemId);
  const calculated = rows.map((row) => row.calculated);
  return {
    rows,
    calculatedTotals: summarizeOpeningRows(calculated),
    historicalTotals: summarizeOpeningRows(historical),
    calculatedGroups: groupOpeningRows(calculated),
    historicalGroups: groupOpeningRows(historical),
    reconciliation: summarizeDifferences(rows),
    reconciliationByLocation: reconcileByDimension(rows, "locationId"),
    reconciliationByGroup: reconcileByDimension(rows, "groupId"),
    evidenceWarnings: [
      ...(rows.some((row) => !row.matches) ? ["CLOSING_ITEM_LOCATION_MISMATCH"] : []),
      ...(rows.some((row) => row.metadataMismatch) ? ["CLOSING_METADATA_MISMATCH"] : []),
      ...(rows.some((row) => row.fallbackCostLines) ? ["CLOSING_MOVEMENT_COST_FALLBACK"] : []),
      ...(rows.some((row) => row.zeroMovementCostLines) ? ["CLOSING_ZERO_MOVEMENT_COST_REVIEW"] : []),
      ...(calculated.some((row) => row.quality.includes("missing_cost")) ? ["CLOSING_MISSING_COST"] : []),
      ...(calculated.some((row) => row.quality.includes("valuation_anomaly")) ? ["CLOSING_VALUATION_ANOMALY"] : []),
      ...(calculated.some((row) => row.quality.includes("missing_item_metadata"))
        ? ["CLOSING_MISSING_ITEM_METADATA"]
        : []),
      "CLOSING_NOT_LEDGER_CERTIFIED",
    ],
  };
}

/** Unitemized evidence is a separate signed reconciliation bridge; it never
 * changes an item's quantity or cost by arbitrary allocation. */
export function reconcileUnitemized(opening: string | null, movement: string | null, historical: string | null) {
  if (opening === null || movement === null || historical === null)
    return {
      opening,
      movement,
      historical,
      calculated: null,
      difference: null,
      matches: null,
    };
  const calculated = exactStockNumber(opening).plus(exactStockNumber(movement));
  const difference = calculated.minus(exactStockNumber(historical));
  return {
    opening,
    movement,
    historical,
    calculated: calculated.toFixed(),
    difference: difference.toFixed(),
    matches: difference.isZero(),
  };
}
