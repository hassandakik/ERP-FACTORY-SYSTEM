/** The pure rules that value stock: undoing a movement, restoring a sale, repairing a rate, moving sacks. */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";

import {
  formatStockTransferNarration,
  stockTransferNarrationTx,
} from "../server/services/inventory/stockTransferNarration";
import {
  FACTORY_STOCK_ENTRY_BEFORE_CUTOVER,
  FactoryStockEntryBeforeCutoverError,
  sendStockImportRefusal,
} from "../server/services/factory/stockImportPolicy";
import { computeRecalcFingerprint } from "../server/services/factory/raw-stock-recalc/cost-math";
import { calculateWeightedAverageCost } from "../server/services/factory/costing-engine/factoryCostingEngine";
import { replayHistoricalRawEvents } from "../server/services/factory/netpositionhistoricalinventory/replayHistoricalRawEventsHelpers";
import { rawHistoricalInventoryState } from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalRateWithinEvidencedRange";
import {
  reverseExactValue,
  reverseQuantity,
} from "../server/services/inventory/historical-sales-cost-repair/historicalReversalChecks";
import { canonicalAdjustmentEditApplyValueInverse } from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReverseStatesEqual";
import { reverseHistoricalInventoryMovement } from "../server/services/inventory/historical-sales-cost-repair/reverseHistoricalInventoryMovement";
import {
  buildInventoryValuationRepairPlan,
  type InventoryValuationRepairEvidence,
} from "../server/services/inventory/inventoryValuationRepairPlan";
import { exactAmount } from "../server/services/containers/reviewedStockRevaluation";
import { restoredInventoryCost } from "../server/services/inventory/value-exact-reversal/restoredInventoryCost";
import {
  allocateSackPayment,
  sackPaymentCents,
} from "../server/services/retail/retail-sack-custody/factorySackPaymentModel.mjs";
import {
  projectSackOffload,
  reconcileSackOffload,
} from "../server/services/retail/retail-sack-custody/retailSackOffloadProjection.mjs";
import {
  projectStockReceipt,
  reconcileSackReceipt,
  stockValue12,
} from "../server/services/retail/retail-sack-custody/retailSackReceiptProjection.mjs";
import { applyPhysicalRangeChange } from "../server/services/retail/shared/retailSackStockChanges.mjs";
import { DecimalMax } from "../server/storage/containers-store/offloadHelpers";
import { transactionOver } from "./helpers/fakeClientTransaction";
import { movement } from "./helpers/historicalSalesCostRepairMovement";

const state = (quantity: string, rate: string, value: string) => rawHistoricalInventoryState(quantity, rate, value);
const irreversible = (reason: string) => ({ reversible: false, reason });

describe("working back to the stock before a movement", () => {
  it("a movement of nothing leaves the stock as it was", () => {
    const result = reverseHistoricalInventoryMovement(state("10", "5", "50"), { quantityDelta: "0" });
    expect(result).toMatchObject({ reversible: true });
    expect(result.reversible && result.stateBefore.quantity.toNumber()).toBe(10);
  });

  it("an issue out of stock that was already short, or a value below zero, cannot be undone", () => {
    expect(reverseHistoricalInventoryMovement(state("-5", "5", "0"), { quantityDelta: "-2" })).toEqual(
      irreversible("MOVEMENT_INVERSE_INVALID")
    );
    const issue = movement({ movementId: "1", quantityDelta: "-2", exactValue: "10" });
    expect(reverseQuantity(state("-5", "5", "0"), new Decimal(-2), "10", issue)).toEqual(
      irreversible("COST_MEMORY_IRREVERSIBLE")
    );
    const receipt = movement({ movementId: "2", quantityDelta: "2", exactValue: "60" });
    expect(reverseExactValue(state("10", "5", "50"), new Decimal(60), new Decimal(8), receipt)).toEqual(
      irreversible("MOVEMENT_INVERSE_INVALID")
    );
    // The stored rate disagrees with the stored value and nothing recorded explains it.
    expect(reverseQuantity(state("8", "1", "40"), new Decimal(-2), "10", issue)).toEqual(
      irreversible("MOVEMENT_INVERSE_INVALID")
    );
  });

  it("only an issue made by an adjustment edit is worked back from its unit cost", () => {
    const edit = (quantityDelta: string) =>
      movement({
        movementId: "3",
        quantityDelta,
        unitCost: "5",
        evidence: "canonical",
        sourceType: "stock_adjustment_edit_apply",
      });
    expect(canonicalAdjustmentEditApplyValueInverse(state("10", "5", "50"), edit("2"))).toBeNull();
    expect(canonicalAdjustmentEditApplyValueInverse(state("-9", "5", "0"), edit("-2"))).toBeNull();
  });
});

