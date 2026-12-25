/**
 * Historical sales-cost repair engine: how each recorded movement changed the
 * quantity / average rate / total value of an item in each production period,
 * and how an unknown earlier balance is recovered.
 */
import { describe, expect, it } from "vitest";
import {
  applyHistoricalForwardReplayMovement,
  applyHistoricalSalesRepairMovement,
  createHistoricalForwardReplayState,
  rawHistoricalInventoryState,
  type HistoricalForwardReplayState,
  type HistoricalInventoryState,
} from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { rawUnclampedHistoricalInventoryState } from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalRateWithinEvidencedRange";
import {
  canonicalRateOnlyRecovery,
  legacyExactReceiptRateOnlyRecovery,
} from "../server/services/inventory/historical-sales-cost-repair/canonicalRateOnlyRecovery";
import {
  isLiveRateIssueWithUnpinnedRate,
  reanchorHistoricalRewindAtRecordedRate,
} from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReplay";
import { rateHullBlocks } from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairRecoveryHelpers";
import { movement } from "./helpers/historicalSalesCostRepairMovement";

const st = (quantity: string, rate: string, value: string) => rawHistoricalInventoryState(quantity, rate, value);
const show = (state: HistoricalInventoryState) =>
  `${state.quantity.toFixed(3)}/${state.averageRate.toFixed(2)}/${state.totalValue.toFixed(2)}`;
const showForward = (state: HistoricalForwardReplayState) =>
  `${show(state.inventory)} short ${state.negativeLayerQuantity.toFixed(3)}`;

/** The day the safety clamp was live but negative layers were not. */
const CLAMPED = "2026-03-13T12:00:00.000Z";
const LAYERED = "2026-04-10T00:00:00.000Z";
const EARLY = "2026-01-10T00:00:00.000Z";

describe("container offloads and their removal", () => {
  const removal = (quantityDelta: string, exactValue?: string) =>
    movement({ movementId: "r", quantityDelta, exactValue, sourceType: "container-reverse-offload", unitCost: "9" });
  const offload = (quantityDelta: string, exactValue: string | null, at: string, unitCost: string | null = null) =>
    movement({ movementId: "o", quantityDelta, exactValue, unitCost, occurredAt: at, sourceType: "container-offload" });

  it("removes an offload without a recorded value at the average rate", () => {
    expect(show(applyHistoricalSalesRepairMovement(st("10", "4", "40"), removal("-4")))).toBe("6.000/4.00/24.00");
  });

  it("leaves no value, but keeps the rate, when the removal takes everything", () => {
    expect(show(applyHistoricalSalesRepairMovement(st("5", "4", "20"), removal("-5", "15")))).toBe("0.000/4.00/0.00");
  });

  it("values an offload without a recorded value at its unit cost", () => {
    const after = applyHistoricalSalesRepairMovement(st("10", "4", "40"), offload("10", null, LAYERED, "6"));
    expect(show(after)).toBe("20.000/5.00/100.00");
  });

  it("carries the remaining shortage at the offload's own rate", () => {
    const after = applyHistoricalSalesRepairMovement(st("-10", "4", "0"), offload("4", "12", LAYERED));
    expect(show(after)).toBe("-6.000/3.00/-18.00");
  });

  it("restates a balance whose value would stay negative at the offload's rate", () => {
    const before = rawUnclampedHistoricalInventoryState("5", "4", "-100");
    expect(show(applyHistoricalSalesRepairMovement(before, offload("5", "20", LAYERED)))).toBe("10.000/4.00/40.00");
  });

  it("counts the shortage a removal opens from the day shortages were tracked", () => {
    const start = createHistoricalForwardReplayState(st("5", "4", "20"));
    const at = (occurredAt: string) => ({ ...removal("-8", "32"), occurredAt });
    expect(showForward(applyHistoricalForwardReplayMovement(start, at(EARLY)))).toBe("-3.000/4.00/0.00 short 0.000");
    expect(showForward(applyHistoricalForwardReplayMovement(start, at(LAYERED)))).toBe("-3.000/4.00/0.00 short 3.000");
  });
});

