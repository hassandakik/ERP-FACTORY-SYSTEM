/** Raw-stock and mix-batch cost events: every malformed event or inconsistent stored state is refused before a write. */
import { describe, expect, it, vi } from "vitest";
import {
  createMixBatchCostTx,
  type LockedSupplierCostState,
  type MixBatchCostingAdapter,
  type MixBatchCostingRequest,
} from "../server/services/factory/mix-batch-costing-integrity/mixBatchCostingIntegrityService";
import {
  applyRawStockCostEventTx,
  type RawStockCostEventRequest,
  type RawStockCostingAdapter,
  type RawStockCostState,
} from "../server/services/factory/raw-stock-costing-integrity/rawStockCostingIntegrityService";

const stock = (overrides: Partial<RawStockCostState> = {}): RawStockCostState => ({
  supplierId: 7,
  currency: "USD",
  quantityKg: "1000",
  totalCost: "500",
  unitCostPerKg: "0.5",
  version: 3,
  ...overrides,
});

const event = (overrides: Partial<RawStockCostEventRequest> = {}): RawStockCostEventRequest => ({
  companyId: 1,
  supplierId: 7,
  kind: "offload",
  currency: "USD",
  quantityDeltaKg: "1000",
  costDelta: "500",
  occurredAt: "2026-07-18T00:00:00.000Z",
  source: { sourceType: "container", sourceId: "C-1", idempotencyKey: "container:C-1:offload" },
  ...overrides,
});

function stockAdapter(current: RawStockCostState) {
  return {
    findExisting: vi.fn<RawStockCostingAdapter["findExisting"]>().mockResolvedValue(null),
    validateOwnership: vi.fn<RawStockCostingAdapter["validateOwnership"]>().mockResolvedValue(undefined),
    lockCurrentState: vi.fn<RawStockCostingAdapter["lockCurrentState"]>().mockResolvedValue(current),
    appendCostEvent: vi.fn<RawStockCostingAdapter["appendCostEvent"]>().mockResolvedValue(undefined),
    persistState: vi.fn<RawStockCostingAdapter["persistState"]>().mockResolvedValue(undefined),
    recordIdempotency: vi.fn<RawStockCostingAdapter["recordIdempotency"]>().mockResolvedValue(undefined),
    recordAudit: vi.fn<RawStockCostingAdapter["recordAudit"]>().mockResolvedValue(undefined),
  };
}