describe("stock that comes back from a sale", () => {
  const cost = (value: string | undefined, currentQty: string, restoreQty: string) =>
    restoredInventoryCost(value === undefined ? {} : { value: new Decimal(value), exact: false }, new Decimal(0), {
      currentQty: new Decimal(currentQty),
      currentRate: new Decimal(4),
      currentValue: Decimal.max(currentQty, 0).times(4),
      restoreQty: new Decimal(restoreQty),
      newQty: new Decimal(currentQty).plus(restoreQty),
    });
  it.each([
    ["at the present cost when stock is left", undefined, "10", "5", "60", "4"],
    ["at the remembered cost for only the part above zero", undefined, "-2", "5", "12", "4"],
    ["at the sale's cost for only the part above zero", "50", "-2", "5", "30", "10"],
  ])("is valued %s", (_name, value, current, restore, newValue, newRate) => {
    const result = cost(value, current, restore);
    expect([result.newValue.toString(), result.newRate.toString()]).toEqual([newValue, newRate]);
  });
});

describe("the plan to repair an item's value", () => {
  const evidence: InventoryValuationRepairEvidence = {
    companyId: 1,
    locationId: 2,
    stockItemId: 3,
    code: "A",
    name: "A",
    currentQuantity: 10,
    currentRate: 2,
    currentValue: 20,
    firstEditAt: "2026-01-01",
    baselineAt: "2026-01-01",
    baselineRate: 5,
    firstPostSaleAt: "2026-01-02",
    firstPostSaleRate: 2,
    interveningTrueReceipts: 0,
    laterTrueReceipts: 0,
    netDeltaSinceEdit: -5,
    adjustmentEditNetQuantity: 0,
    maxAdjustmentApplyRateDelta: 0,
    lastUpdated: null,
  };
  it.each<[string, Partial<InventoryValuationRepairEvidence>]>([
    ["HIGH_CONFIDENCE_DRY_RUN", {}],
    ["NO_ASSET_REPAIR", { currentQuantity: 0 }],
    ["MANUAL_MISSING_BASELINE", { baselineRate: null }],
    ["MANUAL_BASELINE_QTY_NONPOSITIVE", { netDeltaSinceEdit: 10 }],
    ["MANUAL_NO_POST_EDIT_SALE", { firstPostSaleRate: null }],
    ["MANUAL_INTERVENING_TRUE_RECEIPT", { interveningTrueReceipts: 1 }],
    ["MANUAL_LATER_TRUE_RECEIPT", { laterTrueReceipts: 1 }],
    ["MANUAL_NONZERO_ADJUSTMENT_EDIT_NET", { adjustmentEditNetQuantity: 1 }],
    ["MANUAL_ADJUSTMENT_RATE_CHANGED", { maxAdjustmentApplyRateDelta: 1 }],
    ["NO_HIGH_CONFIDENCE_DRIFT", { currentRate: 5 }],
  ])("is %s", (classification, change) => {
    const plan = buildInventoryValuationRepairPlan({ ...evidence, ...change });
    expect([plan.classification, plan.dryRunEligible]).toEqual([
      classification,
      classification === "HIGH_CONFIDENCE_DRY_RUN",
    ]);
  });
});