describe("stock movements replayed forward", () => {
  const forward = (
    state: HistoricalInventoryState,
    quantityDelta: string,
    at: string,
    unitCost?: string,
    short = "0"
  ) =>
    showForward(
      applyHistoricalForwardReplayMovement(
        createHistoricalForwardReplayState(state, short),
        movement({ movementId: "f", quantityDelta, occurredAt: at, unitCost })
      )
    );

  it("averages a receipt and issues at the average on the day only the clamp was live", () => {
    expect(forward(st("10", "4", "40"), "10", CLAMPED, "6")).toBe("20.000/5.00/100.00 short 0.000");
    expect(forward(st("10", "4", "40"), "-4", CLAMPED)).toBe("6.000/4.00/24.00 short 0.000");
  });

  it("never leaves a negative value on stock that remains", () => {
    expect(forward(rawUnclampedHistoricalInventoryState("10", "4", "-60"), "5", CLAMPED, "2")).toBe(
      "15.000/0.00/0.00 short 0.000"
    );
    expect(forward(rawUnclampedHistoricalInventoryState("10", "4", "10"), "-5", CLAMPED)).toBe(
      "5.000/0.00/0.00 short 0.000"
    );
  });

  it("settles part of a shortage at no value and remembers the receipt's rate", () => {
    expect(forward(st("-10", "4", "0"), "6", LAYERED, "7", "10")).toBe("-4.000/7.00/0.00 short 4.000");
  });

  it("does not change the balance for a movement of nothing", () => {
    expect(forward(st("10", "4", "40"), "0", LAYERED, "9", "2")).toBe("10.000/4.00/40.00 short 2.000");
    const still = movement({ movementId: "n", quantityDelta: "0", unitCost: "9" });
    expect(show(applyHistoricalSalesRepairMovement(st("10", "4", "40"), still))).toBe("10.000/4.00/40.00");
  });

  it("keeps a shortage without value when a plain receipt does not cover it", () => {
    const receipt = movement({ movementId: "p", quantityDelta: "6", unitCost: "7" });
    expect(show(applyHistoricalSalesRepairMovement(st("-10", "4", "0"), receipt))).toBe("-4.000/7.00/0.00");
  });
});

describe("recovering the balance before a movement when the rate is stale but the value is exact", () => {
  const stale = st("10", "5", "40");

  it("adds back the exact value of a removed offload", () => {
    const recovered = canonicalRateOnlyRecovery(
      stale,
      movement({
        movementId: "canonical:1",
        quantityDelta: "-5",
        exactValue: "20",
        sourceType: "container-reverse-offload",
        evidence: "canonical",
      })
    );
    expect(recovered?.reversible ? show(recovered.stateBefore) : null).toBe("15.000/4.00/60.00");
  });

  it("refuses an issue whose journal does not say which rate it used", () => {
    const issue = movement({ movementId: "canonical:2", quantityDelta: "-5", evidence: "canonical" });
    expect(canonicalRateOnlyRecovery(stale, issue)).toBeNull();
  });

  it("refuses a receipt worth more than all the stock that followed it", () => {
    const receipt = (exactValue: string) =>
      movement({ movementId: "l", quantityDelta: "5", exactValue, sourceType: "legacy-container-offload" });
    expect(legacyExactReceiptRateOnlyRecovery(stale, receipt("50"))).toBeNull();
    const wholeStock = movement({ ...receipt("20"), movementId: "w", quantityDelta: "10" });
    expect(legacyExactReceiptRateOnlyRecovery(stale, wholeStock)).toBeNull();
    const accepted = legacyExactReceiptRateOnlyRecovery(stale, receipt("20"));
    expect(accepted?.reversible ? show(accepted.stateBefore) : null).toBe("5.000/4.00/20.00");
  });
});

