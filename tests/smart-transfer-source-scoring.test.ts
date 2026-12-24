import { describe, expect, it } from "vitest";
import {
  allocateWithMinimumSplits,
  buildSourceReason,
  calculateReserveDays,
  calculateReserveQty,
  calculateSourceSales,
  calculateSourceScore,
  parseQuantity,
  type SourceCandidate,
} from "../server/services/smart-target-mix/calculateSourceSales";

const salesOf = (recent: number, earlier: number) =>
  calculateSourceSales(
    [
      { date: "2026-06-29", quantity: recent },
      { date: "2026-06-10", quantity: earlier },
    ],
    "2026-06-24",
    "2026-06-01"
  );
const candidate = (id: number, availableQty: number, change: Partial<SourceCandidate> = {}): SourceCandidate => ({
  stockItemId: 1,
  sourceLocationId: id,
  sourceLocationName: `Shop ${id}`,
  currentStock: availableQty,
  averageRate: 1,
  sales: salesOf(0, 0),
  reserveDays: 0,
  dynamicReserveQty: 0,
  pendingCommitmentQty: 0,
  availableQty,
  coverageDaysAfterCommitments: null,
  historicalRouteCount: 0,
  historicalRouteQty: 0,
  canCoverWholeItem: false,
  selectionScore: 50,
  rank: 1,
  selectionReason: "",
  ...change,
});

describe("smart transfer source scoring", () => {
  it("reads quantities and treats unusable text as zero", () => {
    expect([parseQuantity("12.5"), parseQuantity(null), parseQuantity("abc")]).toEqual([12.5, 0, 0]);
  });
  it("raises the forecast for a rising week and lowers it for a falling one", () => {
    // 23/30 days at one a day, then a week at one, two or half a day.
    expect(salesOf(7, 23).forecastRate).toBe(0.867);
    expect(salesOf(14, 23).forecastRate).toBeCloseTo((2 * 0.45 + (37 / 30) * 0.35 + (37 / 90) * 0.2) * 1.08, 3);
    expect(salesOf(3.5, 23).forecastRate).toBeCloseTo((0.5 * 0.45 + (26.5 / 30) * 0.35 + (26.5 / 90) * 0.2) * 0.92, 3);
  });
  it("sets reserve days by how fast the item sells", () => {
    const at = (forecastRate: number, sales7: number, sales30: number, sales90: number) =>
      calculateReserveDays({ ...salesOf(0, 0), forecastRate, sales7, sales30, sales90 }, 60);
    expect(at(0, 0, 0, 1)).toBe(0);
    expect(at(1, 0, 0, 5)).toBe(21);
    expect(at(0.1, 7, 7, 7)).toBe(21);
    expect(at(0.25, 0, 0, 5)).toBe(21);
    expect(at(0.1, 0, 5, 5)).toBe(21);
    expect(at(0.1, 1, 2, 3)).toBe(7);
  });
  it("keeps at least one unit in a shop that sold any, and none where nothing sells", () => {
    const quiet = { ...salesOf(0, 0), forecastRate: 0 };
    expect(calculateReserveQty(10, { ...quiet, sales90: 1 }, 7)).toBe(1);
    expect(calculateReserveQty(10, quiet, 7)).toBe(0);
    expect(calculateReserveQty(0, { ...quiet, sales90: 1 }, 7)).toBe(0);
  });
  const base = {
    currentStock: 100,
    availableQty: 60,
    pendingCommitmentQty: 0,
    forecastRate: 1,
    coverageDaysAfterCommitments: 60,
    historicalRouteCount: 0,
    historicalRouteQty: 0,
    itemTotal: 60,
  };
  it.each<[string, Partial<Parameters<typeof calculateSourceScore>[0]>, number]>([
    ["a full, unhurried source", {}, 35 + 20 + 15 + 10],
    ["an empty shop", { currentStock: 0, availableQty: 0 }, 0 + 20 + 2 + 10],
    ["40% available", { availableQty: 40, itemTotal: 40 }, 28 + 20 + 15 + 10],
    ["25% available", { availableQty: 25, itemTotal: 25 }, 20 + 20 + 15 + 10],
    ["10% available", { availableQty: 10, itemTotal: 10 }, 10 + 20 + 15 + 10],
    ["nothing available", { availableQty: 0 }, 0 + 20 + 2 + 10],
    ["half of the item", { itemTotal: 120 }, 35 + 20 + 8 + 10],
    ["no local sales", { forecastRate: 0.01 }, 35 + 20 + 15 + 10],
    ["unknown coverage", { coverageDaysAfterCommitments: null }, 35 + 18 + 15 + 10],
    ["30 days of coverage", { coverageDaysAfterCommitments: 30 }, 35 + 15 + 15 + 10],
    ["21 days of coverage", { coverageDaysAfterCommitments: 21 }, 35 + 10 + 15 + 10],
    ["14 days of coverage", { coverageDaysAfterCommitments: 14 }, 35 + 5 + 15 + 10],
    ["13 days of coverage", { coverageDaysAfterCommitments: 13 }, 35 + 0 + 15 + 10],
    ["10% committed", { pendingCommitmentQty: 10 }, 35 + 20 + 15 + 8],
    ["25% committed", { pendingCommitmentQty: 25 }, 35 + 20 + 15 + 5],
    ["more than 25% committed", { pendingCommitmentQty: 26 }, 35 + 20 + 15 + 1],
    ["a well used route", { historicalRouteCount: 9, historicalRouteQty: 500 }, 100],
  ])("scores %s", (_name, change, expected) => {
    expect(calculateSourceScore({ ...base, ...change })).toBe(expected);
  });
  it("explains the choice in words", () => {
    expect(buildSourceReason(candidate(1, 5))).toBe(
      "source score 50/100; stock 5; pending commitments 0; dynamic reserve 0 for 0 day(s); available 5; " +
        "no meaningful local sales rate; no recent completed route history; used only if a split is required."
    );
    const proven = candidate(1, 5, {
      coverageDaysAfterCommitments: 12.34,
      historicalRouteCount: 2,
      historicalRouteQty: 30,
      canCoverWholeItem: true,
    });
    expect(buildSourceReason(proven)).toContain(
      "12.3 local coverage days before reserve; 2 completed route transfer(s), 30 unit(s); can fulfill the whole item quantity."
    );
  });
  it("splits only when no single shop can supply the item", () => {
    const sources = [candidate(1, 4), candidate(2, 0), candidate(3, 9), candidate(4, 5)];
    expect([...allocateWithMinimumSplits(sources, 9)]).toEqual([[3, 9]]);
    expect([...allocateWithMinimumSplits(sources, 13)]).toEqual([
      [1, 4],
      [3, 9],
    ]);
    expect([...allocateWithMinimumSplits(sources, 100)]).toEqual([
      [1, 4],
      [3, 9],
      [4, 5],
    ]);
    expect(allocateWithMinimumSplits(sources, 0.9).size).toBe(0);
  });
});
