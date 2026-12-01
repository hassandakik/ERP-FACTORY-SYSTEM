import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The Phase 6 sale route is exercised over HTTP by tests/golden-coast-phase5-pos-sale*.test.ts
 * (FIFO, replay, rollback, company isolation, Phase 15 bridge) and
 * tests/golden-coast-phase6-special-location.test.ts (deduction, ambiguity, rounding,
 * readiness); its registration is pinned by tests/route-manifest.test.ts.
 */
describe("Golden Coast Phase 6 POS sale route", () => {
  it("no longer ships the retired Phase 5 sale route", () => {
    expect(existsSync(new URL("./spGoldenCoastPhase5PosSaleRoutes.ts", import.meta.url))).toBe(false);
  });
});
