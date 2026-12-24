/**
 * What one stock movement does to one inventory row, computed before anything
 * is written. adjustInventory / reverseInventoryByExactValue and the batched
 * saves (inventoryBatch.ts) write the same plan, so a line costs the same
 * whether a document is saved line by line or all at once.
 *
 * The costing policy itself is documented in inventoryHelperCreateNegativeLayer.ts.
 */
import Decimal from "decimal.js";

import {
  D,
  QTY_DP,
  QTY_EPSILON,
  RATE_DP,
  VALUE_DP,
  ZERO,
  incrementalShortage,
  money,
  toDecimal,
  type AdjustInventoryOptions,
  type AdjustInventoryResult,
  type Dec,
  type ExactInventoryReceiptImage,
  type InventoryRow,
} from "../../../inventoryHelperCreateNegativeLayer";
import { costMemory, issueOutcome, receiptOutcome, type MovementOutcome } from "../../../inventoryHelperReceiptOutcome";
import { logger } from "../../../lib/logger";

/** The stored columns of a row, before a movement. */
export type StoredInventoryBalance = Pick<InventoryRow, "quantity" | "average_rate" | "total_value">;

/** The stored columns a movement writes, at each column's scale. */
export interface InventoryBalanceWrite {
  quantity: string;
  averageRate: string;
  totalValue: string;
}

export interface PlannedShortage {
  qty: Dec;
  rate: Dec;
}

export interface InventoryAdjustmentPlan {
  write: InventoryBalanceWrite;
  /** Shortage quantity a receipt settles in the FIFO layers, and the receipt's rate. */
  settlement: { quantity: Dec; rate: Dec } | null;
  /** New shortage to record as a layer. */
  shortage: PlannedShortage | null;
  result: AdjustInventoryResult;
}

export interface InventoryAdjustment {
  locationId: number;
  stockItemId: number;
  deltaQty: number;
  incomingRate?: number;
  options?: AdjustInventoryOptions;
}

/** Plans adjustInventory's movement on a locked row (`existing` is absent when there is none). */
export function planInventoryAdjustment(
  existing: StoredInventoryBalance | null | undefined,
  { locationId, stockItemId, deltaQty, incomingRate, options = {} }: InventoryAdjustment
): InventoryAdjustmentPlan {
  const delta = toDecimal(deltaQty);
  const prior = priorInventoryValues(existing, incomingRate);
  const { prevQty, prevValue, prevRate } = prior;

  let outcome: MovementOutcome;
  let settlement: InventoryAdjustmentPlan["settlement"] = null;
  if (delta.gt(ZERO)) {
    const receiptValue = inventoryReceiptValue(delta, prior, { incomingRate, options, locationId, stockItemId });
    outcome = receiptOutcome(prevQty, prevValue, prevRate, delta, receiptValue);
    if (prevQty.isNegative() && outcome.settledQty.gt(ZERO)) {
      settlement = { quantity: outcome.settledQty, rate: receiptValue.dividedBy(delta) };
    }
  } else if (delta.lt(ZERO)) {
    outcome = issueOutcome(prevQty, prevValue, prevRate, delta.negated());
  } else {
    outcome = {
      newQty: prevQty,
      newValue: prevValue,
      newRate: prevRate,
      receiptValue: ZERO,
      settledQty: ZERO,
      shortage: null,
    };
  }

  // Kept clamp: a negative cost memory is stored as zero. The rate never
  // regenerates value, so this drops nothing.
  if (outcome.newRate.isNegative()) outcome.newRate = ZERO;

  const result = resultOf(prevQty, prevValue, outcome, !existing);
  if (options.captureExactReceiptImage && delta.gt(ZERO)) {
    result.exactReceiptImage = exactReceiptImage(
      { qty: prevQty, value: prevValue, rate: prevRate },
      outcome,
      !!existing
    );
  }
  return {
    write: balanceWrite(outcome.newQty, outcome.newRate, money(outcome.newValue)),
    settlement,
    shortage: outcome.shortage,
    result,
  };
}

/** receiveInventoryAtValue's movement. */
export function exactValueReceipt(receipt: {
  quantity: Decimal.Value;
  value: Decimal.Value;
  captureExactReceiptImage?: boolean;
}): { deltaQty: number; options: AdjustInventoryOptions } {
  const quantity = toDecimal(receipt.quantity);
  // A non-positive quantity is not a receipt: it moves at the row's cost and
  // the value is ignored (adjustInventory's own rules).
  const options = quantity.gt(ZERO)
    ? { incomingValue: receipt.value, captureExactReceiptImage: receipt.captureExactReceiptImage }
    : {};
  return { deltaQty: quantity.toNumber(), options };
}

export interface ExactReversalResult {
  previousQuantity: number;
  newQuantity: number;
  previousTotalValue: number;
  newTotalValue: number;
  /** Signed change of the stored total_value (2dp): minus the value reversed. */
  valueDelta: string;
}

export interface ExactReversalPlan {
  write: InventoryBalanceWrite;
  shortage: PlannedShortage | null;
  result: ExactReversalResult;
}

