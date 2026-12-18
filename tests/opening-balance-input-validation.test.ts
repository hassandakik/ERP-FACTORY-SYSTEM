/**
 * Opening-balance create and edit reject non-numeric amounts. Their checks
 * were `parseFloat(x) <= 0`, which NaN passes, so "abc" was stored as NaN in
 * the kg, cost and FX columns (Postgres numeric accepts 'NaN').
 */
import { describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ writes: [] as unknown[] }));

vi.mock("../server/auth", () => ({ requireAuth: (_q: unknown, _s: unknown, next: () => void) => next() }));
vi.mock("../server/db", () => {
  const record = (values: unknown) => {
    harness.writes.push(values);
    return { returning: async () => [{ id: 1 }], then: (resolve: (v: unknown) => unknown) => resolve(undefined) };
  };
  return {
    db: {
      insert: () => ({ values: record }),
      update: () => ({ set: record }),
      transaction: async () => {
        throw new Error("no transaction expected");
      },
      select: () => {
        throw new Error("no query expected");
      },
    },
  };
});

import { registerRawStockOpeningBalanceRoutes } from "../server/routes/factory/raw-stock/opening-balance/crud";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";
import type { Request, Response } from "express";

const ROUTES = {
  post: "POST /api/factory/raw-stock/opening-balance",
  patch: "PATCH /api/factory/raw-stock/opening-balance/:id",
} as const;

/** The part of Express's response the opening-balance routes write to. */
interface MessageResponse {
  status(code: number): { json(body: { message: string }): unknown };
  json(body: unknown): unknown;
}

async function call(method: "post" | "patch", body: Record<string, unknown>) {
  const handler = routeHandler(appWithRoutes(registerRawStockOpeningBalanceRoutes), ROUTES[method]);
  harness.writes = [];
  let status = 200;
  let message = "";
  const req: RequestDouble = { params: { id: "8" }, body, session: { factoryCompanyId: 7 }, headers: {} };
  const res: MessageResponse = {
    status: (code) => ((status = code), { json: (b) => (message = b.message) }),
    json: () => undefined,
  };
  await handler(req as Request, res as Response, () => undefined);
  return { status, message };
}

describe("opening balance input validation", () => {
  it.each([
    [{ supplierName: "Sup", receivedKg: "abc", costPerKg: "0.35" }, "Received KG must be positive"],
    [{ supplierName: "Sup", receivedKg: "100", costPerKg: "abc" }, "Cost per KG must be non-negative"],
  ])("rejects a non-numeric amount on create: %j", async (body, message) => {
    expect(await call("post", body)).toEqual({ status: 400, message });
    expect(harness.writes).toEqual([]);
  });

  it.each([
    [{ receivedKg: "abc" }, "Received KG must be positive"],
    [{ costPerKg: "abc" }, "Cost per KG must be non-negative"],
    [{ fxRateToUsd: "abc" }, "FX rate must be positive"],
    [{ commissionAmount: "abc" }, "Commission amount must be a number"],
  ])("rejects a non-numeric amount on edit: %j", async (body, message) => {
    expect(await call("patch", body)).toEqual({ status: 400, message });
    expect(harness.writes).toEqual([]);
  });
});
