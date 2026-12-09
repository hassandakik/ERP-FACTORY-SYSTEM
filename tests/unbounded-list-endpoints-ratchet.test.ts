import { describe, expect, it } from "vitest";

import {
  classifyRouteSource,
  compareUnboundedListEndpoints,
  measureUnboundedListEndpoints,
} from "../scripts/audit-unbounded-list-endpoints.mjs";
import { readRatchet } from "../scripts/lib/ratchets.mjs";

describe("unbounded list endpoint ratchet", () => {
  it("flags an array read with no LIMIT and accepts LIMIT or sendBoundedList", () => {
    const source = [
      "export function r(app) {",
      '  app.get("/api/a", async (req, res) => { const rows = await db.select().from(t); res.json(rows); });',
      '  app.get("/api/b", async (req, res) => { const rows = await db.select().from(t).limit(5); res.json(rows); });',
      '  app.get("/api/c", async (req, res) => sendBoundedList(req, res, { rows: () => db.select().from(t), count }));',
      "}",
    ].join("\n");
    expect(classifyRouteSource(source).map((h) => [h.route, h.unboundedCandidate])).toEqual([
      ["/api/a", true],
      ["/api/b", false],
      ["/api/c", false],
    ]);
  });

  it("fails a new or grown entry and accepts a shrinking list", () => {
    expect(compareUnboundedListEndpoints({ "/a  f.ts": 1, "/b  g.ts": 1 }, { "/a  f.ts": 1 })).toEqual([
      { endpoint: "/b  g.ts", count: 1, allowed: 0 },
    ]);
    expect(compareUnboundedListEndpoints({}, { "/a  f.ts": 1 })).toEqual([]);
  });

  it("holds server/routes to its reviewed list", () => {
    const baseline = readRatchet("unbounded-list-endpoints") as { endpoints: Record<string, number> };
    expect(compareUnboundedListEndpoints(measureUnboundedListEndpoints(), baseline.endpoints)).toEqual([]);
  });
});