/** Plans reverseInventoryByExactValue's movement on a locked row. */
export function planExactReversal(
  existing: StoredInventoryBalance,
  qtyToReverse: number,
  valueToReverse: Decimal.Value,
  negativeLayerRateOverride?: Decimal.Value
): ExactReversalPlan {
  const currentQty = toDecimal(existing.quantity);
  const currentValue = money(toDecimal(existing.total_value));
  const currentRate = toDecimal(existing.average_rate);

  const reverseQty = toDecimal(qtyToReverse);
  const reverseValue = money(toDecimal(valueToReverse));

  let newQty = currentQty.minus(reverseQty);
  if (newQty.abs().lt(QTY_EPSILON)) newQty = ZERO;
  const newValue = currentValue.minus(reverseValue);
  const newRate = reversalRate(newQty, newValue, currentRate);

  const shortageQty = incrementalShortage(currentQty, newQty);
  return {
    write: balanceWrite(newQty, newRate, newValue),
    shortage: shortageQty.gt(QTY_EPSILON)
      ? { qty: shortageQty, rate: shortageRate(newRate, reverseQty, reverseValue, negativeLayerRateOverride) }
      : null,
    result: {
      previousQuantity: currentQty.toNumber(),
      newQuantity: newQty.toNumber(),
      previousTotalValue: currentValue.toNumber(),
      newTotalValue: newValue.toNumber(),
      valueDelta: newValue.minus(currentValue).toFixed(VALUE_DP),
    },
  };
}

function balanceWrite(quantity: Dec, rate: Dec, value: Dec): InventoryBalanceWrite {
  return {
    quantity: quantity.toFixed(QTY_DP),
    averageRate: rate.toFixed(RATE_DP),
    totalValue: value.toFixed(VALUE_DP),
  };
}

function resultOf(prevQty: Dec, prevValue: Dec, outcome: MovementOutcome, created: boolean): AdjustInventoryResult {
  const storedNewValue = money(outcome.newValue);
  const valueDelta = storedNewValue.minus(prevValue);
  return {
    previousQuantity: prevQty.toNumber(),
    newQuantity: outcome.newQty.toNumber(),
    previousTotalValue: prevValue.toNumber(),
    newTotalValue: storedNewValue.toNumber(),
    averageRate: new D(outcome.newRate.toFixed(RATE_DP)).toNumber(),
    created,
    valueDelta: valueDelta.toFixed(VALUE_DP),
    receiptValue: money(outcome.receiptValue).toFixed(VALUE_DP),
    settledQuantity: outcome.settledQty.toNumber(),
    shortageSettlementVariance: money(outcome.receiptValue).minus(valueDelta).toFixed(VALUE_DP),
  };
}

function exactReceiptImage(
  before: { qty: Dec; value: Dec; rate: Dec },
  after: MovementOutcome,
  existedBefore: boolean
): ExactInventoryReceiptImage {
  const image = (qty: Dec, value: Dec, rate: Dec) => ({
    quantity: qty.toFixed(QTY_DP),
    totalValue: money(value).toFixed(VALUE_DP),
    costMemory: rate.toFixed(RATE_DP),
  });
  return {
    existedBefore,
    before: image(before.qty, before.value, before.rate),
    after: image(after.newQty, after.newValue, after.newRate),
  };
}

function inventoryReceiptValue(
  delta: Dec,
  previous: { prevQty: Dec; prevValue: Dec; prevRate: Dec },
  source: { incomingRate?: number; options: AdjustInventoryOptions; locationId: number; stockItemId: number }
) {
  const { prevQty, prevValue, prevRate } = previous;
  const { incomingRate, options, locationId, stockItemId } = source;
  let receiptValue: Dec;
  if (options.incomingValue !== undefined) {
    receiptValue = money(toDecimal(options.incomingValue));
  } else {
    const rate = incomingRate === undefined ? costMemory(prevQty, prevValue, prevRate) : toDecimal(incomingRate);
    receiptValue = money(delta.times(rate));
  }
  if (receiptValue.isNegative()) {
    // Kept clamp: a receipt cannot carry negative value. Logged so it is not silent.
    logger.warn(
      `[adjustInventory] Negative receipt value received at zero: loc=${locationId} item=${stockItemId} ` +
        `qty=${delta.toFixed(QTY_DP)} value=${receiptValue.toFixed(VALUE_DP)}`
    );
    receiptValue = ZERO;
  }
  return receiptValue;
}

function priorInventoryValues(existing: StoredInventoryBalance | undefined | null, incomingRate: number | undefined) {
  const prevQty = existing ? toDecimal(existing.quantity) : ZERO;
  const prevValue = existing ? money(toDecimal(existing.total_value)) : ZERO;
  const prevRate = existing ? toDecimal(existing.average_rate) : Decimal.max(toDecimal(incomingRate), ZERO);
  return { prevQty, prevValue, prevRate };
}

function reversalRate(quantity: Dec, value: Dec, currentRate: Dec) {
  const matchingSign = (quantity.gt(ZERO) && value.gt(ZERO)) || (quantity.isNegative() && value.isNegative());
  const rate = matchingSign ? value.dividedBy(quantity) : currentRate;
  return rate.isNegative() ? ZERO : rate;
}

function shortageRate(rate: Dec, qty: Dec, value: Dec, override?: Decimal.Value) {
  if (override !== undefined) return toDecimal(override).abs();
  if (rate.gt(ZERO)) return rate;
  return qty.gt(ZERO) ? value.dividedBy(qty).abs() : ZERO;
}