describe("factory raw stock", () => {
  it("a negative historical movement is left out and named", () => {
    const event = { key: "a", day: "2026-01-01", recordedAt: "", stableId: 1, usdRate: "2" };
    const replay = replayHistoricalRawEvents([
      { ...event, kind: "RECEIPT", kg: "10" },
      { ...event, stableId: 2, kind: "CONSUME", kg: "-4" },
    ]);
    expect([replay.value, replay.warnings]).toEqual([20, ["HISTORICAL_RAW_NEGATIVE_MOVEMENT"]]);
  });

  it("a mix source without a usable cost is refused", () => {
    expect(() => calculateWeightedAverageCost([{ quantityKg: 10, unitCostPerKg: Infinity }])).toThrow(/must be finite/);
    expect(() => calculateWeightedAverageCost([{ quantityKg: 10 }])).toThrow(
      expect.objectContaining({ code: "FACTORY_COST_SOURCE_RATE_MISSING" })
    );
  });

  it("the order in which charge rows were read does not change a cost fingerprint", () => {
    const charge = (id: number) => ({ id, amount: String(id), amountUsd: String(id), currencyCode: "USD" });
    const print = (rows: ReturnType<typeof charge>[]) =>
      computeRecalcFingerprint(
        JSON.parse(
          JSON.stringify({
            container: { id: 1 },
            additionalCharges: rows,
            commissionRecord: null,
            rawStock: null,
            otherChargesRows: rows,
          })
        )
      );
    expect(print([charge(2), charge(1)])).toBe(print([charge(1), charge(2)]));
    expect(print([charge(1)])).not.toBe(print([charge(1), charge(2)]));
  });

  it("an entry dated before the inventory cut-over is answered with both dates", () => {
    const sent: unknown[] = [];
    const response = { status: (code: number) => ({ json: (body: unknown) => sent.push(code, body) }) };
    const refusal = new FactoryStockEntryBeforeCutoverError("2026-06-01", "2026-05-31");
    expect(sendStockImportRefusal(response, refusal)).toBe(true);
    expect(sent).toEqual([
      409,
      {
        code: FACTORY_STOCK_ENTRY_BEFORE_CUTOVER,
        message: refusal.message,
        effectiveFrom: "2026-06-01",
        entryDate: "2026-05-31",
      },
    ]);
    expect(sendStockImportRefusal(response, new Error("other"))).toBe(false);
  });
});

describe("retail sacks", () => {
  const stock = { quantity: "5", averageCost: "2" };
  const delta = (value: string) => ({ ...stock, valueDelta: value });
  it.each<[string, () => unknown]>([
    ["Enter an exact USD amount in cents", () => sackPaymentCents("1.234")],
    ["Allocate the exact transfer amount", () => allocateSackPayment("6", [{ receiptId: 1, amount: "5" }], { 1: "9" })],
    ["Invalid inventory delta", () => reconcileSackOffload([{ source: delta("1"), destination: delta("1") }], "1")],
    ["disagrees with exact sack allocation", () => projectSackOffload(stock, stock, 5, "9")],
    ["Invalid exact inventory value", () => stockValue12(1n, 1n, "-1")],
    ["Invalid stock quantity", () => projectStockReceipt("1", "1", 0.0000001, "1")],
    ["exact batch valuation integration required", () => reconcileSackReceipt(["1.000000000000"], "2")],
  ])("refuses: %s", (message, act) => {
    expect(act).toThrow(message);
  });

  const row = {
    sackId: 1,
    rowNumber: 2,
    variantId: 3,
    barcode: "B",
    locationId: 4,
    offset: 0,
    quantity: 10,
    status: "available" as const,
  };
  const pick = (offset: number, quantity: number) => ({ ...row, sackReference: "S", offset, quantity, value: "1" });
  const move = { kind: "transfer" as const, locationId: 9, accountId: 5, operationId: 6 };

  it("pieces picked in any order move, and the rest of the row stays", () => {
    const after = applyPhysicalRangeChange([row], [pick(6, 2), pick(1, 2)], move);
    expect(after.map((r) => [r.offset, r.quantity, r.locationId])).toEqual([
      [0, 1, 4],
      [1, 2, 9],
      [3, 3, 4],
      [6, 2, 9],
      [8, 2, 4],
    ]);
  });

  it("a move without a destination or with a part of a piece is refused", () => {
    expect(() => applyPhysicalRangeChange([row], [pick(0, 1)], { ...move, locationId: 0 })).toThrow(
      "Invalid transfer identity"
    );
    expect(() => applyPhysicalRangeChange([row], [pick(0, 1.5)], move)).toThrow("Invalid selected stock interval");
  });
});

it("amounts and names a stock entry needs are checked", async () => {
  expect(() => exactAmount("1e3", 2)).toThrow("Enter a non-negative exact amount.");
  expect(() => exactAmount("1.234", 2)).toThrow("Invalid amount precision.");
  expect(exactAmount("1.20", 2).toNumber()).toBe(1.2);
  expect([DecimalMax(-1, 0).eq(0), DecimalMax(3, 0).eq(3)]).toEqual([true, true]);
  expect(() => formatStockTransferNarration([" "], "Shop")).toThrow(/requires source and destination/);
  const nothing = await transactionOver(() => ({ rows: [] }));
  await expect(stockTransferNarrationTx(nothing, 1, [2], 3)).rejects.toThrow(/was not found in this company/);
});
