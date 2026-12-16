/**
 * The mix-batch list shows costs at six places rounded half up from the
 * stored value: 2.0000025 is 2.000003 (the float rounded it to 2.000002).
 */
import { describe, expect, it, vi } from "vitest";

const results: unknown[][] = [];
// The route asks the factory report authorizer first; this caller may read company-wide costs.
vi.mock("../server/services/security/factoryReportReadAccess", () => ({
  requireFactoryReportReadAccess: async () => ({
    context: { role: "admin" },
    access: { fullAccess: true, hiddenTabs: [] },
    visibility: { costs: true, selling: true, documents: true, totals: true },
  }),
}));
vi.mock("../server/db", () => {
  const chain = (): Record<string, unknown> => {
    const value = results.shift() ?? [];
    const q: Record<string, unknown> = {};
    for (const step of ["from", "where", "orderBy", "limit"]) q[step] = () => q;
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  return { db: { select: () => chain() } };
});

import { registerFactoryMixBatchReadRoutes } from "../server/routes/factory/mix-batches/reads";
import type { Response } from "express";
import { captureRouteHandlers } from "./helpers/fakeRouteApp";
import { defined } from "@shared/defined";

describe("factory mix-batch list", () => {
  it("rounds displayed costs and remaining kilograms from the exact values", async () => {
    results.push([{ id: 1, totalWeightKg: "0.3", usedKg: "0.1", totalCost: "2.0000025", costPerKg: "6.6666750" }]);
    const handlers = captureRouteHandlers(registerFactoryMixBatchReadRoutes);
    let body: unknown;
    const double: Pick<Response, "set" | "status" | "json"> = {
      set: () => res,
      status: () => res,
      json: (value: unknown) => {
        body = value;
        return res;
      },
    };
    const res = double as Response;
    await defined(handlers.get("GET /api/factory/mix-batches"), "GET /api/factory/mix-batches handler")(
      { query: {}, session: { currentCompanyId: 7 } },
      res
    );

    expect((body as unknown[])[0]).toMatchObject({
      remainingKg: "0.200",
      displayTotalCost: "2.000003",
      displayCostPerKg: "6.666675",
    });
  });
});
