/**
 * Customer-order pricing writes bale prices exactly: the per-kg repair
 * prices a 0.5 kg bale at 4.35/kg as "2.18". The float product
 * 2.1749999999999998 was written as "2.17".
 */
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const state = vi.hoisted(() => ({ updates: [] as Array<Record<string, unknown>> }));

vi.mock("../server/auth", () => ({ requireAuth: () => undefined }));
vi.mock("../server/services/factory/helpers/factoryRecordHelpers", () => ({
  recalculateOrderTotals: async () => undefined,
}));
vi.mock("../server/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const rowsFor = (table: never) => {
    switch (getTableName(table)) {
      case "customer_orders":
        return [{ id: 1, proformaIdUsed: 2 }];
      case "customer_proforma_lines":
        return [{ articleCode: "A", pricingMode: "per_kg", pricePerKg: "4.35" }];
      case "customer_order_bales":
        return [{ id: 9, articleCode: "A", weight: "0.5", priceUsed: "0" }];
      default:
        return [];
    }
  };
  const chain = (value: unknown) => {
    const q: Record<string, unknown> = {};
    for (const step of ["where", "innerJoin", "leftJoin"]) q[step] = () => q;
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  const db: Record<string, unknown> = {
    select: () => ({ from: (table: never) => chain(rowsFor(table)) }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          state.updates.push(values);
        },
      }),
    }),
    // Phase 22 (C): the repair runs per order in a transaction that locks the
    // order row (SELECT … FOR UPDATE) first.
    execute: async () => ({ rows: [] }),
  };
  db.transaction = async (fn: (tx: unknown) => Promise<unknown>) => fn(db);
  return { db };
});

import { registerOrderPricingRoutes } from "../server/routes/factory/customer-orders/order-pricing/orderPricingRoutes";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";

/** The part of Express's response the route under test writes to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
}

describe("order pricing exact money", () => {
  it("prices per-kg bales exactly in the repair", async () => {
    const handler = routeHandler(appWithRoutes(registerOrderPricingRoutes), "POST /api/factory/repair-perkg-prices");
    let body: Record<string, unknown> = {};
    const res: JsonResponse = {
      status: () => res,
      json: (value) => {
        body = value as typeof body;
        return res;
      },
    };
    const req: RequestDouble = { session: { currentCompanyId: 7 } };
    await handler(req as Request, res as Response, () => undefined);

    expect(body).toMatchObject({ balesRepaired: 1, changedOrderIds: [1] });
    expect(state.updates).toEqual([{ priceUsed: "2.18" }]);
  });
});
