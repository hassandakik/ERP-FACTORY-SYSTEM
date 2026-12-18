import { describe, expect, it } from "vitest";
import { compareRouteOverlap, measureRouteOverlap } from "../scripts/audit-route-overlap.mjs";
import { defined } from "@shared/defined";

describe("Phase 3 route registration overlap baseline", () => {
  const manifest = {
    routeCount: 4,
    routes: [
      "GET /api/x [requireAuth > handler]",
      "GET /api/x [denyMutation > handler]",
      "POST /api/x [validateRequest > handler]",
      "GET /api/y [requireAuth > handler]",
    ],
  };
  it("counts same-method routes without confusing different HTTP methods", () => {
    const result = measureRouteOverlap(manifest);
    expect(result.routeCount).toBe(4);
    expect(result.uniqueMethodPaths).toBe(3);
    expect(result.repeatedMethodPathCount).toBe(1);
    expect(result.excessRegistrations).toBe(1);
    const repeated = result.repeated as Record<string, { guardChains: string[] }>;
    expect(defined(repeated["GET /api/x"], 'repeated["GET /api/x"]').guardChains).toEqual([
      "requireAuth > handler",
      "denyMutation > handler",
    ]);
  });
  it("accepts preexisting registered overlap but prevents unreviewed growth", () => {
    const measured = measureRouteOverlap(manifest);
    expect(compareRouteOverlap(measured, { repeatedMethodPaths: { "GET /api/x": 2 } }).passed).toBe(true);
    expect(compareRouteOverlap(measured, { repeatedMethodPaths: { "GET /api/x": 1 } }).grown).toEqual([
      { methodPath: "GET /api/x", previous: 1, current: 2 },
    ]);
    expect(compareRouteOverlap(measured, { repeatedMethodPaths: {} }).newlyRepeated).toEqual(["GET /api/x"]);
  });
  it("rejects malformed or inconsistent route snapshots", () => {
    expect(() => measureRouteOverlap({ routeCount: 1, routes: [] })).toThrow(/count mismatch/);
    expect(() => measureRouteOverlap({ routeCount: 1, routes: ["GET /api/x"] })).toThrow(/Invalid route manifest/);
  });
});