describe("raw-stock cost event validation", () => {
  it.each<[string, Partial<RawStockCostEventRequest>, string]>([
    ["a company id that is not positive", { companyId: 0 }, "RAW_STOCK_ID_INVALID"],
    ["a blank occurrence time", { occurredAt: "  " }, "RAW_STOCK_FIELD_REQUIRED"],
    ["a quantity that is not a number", { quantityDeltaKg: "ten" }, "RAW_STOCK_AMOUNT_INVALID"],
    ["an endless quantity", { quantityDeltaKg: "Infinity" }, "RAW_STOCK_AMOUNT_INVALID"],
    ["a currency that is not a 3-letter code", { currency: "DOLLAR" }, "RAW_STOCK_CURRENCY_INVALID"],
    ["an event that changes nothing", { quantityDeltaKg: "0", costDelta: "0" }, "RAW_STOCK_EVENT_EMPTY"],
    ["an offload that takes stock away", { quantityDeltaKg: "-1" }, "RAW_STOCK_OFFLOAD_QUANTITY_INVALID"],
    ["freight that changes the weight", { kind: "freight" }, "RAW_STOCK_CHARGE_QUANTITY_INVALID"],
    [
      "a keep-the-unit-cost event that also changes the cost",
      { kind: "manual_adjustment", preserveUnitCost: true },
      "RAW_STOCK_PRESERVED_COST_CHANGED",
    ],
  ])("refuses %s without locking the stock", async (_label, overrides, code) => {
    const adapter = stockAdapter(stock());
    await expect(applyRawStockCostEventTx({}, event(overrides), adapter)).rejects.toMatchObject({ code });
    expect(adapter.lockCurrentState).not.toHaveBeenCalled();
    expect(adapter.persistState).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<RawStockCostState>, string]>([
    ["belongs to another supplier", { supplierId: 8 }, "RAW_STOCK_SUPPLIER_MISMATCH"],
    ["has a negative version", { version: -1 }, "RAW_STOCK_VERSION_INVALID"],
    ["has a negative weight", { quantityKg: "-5" }, "RAW_STOCK_AMOUNT_INVALID"],
    ["has a cost but no weight", { quantityKg: "0" }, "RAW_STOCK_ZERO_QUANTITY_COST_INVALID"],
    ["has a unit cost that is not cost / weight", { unitCostPerKg: "0.6" }, "RAW_STOCK_STATE_INCONSISTENT"],
  ])("refuses a stored state that %s", async (_label, overrides, code) => {
    const adapter = stockAdapter(stock(overrides));
    await expect(applyRawStockCostEventTx({}, event(), adapter)).rejects.toMatchObject({ code });
    expect(adapter.appendCostEvent).not.toHaveBeenCalled();
    expect(adapter.persistState).not.toHaveBeenCalled();
  });

  it("never lets the weight or the total cost go below zero", async () => {
    const adapter = stockAdapter(stock());
    await expect(
      applyRawStockCostEventTx(
        {},
        event({ kind: "manual_adjustment", quantityDeltaKg: "-1001", costDelta: "0" }),
        adapter
      )
    ).rejects.toMatchObject({ code: "RAW_STOCK_NEGATIVE_QUANTITY" });
    await expect(
      applyRawStockCostEventTx({}, event({ kind: "recalculation", quantityDeltaKg: "0", costDelta: "-501" }), adapter)
    ).rejects.toMatchObject({ code: "RAW_STOCK_NEGATIVE_COST" });
    expect(adapter.persistState).not.toHaveBeenCalled();
  });
});

const mixState = (overrides: Partial<LockedSupplierCostState> = {}): LockedSupplierCostState => ({
  supplierId: 10,
  currency: "USD",
  quantityKg: "1000",
  totalCost: "500",
  unitCostPerKg: "0.5",
  version: 3,
  ...overrides,
});

const mix = (
  overrides: Partial<MixBatchCostingRequest> = {},
  component: Partial<MixBatchCostingRequest["components"][number]> = {}
): MixBatchCostingRequest => ({
  companyId: 1,
  batchId: "FMB-2026-0001",
  currency: "USD",
  occurredAt: "2026-07-18T00:00:00.000Z",
  components: [{ supplierId: 10, quantityKg: "100", expectedUnitCostPerKg: "0.5", ...component }],
  source: { sourceType: "factory_mix_batch", sourceId: "1", idempotencyKey: "mix:1" },
  ...overrides,
});

function mixAdapter(states: LockedSupplierCostState[]) {
  return {
    findExisting: vi.fn<MixBatchCostingAdapter["findExisting"]>().mockResolvedValue(null),
    validateOwnership: vi.fn<MixBatchCostingAdapter["validateOwnership"]>().mockResolvedValue(undefined),
    lockSupplierStates: vi.fn<MixBatchCostingAdapter["lockSupplierStates"]>().mockResolvedValue(states),
    appendSupplierDeductions: vi.fn<MixBatchCostingAdapter["appendSupplierDeductions"]>().mockResolvedValue(undefined),
    persistSupplierStates: vi.fn<MixBatchCostingAdapter["persistSupplierStates"]>().mockResolvedValue(undefined),
    persistMixBatchCost: vi.fn<MixBatchCostingAdapter["persistMixBatchCost"]>().mockResolvedValue(undefined),
    recordIdempotency: vi.fn<MixBatchCostingAdapter["recordIdempotency"]>().mockResolvedValue(undefined),
    recordAudit: vi.fn<MixBatchCostingAdapter["recordAudit"]>().mockResolvedValue(undefined),
  };
}

describe("mix-batch cost validation", () => {
  it.each<[string, MixBatchCostingRequest, string]>([
    ["a company id that is not positive", mix({ companyId: -1 }), "MIX_BATCH_ID_INVALID"],
    ["a blank batch number", mix({ batchId: " " }), "MIX_BATCH_FIELD_REQUIRED"],
    ["a currency that is not a 3-letter code", mix({ currency: "US" }), "MIX_BATCH_CURRENCY_INVALID"],
    ["a batch with no suppliers", mix({ components: [] }), "MIX_BATCH_COMPONENTS_REQUIRED"],
    ["a supplier with no weight", mix({}, { quantityKg: "0" }), "MIX_BATCH_AMOUNT_INVALID"],
    ["a negative rate", mix({}, { expectedUnitCostPerKg: "-0.5" }), "MIX_BATCH_AMOUNT_INVALID"],
    ["a fractional stock version", mix({}, { expectedRawStockVersion: 1.5 }), "MIX_BATCH_VERSION_INVALID"],
  ])("refuses %s before locking the stock", async (_label, request, code) => {
    const adapter = mixAdapter([mixState()]);
    await expect(createMixBatchCostTx({}, request, adapter)).rejects.toMatchObject({ code });
    expect(adapter.lockSupplierStates).not.toHaveBeenCalled();
  });

  it.each<[string, LockedSupplierCostState[], string]>([
    ["is missing", [], "MIX_BATCH_SUPPLIER_STATE_MISSING"],
    ["belongs to another supplier", [mixState({ supplierId: 11 })], "MIX_BATCH_SUPPLIER_STATE_MISSING"],
    ["is kept in another currency", [mixState({ currency: "EUR" })], "MIX_BATCH_CURRENCY_MISMATCH"],
    ["has a negative version", [mixState({ version: -2 })], "MIX_BATCH_VERSION_INVALID"],
    ["does not reconcile", [mixState({ totalCost: "900" })], "MIX_BATCH_SUPPLIER_STATE_INCONSISTENT"],
    ["has a cost but no weight", [mixState({ quantityKg: "0" })], "MIX_BATCH_SUPPLIER_STATE_INCONSISTENT"],
  ])("takes nothing from a supplier whose locked stock %s", async (_label, states, code) => {
    const adapter = mixAdapter(states);
    await expect(createMixBatchCostTx({}, mix(), adapter)).rejects.toMatchObject({ code });
    expect(adapter.appendSupplierDeductions).not.toHaveBeenCalled();
    expect(adapter.persistMixBatchCost).not.toHaveBeenCalled();
  });
});
