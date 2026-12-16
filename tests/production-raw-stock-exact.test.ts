/**
 * Production raw stock and ERP mix batches value kilograms exactly: 0.5 kg
 * at 4.35 is worth 2.175, written as "2.18". The float product
 * 2.1749999999999998 was written as "2.17".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const state = vi.hoisted(() => ({ inserts: [] as Array<{ table: string; values: Record<string, unknown> }> }));

vi.mock("../server/auth", () => ({ requireAuth: () => undefined, requireNonPOS: () => undefined }));
vi.mock("../server/storage", () => ({ storage: {} }));
vi.mock("../server/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const rowsFor = (table: never) =>
    getTableName(table) === "production_raw_stock"
      ? [{ id: 1, containerId: 3, receivedKg: "1", usedKg: "0.5", costPerKg: "4.35" }]
      : [];
  const chain = (value: unknown) => {
    const q: Record<string, unknown> = {};
    for (const step of ["where", "leftJoin", "orderBy", "for"]) q[step] = () => q;
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  const client = {
    select: () => ({ from: (table: never) => chain(rowsFor(table)) }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
    insert: (table: never) => ({
      values: (values: Record<string, unknown>) => {
        state.inserts.push({ table: getTableName(table), values });
        return { returning: async () => [{ id: 50, ...values }] };
      },
    }),
  };
  return { db: { ...client, transaction: async (fn: (tx: typeof client) => unknown) => fn(client) } };
});

import { registerProductionRawStockRoutes } from "../server/routes/productionRawStockRoutes";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";

const app = appWithRoutes(registerProductionRawStockRoutes);

/** The part of Express's response the routes under test write to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
}

async function call(key: string, body: Record<string, unknown> = {}) {
  let result: unknown;
  const res: JsonResponse = {
    status: () => res,
    json: (value) => {
      result = value;
      return res;
    },
  };
  const req: RequestDouble = { session: { currentCompanyId: 7, userId: "u1" }, body, params: {} };
  await routeHandler(app, key)(req as Request, res as Response, () => undefined);
  return result;
}

describe("production raw stock exact money", () => {
  beforeEach(() => {
    state.inserts = [];
  });

  it("values the remaining kilograms exactly", async () => {
    const rows = (await call("GET /api/production-raw-stock")) as Array<Record<string, unknown>>;
    expect(rows[0]).toMatchObject({ remainingKg: "0.500", valueRemaining: "2.18" });
  });

  it("costs a mix batch's container sources exactly", async () => {
    await call("POST /api/mix-batches", { sources: [{ containerId: 3, weightKg: "0.5", costPerKg: "4.35" }] });
    expect(state.inserts.find((i) => i.table === "mix_batches")?.values).toMatchObject({
      totalWeightKg: "0.500",
      costPerKg: "4.3500",
      totalCost: "2.18",
    });
    expect(state.inserts.find((i) => i.table === "mix_batch_sources")?.values).toMatchObject({
      weightKg: "0.500",
      costPerKg: "4.3500",
      totalCost: "2.18",
    });
  });
});
