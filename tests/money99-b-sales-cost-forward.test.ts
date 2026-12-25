/**
 * Historical sales-cost repair: a sale is priced only when replaying the item
 * forward from its pinned opening reproduces the immutable checkpoint exactly.
 * Balances are written as quantity / average rate / total value.
 */
import { describe, expect, it } from "vitest";
import {
  createHistoricalInventoryStateFromSnapshot,
  historicalInventoryKey,
  type HistoricalInventoryState,
  type HistoricalSalesRepairMovement,
  type HistoricalSalesRepairProposal,
} from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import type { RepairCheck } from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { proveOpeningForwardReplay } from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairForwardReplay";
import { movement } from "./helpers/historicalSalesCostRepairMovement";

const ITEM = 100;
const SHOP = 10;
const STORE = 11;
/** Before the inventory safety rules of March 2026, and after the negative layers of the same month. */
const EARLY = "2026-01-10T00:00:00.000Z";
const LAYERED = "2026-04-10T00:00:00.000Z";

type Balance = [quantity: string, rate: string, value: string];
type Move = Partial<HistoricalSalesRepairMovement>;

let next = 0;
function move(quantityDelta: string, at: string, overrides: Move = {}): HistoricalSalesRepairMovement {
  next += 1;
  const base = movement({ movementId: `m${next}`, quantityDelta, occurredAt: at, sequence: next, ...overrides });
  return { ...base, locationId: overrides.locationId ?? SHOP };
}

const saleOf = (salesItemId: number, quantity: string): HistoricalSalesRepairMovement["sale"] => ({
  salesItemId,
  voucherId: 1,
  quantity,
  totalSales: "100.00",
  originalCostPrice: "0.00",
  originalTotalCost: "0.00",
  originalProfit: "100.00",
});

function prove(input: {
  opening: Balance;
  checkpoint: Record<number, Balance>;
  trusted?: HistoricalSalesRepairMovement[];
  normalized?: HistoricalSalesRepairMovement[];
  fallback?: HistoricalSalesRepairMovement[];
}) {
  const checks: RepairCheck[] = [];
  const proposals = new Map<number, HistoricalSalesRepairProposal>();
  const resolved = new Set<string>();
  const target = historicalInventoryKey(1, SHOP, ITEM);
  const entries = Object.entries(input.checkpoint);
  const checkpointStates = new Map<string, HistoricalInventoryState>(
    entries.map(([location, [quantity, rate, value]]) => [
      historicalInventoryKey(1, Number(location), ITEM),
      createHistoricalInventoryStateFromSnapshot(quantity, rate, value),
    ])
  );
  proveOpeningForwardReplay({
    companyId: 1,
    checkpoint: {
      movementCutoffId: 0,
      createdAt: new Date("2026-08-01T00:00:00Z"),
      rows: entries.map(([location, [quantity, average_rate, total_value]]) => ({
        location_id: Number(location),
        stock_item_id: ITEM,
        quantity,
        average_rate,
        total_value,
      })),
    },
    checks,
    proposalsBySaleId: proposals,
    evidencedOpeningStates: new Map(),
    checkpointStates,
    checkpointTargetKeys: new Set([target]),
    movementsAscending: input.trusted ?? [],
    normalizedMovementsAscending: input.normalized ?? input.trusted ?? [],
    fallbackMovementsInCheckpoint: input.fallback ?? [],
    legacyTransferFallbackItemIds: new Set(input.fallback ? [ITEM] : []),
    forwardReplayResolvedKeys: resolved,
    fallbackProvenItemIds: new Set(),
    stockItemById: new Map([
      [
        ITEM,
        {
          id: ITEM,
          code: "A",
          opening_qty: input.opening[0],
          opening_rate: input.opening[1],
          opening_value: input.opening[2],
          active: true,
          deleted_at: null,
          created_at: new Date("2026-01-01T00:00:00Z"),
        },
      ],
    ]),
    targetKeysByItem: new Map([[ITEM, [target]]]),
  });
  return {
    proven: resolved.has(target),
    codes: checks.map((check) => check.code),
    check: (code: string) => checks.find((check) => check.code === code),
    cost: (saleId: number) => proposals.get(saleId)?.proposedCostPrice,
  };
}

