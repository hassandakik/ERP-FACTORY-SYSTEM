/**
 * The factory location inventory (/api/factory/location-inventory/:locationId)
 * totals each product's bales exactly: two bales of 0.1 kg and 0.2 kg weigh
 * 0.3 kg, not the binary-float 0.30000000000000004.
 */
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const harness = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]> }));

vi.mock("../server/auth", () => ({ requireAuth: (_q: unknown, _s: unknown, next: () => void) => next() }));
vi.mock("../server/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const chain = (value: unknown) => {
    const q: Record<string, unknown> = {};
    for (const step of ["where", "innerJoin", "leftJoin", "orderBy"]) q[step] = () => q;
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  return { db: { select: () => ({ from: (table: never) => chain(harness.rows[getTableName(table)] ?? []) }) } };
});

import { registerFactoryLocationInventoryRoutes } from "../server/routes/factory/stock/locationInventoryRoutes";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";

/** The part of Express's response the route under test writes to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
}

describe("factory location inventory", () => {
  it("totals bale weight and cost exactly", async () => {
    const bale = (id: number, weightKg: string) => ({ id, productId: 1, weightKg, quantity: "1", locationId: 1 });
    harness.rows = {
      factory_bales: [bale(1, "0.1"), bale(2, "0.2")],
      factory_bale_products: [{ id: 1, name: "Sacks", articleCode: "S-1", productionPrice: "0.1", sellingPrice: "1" }],
    };
    const handler = routeHandler(
      appWithRoutes(registerFactoryLocationInventoryRoutes),
      "GET /api/factory/location-inventory/:locationId"
    );
    let body: { totalWeight: number; totalCost: number; quantity: number }[] = [];
    // An error answer (status(...).json(...)) is not recorded.
    const ignored: JsonResponse = { status: () => ignored, json: () => ignored };
    const res: JsonResponse = {
      status: () => ignored,
      json: (b) => {
        body = b as typeof body;
        return res;
      },
    };
    const req: RequestDouble = { params: { locationId: "1" }, query: {}, session: { factoryCompanyId: 7 } };
    await handler(req as Request, res as Response, () => undefined);

    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ quantity: 2, totalWeight: 0.3, totalCost: 0.2 });
  });
});
