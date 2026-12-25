/**
 * Historical sales-cost repair: sales of an item that was later merged into
 * another item are priced only when the merged balance can be split and the
 * item's own opening is reproduced exactly.
 */
import { describe, expect, it } from "vitest";
import {
  createHistoricalInventoryStateFromSnapshot,
  historicalInventoryKey,
  type HistoricalSalesRepairMovement,
} from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { recoverHistoricalMergedSales } from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairRecovery";
import { activeCanonicalSaleEvidence } from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEvidenceDroppedPosLineMovements";
import {
  historicalSalesCompanyEvidenceHash,
  journalWithoutOverriddenLocationUpdates,
} from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEvidence";
import { movement } from "./helpers/historicalSalesCostRepairMovement";

const SOURCE = 7;
const KEPT = 8;
const SHOP = 10;
const BEFORE_MERGE = "2026-02-01T00:00:00.000Z";
const AFTER_MERGE = "2026-03-02T00:00:00.000Z";

const sold = (quantity: string, occurredAt: string): HistoricalSalesRepairMovement => ({
  ...movement({
    movementId: `sale:${quantity}`,
    quantityDelta: `-${quantity}`,
    occurredAt,
    sourceType: "legacy-sale",
    sale: {
      salesItemId: 1,
      voucherId: 1,
      quantity,
      totalSales: "50.00",
      originalCostPrice: "9.00",
      originalTotalCost: "45.00",
      originalProfit: "5.00",
    },
  }),
  stockItemId: SOURCE,
});

/** The kept item stood at `kept` in the shop at the checkpoint; the merged item opened with 5 worth 10.00. */
function recover(kept: [string, string, string], sale: HistoricalSalesRepairMovement, openingRate = "2.00") {
  const [quantity, average_rate, total_value] = kept;
  const result = recoverHistoricalMergedSales({
    companyId: 1,
    targetKeys: new Set([historicalInventoryKey(1, SHOP, SOURCE)]),
    checkpoint: {
      movementCutoffId: 0,
      createdAt: new Date("2026-04-01T00:00:00Z"),
      rows: [{ location_id: SHOP, stock_item_id: KEPT, quantity, average_rate, total_value }],
    },
    checkpointStates: new Map([
      [
        historicalInventoryKey(1, SHOP, KEPT),
        createHistoricalInventoryStateFromSnapshot(quantity, average_rate, total_value),
      ],
    ]),
    historicalMerges: [
      {
        alias_id: 1,
        alias_code: "OLD",
        alias_created_at: new Date("2026-03-01T00:00:00Z"),
        source_item_id: SOURCE,
        source_code: "OLD",
        source_opening_qty: "5",
        source_opening_rate: openingRate,
        source_opening_value: "10.00",
        source_deleted_at: new Date("2026-03-01T00:00:00Z"),
        kept_item_id: KEPT,
        kept_code: "NEW",
        kept_opening_qty: "0",
        kept_opening_rate: "0",
        kept_opening_value: "0",
        merge_at: new Date("2026-03-01T00:00:00Z"),
      },
    ],
    canonical: [],
    legacyMovements: [sale],
  });
  return {
    outcome: result.checks.map((check) => `${check.status} ${check.code}`),
    detail: result.checks[0]?.detail,
    costs: result.proposals.map((proposal) => proposal.proposedCostPrice),
    recovered: result.recoveredKeys.size,
  };
}

describe("sales of an item that was merged away", () => {
  it("are priced at the item's opening rate when it was sold out before the merge", () => {
    expect(recover(["0", "0", "0"], sold("5", BEFORE_MERGE))).toMatchObject({
      outcome: ["pass MERGED_ITEM_IDENTITY_RECONCILED"],
      costs: ["2.00"],
      recovered: 1,
    });
  });

  it("stay unpriced when stock would have been left that the merge never received", () => {
    const result = recover(["0", "0", "0"], sold("3", BEFORE_MERGE));
    expect(result).toMatchObject({ outcome: ["block MERGED_ITEM_FORWARD_PROOF_FAILED"], costs: [], recovered: 0 });
    expect(result.detail).toBe("Forward replay reaches 2.000 / 4.00, expected merge contribution 0.000 / 0.00");
  });

  it("stay unpriced when the recovered opening has another rate than the item's record", () => {
    expect(recover(["4", "2.00", "8.00"], sold("1", BEFORE_MERGE), "2.50")).toMatchObject({
      outcome: ["block MERGED_ITEM_OPENING_RECONCILIATION_FAILED"],
      costs: [],
    });
  });
});