describe("transfers whose applied flag was false are used only when they alone explain the checkpoint", () => {
  it("prices the sale from a signed opening when the ignored transfer reproduces the checkpoint", () => {
    const result = prove({
      opening: ["0", "2.00", "0"],
      checkpoint: { [SHOP]: ["4", "4.00", "16.00"] },
      trusted: [move("-1", "2026-01-12T00:00:00.000Z", { sale: saleOf(1, "1") })],
      fallback: [move("10", EARLY, { unitCost: "3", sourceType: "legacy-stock-transfer-flag-fallback" })],
    });
    expect(result.proven).toBe(true);
    expect(result.cost(1)).toBe("4.00");
    expect(result.codes).toContain("LEGACY_TRANSFER_FLAG_FALLBACK_REPLAY_PROVEN");
    expect(result.check("OPENING_FORWARD_SIGNED_LOCATION_IMPORT_RECONCILED")?.actual).toBe("-5.000@2.00");
  });

  it("reports the largest shortage the transfer replay went through", () => {
    const result = prove({
      opening: ["5", "2.00", "10.00"],
      checkpoint: { [SHOP]: ["-3", "2.00", "0"] },
      fallback: [move("-8", LAYERED)],
    });
    expect(result.proven).toBe(true);
    expect(result.check("OPENING_FORWARD_EPOCH_LAYER_REPLAY")?.actual).toBe("3.000");
  });

  it("combines the transfer with the final active sale when only that history matches", () => {
    const receipt = move("10", "2026-04-11T00:00:00.000Z", { unitCost: "4", sourceType: "legacy-purchase" });
    const at = "2026-04-12T00:00:00.000Z";
    const result = prove({
      opening: ["10", "2.00", "20.00"],
      checkpoint: { [SHOP]: ["15", "3.00", "45.00"] },
      trusted: [
        move("-10", LAYERED, { sourceType: "pos-sale" }),
        receipt,
        move("10", at, { sourceType: "pos-sale" }),
        move("-10", at, { sourceType: "pos-sale" }),
      ],
      normalized: [receipt, move("-10", at, { sourceType: "pos-sale-normalized", sale: saleOf(2, "10") })],
      fallback: [move("5", "2026-04-13T00:00:00.000Z", { unitCost: "3" })],
    });
    expect(result.proven).toBe(true);
    expect(result.cost(2)).toBe("3.00");
    expect(result.codes).toContain("OPENING_FORWARD_POS_LIFECYCLE_NORMALIZED");
  });

  it.each([
    ["a negative opening without a rate", ["0", "0", "0"], ["5", "4.00", "20.00"], "10"],
    ["an opening quantity without a rate", ["0", "0", "0"], ["15", "4.00", "60.00"], "10"],
    ["an opening value without a quantity", ["0", "2.00", "50.00"], ["10", "4.00", "40.00"], "10"],
  ] satisfies [string, Balance, Balance, string][])("ignores the transfer for %s", (_, opening, closing, received) => {
    const result = prove({
      opening,
      checkpoint: { [SHOP]: closing },
      trusted: [move("0", LAYERED)],
      fallback: [move(received, LAYERED, { unitCost: "3" })],
    });
    expect(result.proven).toBe(false);
    expect(result.check("LEGACY_TRANSFER_FLAG_FALLBACK_IGNORED")?.status).toBe("warning");
  });

  it("proves nothing when value is left at a location the checkpoint does not list", () => {
    const result = prove({
      opening: ["5", "2.00", "10.00"],
      checkpoint: { [SHOP]: ["0", "2.00", "0"] },
      trusted: [move("3", "2026-01-12T00:00:00.000Z", { unitCost: "4", locationId: STORE })],
      fallback: [move("-8", EARLY, { locationId: STORE })],
    });
    expect(result.proven).toBe(false);
    expect(result.check("OPENING_FORWARD_CHECKPOINT_MISMATCH")?.detail).toMatch(
      /location 11 has no checkpoint row but replay ends 0\.000\|/
    );
  });
});

describe("trusted movements", () => {
  it("prices from the final active sale when the raw edit history misses the checkpoint", () => {
    const receipt = move("10", "2026-04-11T00:00:00.000Z", { unitCost: "4", sourceType: "legacy-purchase" });
    const at = "2026-04-12T00:00:00.000Z";
    const result = prove({
      opening: ["10", "2.00", "20.00"],
      checkpoint: { [SHOP]: ["10", "3.00", "30.00"] },
      trusted: [
        move("-10", LAYERED, { sourceType: "pos-sale" }),
        receipt,
        move("10", at, { sourceType: "pos-sale" }),
        move("-10", at, { sourceType: "pos-sale" }),
      ],
      normalized: [receipt, move("-10", at, { sourceType: "pos-sale-normalized", sale: saleOf(3, "10") })],
    });
    expect(result.cost(3)).toBe("3.00");
    expect(result.check("OPENING_FORWARD_REPLAY_PROVEN")?.detail).toContain("normalized final POS lifecycle");
  });

  it("follows an oversold item through its shortage", () => {
    const result = prove({
      opening: ["5", "2.00", "10.00"],
      checkpoint: { [SHOP]: ["-3", "2.00", "0"] },
      trusted: [move("-8", LAYERED, { sale: saleOf(4, "8") })],
    });
    expect(result.cost(4)).toBe("2.00");
    expect(result.check("OPENING_FORWARD_EPOCH_LAYER_REPLAY")?.actual).toBe("3.000");
  });

  it("opens a location at nothing when the checkpoint implies it had no opening stock", () => {
    const result = prove({
      opening: ["9", "2.00", "18.00"],
      checkpoint: { [SHOP]: ["4", "2.00", "8.00"], [STORE]: ["6", "5.00", "30.00"] },
      trusted: [
        move("-1", LAYERED, { sale: saleOf(5, "1") }),
        move("6", LAYERED, { unitCost: "5", locationId: STORE }),
      ],
    });
    expect(result.cost(5)).toBe("2.00");
    expect(result.check("OPENING_FORWARD_LOCATION_IMPORT_RECONCILED")).toMatchObject({
      expected: "9.000@2.00",
      actual: "5.000@2.00",
    });
  });
});
