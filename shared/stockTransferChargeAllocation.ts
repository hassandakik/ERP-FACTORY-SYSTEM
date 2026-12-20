import Decimal from "decimal.js";

// Isolate rounding from application-wide decimal settings.
const Cost = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const ZERO = new Cost(0);
const cents = (value: Decimal) => value.toDecimalPlaces(2);
type Numeric = string | number;

interface TransferCostLine {
  itemId: number;
  sourceId: number;
  quantity: Numeric;
  /** Exact source value issued, not quantity × a rounded display rate. */
  sourceValue: Numeric;
}

interface InventoryValue {
  quantity: Numeric;
  value: Numeric;
}

function nonnegative(value: Numeric, places: number) {
  try {
    const result = new Cost(value);
    return result.isFinite() && result.gte(0) && result.decimalPlaces() <= places && result.lt("100000000000000000")
      ? result
      : null;
  } catch {
    return null;
  }
}

/** Estimate the conserved issue from a current positive stock row. Posting must reread it under lock. */
export function estimateTransferIssueValue(
  source: (InventoryValue & { rate: Numeric }) | undefined,
  quantity: Numeric
): string | null {
  if (!source) return null;
  const onHand = nonnegative(source.quantity, 3);
  const value = nonnegative(source.value, 2);
  const rate = nonnegative(source.rate, 7);
  const issue = nonnegative(quantity, 3);
  if (!onHand?.gt(0) || !issue?.gt(0) || issue.gt(onHand) || value === null || rate === null) return null;
  if (issue.eq(onHand)) return value.toFixed(2);
  const anchor = rate.gt(0) && cents(onHand.times(rate)).eq(value) ? rate : value.div(onHand);
  return value.minus(cents(onHand.minus(issue).times(anchor))).toFixed(2);
}

function projectedDestination(
  existing: InventoryValue | undefined,
  receipt: { quantity: Decimal; value: Decimal },
  destinationLoaded: boolean
) {
  const quantity = nonnegative(existing?.quantity ?? 0, 3);
  const value = nonnegative(existing?.value ?? 0, 2);
  // Negative stock uses the ERP's shortage settlement, not a weighted average.
  if (!destinationLoaded || quantity === null || value === null || (quantity.isZero() && !value.isZero())) {
    return { projectedQuantity: null, projectedValue: null, projectedRate: null };
  }
  const projectedQuantity = quantity.plus(receipt.quantity);
  const projectedValue = value.plus(receipt.value);
  return {
    projectedQuantity: projectedQuantity.toFixed(),
    projectedValue: projectedValue.toFixed(2),
    projectedRate: projectedValue.div(projectedQuantity).toFixed(7),
  };
}

const positiveId = (id: number) => Number.isSafeInteger(id) && id >= 1;

function parseCostLine(row: TransferCostLine) {
  const { itemId, sourceId } = row;
  if (!positiveId(itemId) || !positiveId(sourceId)) return null;
  const quantity = nonnegative(row.quantity, 3);
  const sourceValue = nonnegative(row.sourceValue, 2);
  if (sourceValue === null || !quantity?.gt(0)) return null;
  return { itemId, sourceId, quantity, sourceValue };
}

/** Parse lines in stable source/item order; null when any line is invalid or repeated. */
function parseCostLines(input: readonly TransferCostLine[]) {
  const ordered = [...input].sort((a, b) => a.sourceId - b.sourceId || a.itemId - b.itemId);
  const parsed = [];
  const seen = new Set<string>();
  for (const row of ordered) {
    const line = parseCostLine(row);
    const key = `${row.sourceId}:${row.itemId}`;
    if (!line || seen.has(key)) return null;
    seen.add(key);
    parsed.push(line);
  }
  return parsed;
}

/**
 * Build a destination receipt plan, without changing source values or writing a posting.
 * Cumulative rounding allocates each charge cent once, in stable source/item order.
 */
export function allocateTransferChargeCosts(
  input: readonly TransferCostLine[],
  chargeTotalUsd: Numeric,
  destination?: ReadonlyMap<number, InventoryValue>
) {
  const chargeTotal = nonnegative(chargeTotalUsd, 2);
  if (!chargeTotal || input.length === 0) return null;

  const parsed = parseCostLines(input);
  if (!parsed) return null;

  const quantity = parsed.reduce((total, row) => total.plus(row.quantity), ZERO);
  const sourceValue = parsed.reduce((total, row) => total.plus(row.sourceValue), ZERO);
  const receipts = new Map<number, { quantity: Decimal; value: Decimal }>();
  let allocated = ZERO;
  let runningQuantity = ZERO;
  const lines = parsed.map((row) => {
    runningQuantity = runningQuantity.plus(row.quantity);
    const throughLine = cents(chargeTotal.times(runningQuantity).div(quantity));
    const chargeValue = throughLine.minus(allocated);
    allocated = throughLine;
    const receivedValue = row.sourceValue.plus(chargeValue);
    const receipt = receipts.get(row.itemId) ?? { quantity: ZERO, value: ZERO };
    receipts.set(row.itemId, {
      quantity: receipt.quantity.plus(row.quantity),
      value: receipt.value.plus(receivedValue),
    });
    return {
      itemId: row.itemId,
      sourceId: row.sourceId,
      quantity: row.quantity.toFixed(),
      sourceValue: row.sourceValue.toFixed(2),
      sourceRate: row.sourceValue.div(row.quantity).toFixed(7),
      chargeValue: chargeValue.toFixed(2),
      receivedValue: receivedValue.toFixed(2),
      receivedRate: receivedValue.div(row.quantity).toFixed(7),
    };
  });
  return {
    quantity: quantity.toFixed(),
    sourceValue: sourceValue.toFixed(2),
    chargeTotal: chargeTotal.toFixed(2),
    surchargePerBale: chargeTotal.div(quantity).toFixed(7),
    receivedValue: sourceValue.plus(chargeTotal).toFixed(2),
    lines,
    destinations: [...receipts].map(([itemId, receipt]) => ({
      itemId,
      receivedQuantity: receipt.quantity.toFixed(),
      receivedValue: receipt.value.toFixed(2),
      ...projectedDestination(destination?.get(itemId), receipt, destination !== undefined),
    })),
  };
}