describe("the journal evidence of one sale", () => {
  const row = (id: number, quantityDelta: string, unitCost: string | null, at: string) =>
    movement({
      movementId: `canonical:${id}`,
      quantityDelta,
      unitCost,
      occurredAt: at,
      sequence: id,
      sourceType: "pos-sale",
      sourceId: "55",
      evidence: "canonical",
    });
  const evidence = (...rows: HistoricalSalesRepairMovement[]) => activeCanonicalSaleEvidence(rows).get("55:10:100");

  it("has a quantity-weighted rate only when every issued line recorded its cost", () => {
    expect(
      evidence(row(1, "-1", "2", BEFORE_MERGE), row(2, "-3", "4", BEFORE_MERGE))?.latestNegativeRate?.toFixed(2)
    ).toBe("3.50");
    const partial = evidence(row(1, "-1", "2", BEFORE_MERGE), row(2, "-3", null, BEFORE_MERGE));
    expect(partial?.latestNegativeRate).toBeNull();
    expect(partial?.latestNegativeQuantity.toFixed(3)).toBe("4.000");
  });

  it("has a return rate only when every returned line recorded its cost", () => {
    const issue = row(1, "-4", "4", BEFORE_MERGE);
    const priced = evidence(issue, row(2, "1", "2", AFTER_MERGE), row(3, "3", "4", AFTER_MERGE));
    expect(priced?.latestPositiveRate?.toFixed(2)).toBe("3.50");
    expect(priced?.totalSignedQuantity.toFixed(3)).toBe("0.000");
    expect(
      evidence(issue, row(2, "1", "2", AFTER_MERGE), row(3, "3", null, AFTER_MERGE))?.latestPositiveRate
    ).toBeNull();
  });
});

describe("the evidence a dry run is approved on", () => {
  const at = new Date(BEFORE_MERGE);
  const override = (after: string) => ({
    id: 3,
    location_id: SHOP,
    stock_item_id: 100,
    source_type: "location_inventory_update",
    before_quantity: "4",
    before_average_rate: "2",
    before_total_value: "8",
    after_quantity: "6",
    after_average_rate: after,
    after_total_value: "18",
    created_at: at,
  });
  type HashInput = Parameters<typeof historicalSalesCompanyEvidenceHash>[0];
  const hash = (input: Partial<HashInput> = {}) =>
    historicalSalesCompanyEvidenceHash({
      companyId: 8,
      canonicalStart: null,
      checkpoint: null,
      canonical: [],
      legacy: [],
      manual: { movements: [], checks: [] },
      sales: [],
      stockItems: [],
      offloadEvidence: [],
      historicalMerges: [],
      valuationOverrides: [],
      ...input,
    });
  const manual = (quantity_delta: string, details: string[] = []): HashInput["manual"] => ({
    movements: [
      {
        movement_id: "manual-audit:1",
        location_id: SHOP,
        stock_item_id: 100,
        quantity_delta,
        unit_cost: null,
        occurred_at: at,
        sequence: 19,
        source_type: "legacy-manual-inventory-adjustment",
        source_id: "1",
      },
    ],
    checks: details.map((detail) => ({
      companyId: 8,
      locationId: null,
      stockItemId: 100,
      code: "LEGACY_MANUAL_ADJUSTMENT_UNRESOLVED",
      status: "block",
      detail,
    })),
  });

  it("changes with a manual adjustment or a valuation override, but not with the order of the checks", () => {
    const hashes = [
      hash(),
      hash({ companyId: 9 }),
      hash({ manual: manual("3") }),
      hash({ manual: manual("4") }),
      hash({ manual: manual("4", ["a", "b"]) }),
      hash({ valuationOverrides: [override("3")] }),
      hash({ valuationOverrides: [override("3.5")] }),
    ];
    expect(new Set(hashes).size).toBe(hashes.length);
    expect(hash({ manual: manual("4", ["b", "a"]) })).toBe(hash({ manual: manual("4", ["a", "b"]) }));
  });

  it("replaces the journal row of a direct stock update by its valuation override", () => {
    const row = (movementId: string, occurredAt: string) =>
      movement({ movementId, quantityDelta: "2", occurredAt, sourceType: "location_inventory_update" });
    const kept = journalWithoutOverriddenLocationUpdates(
      [row("overridden", BEFORE_MERGE), row("other", AFTER_MERGE)],
      [override("3")]
    );
    expect(kept.map((entry) => entry.movementId)).toEqual(["other"]);
  });
});