describe("rewinding from a recorded sale rate", () => {
  const sale = (salesItemId: number, sequence: number) =>
    movement({
      movementId: `s${salesItemId}`,
      quantityDelta: "-1",
      sequence,
      sale: {
        salesItemId,
        voucherId: 1,
        quantity: "1",
        totalSales: "10",
        originalCostPrice: "0",
        originalTotalCost: "0",
        originalProfit: "10",
      },
    });

  it("refuses to guess when too many values share the recorded rate", () => {
    const result = reanchorHistoricalRewindAtRecordedRate({
      anchorQuantity: "1000",
      recordedRate: "4",
      earlierMovementsDescending: [sale(1, 1)],
      targetSaleIds: new Set([1]),
      maxCandidates: 5,
    });
    expect(result.status).toBe("too-wide");
    expect(result.proposals.size).toBe(0);
  });

  it("prices both earlier sales of an item that was sold out at the recorded rate", () => {
    const result = reanchorHistoricalRewindAtRecordedRate({
      anchorQuantity: "3",
      recordedRate: "4",
      earlierMovementsDescending: [sale(2, 2), sale(1, 1)],
      targetSaleIds: new Set([1, 2]),
    });
    expect(result.status).toBe("proven");
    expect([1, 2].map((id) => result.proposals.get(id)?.proposedCostPrice)).toEqual(["4.00", "4.00"]);
  });

  it("proves nothing for an anchor without stock and no earlier sale", () => {
    const result = reanchorHistoricalRewindAtRecordedRate({
      anchorQuantity: "0",
      recordedRate: "4",
      earlierMovementsDescending: [],
      targetSaleIds: new Set([1]),
    });
    expect(result).toMatchObject({ status: "ambiguous", candidateCount: 1, distinctOutcomeCount: 1 });
  });

  it("stops without a price when large unpriced issues allow too many histories", () => {
    const issue = (id: number, quantity: string) =>
      movement({
        movementId: `canonical:${id}`,
        quantityDelta: `-${quantity}`,
        sequence: id,
        evidence: "canonical",
        sourceType: "stock-transfer",
      });
    const result = reanchorHistoricalRewindAtRecordedRate({
      anchorQuantity: "1",
      recordedRate: "4",
      earlierMovementsDescending: [issue(2, "1000"), issue(1, "1000000"), sale(1, 0)],
      targetSaleIds: new Set([1]),
    });
    expect(result.status).toBe("ambiguous");
    expect(result.proposals.size).toBe(0);
  });

  it("does not treat a negative offload row as an issue at the live rate", () => {
    const row = (sourceType: string) => movement({ movementId: "x", quantityDelta: "-1", sourceType });
    expect(isLiveRateIssueWithUnpinnedRate(row("container-offload"))).toBe(false);
    expect(isLiveRateIssueWithUnpinnedRate(row("stock-transfer"))).toBe(true);
  });
});

describe("a reconstructed cost outside every rate the item ever carried", () => {
  it("blocks each dependent sale but keeps one proven on its own inside the range", () => {
    const proposal = (salesItemId: number, proposedCostPrice: string) => ({
      salesItemId,
      voucherId: 1,
      companyId: 1,
      locationId: 10,
      stockItemId: 100,
      occurredAt: EARLY,
      sourceType: "legacy-sale",
      sourceId: "1",
      evidence: "legacy" as const,
      originalCostPrice: "0",
      originalTotalCost: "0",
      originalProfit: "0",
      proposedCostPrice,
      proposedTotalCost: proposedCostPrice,
      proposedProfit: "0",
      changed: true,
    });
    const checks = rateHullBlocks({
      companyId: 1,
      proposals: [proposal(1, "4.00"), proposal(2, "9.00"), proposal(3, "4.00")],
      stockItems: [
        {
          id: 100,
          code: "A",
          opening_qty: "5",
          opening_rate: "4.00",
          opening_value: "20.00",
          active: true,
          deleted_at: null,
          created_at: new Date(EARLY),
        },
      ],
      canonical: [],
      legacy: [],
      offloadEvidence: [],
      checkpoint: null,
      historicalMerges: [],
      independentSaleIds: new Set([1]),
    });
    expect(checks.map((check) => [check.salesItemId, check.status, check.actual])).toEqual([
      [2, "block", "9.00"],
      [3, "block", "9.00"],
    ]);
  });
});
