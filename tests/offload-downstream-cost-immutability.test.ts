import { describe, expect, it } from "vitest";
import { offloadEconomicBasisChanged } from "../server/services/containers/offload-lifecycle/offloadCostBasisGuard";

const posted = [
  { stockItemId: 100, quantity: "3.000", totalValue: "249.39" },
  { stockItemId: 101, quantity: "2.000", totalValue: "90.61" },
];

// The lifecycle's refusal once sales, transfers or adjustments exist is exercised
// in tests/stock-paths.test.ts.
describe("offloaded stock cost basis with downstream movements", () => {
  it("allows equivalent posted quantities/values across line reordering and formatting", () => {
    expect(
      offloadEconomicBasisChanged(
        posted,
        [
          { stockItemId: 101, quantity: "2", totalValue: "90.610" },
          { stockItemId: 100, quantity: "3", totalValue: "249.39" },
        ],
        130,
        130
      )
    ).toBe(false);
  });
  it("rejects changes to unit economics, posted bales, stock identity or location", () => {
    expect(
      offloadEconomicBasisChanged(
        posted,
        [{ stockItemId: 100, quantity: "3", totalValue: "249.40" }, posted[1]],
        130,
        130
      )
    ).toBe(true);
    expect(
      offloadEconomicBasisChanged(
        posted,
        [{ stockItemId: 100, quantity: "4", totalValue: "249.39" }, posted[1]],
        130,
        130
      )
    ).toBe(true);
    expect(
      offloadEconomicBasisChanged(
        posted,
        [
          { stockItemId: 100, quantity: "3", totalValue: "249.39" },
          { stockItemId: 103, quantity: "2", totalValue: "90.61" },
        ],
        130,
        130
      )
    ).toBe(true);
    expect(offloadEconomicBasisChanged(posted, posted, 130, 140)).toBe(true);
  });
  it("preserves legitimate aggregate totals even if posted lines were split", () => {
    expect(
      offloadEconomicBasisChanged(
        posted,
        [
          { stockItemId: 100, quantity: "1", totalValue: "83.13" },
          { stockItemId: 100, quantity: "2", totalValue: "166.26" },
          posted[1],
        ],
        130,
        130
      )
    ).toBe(false);
  });
});
