/**
 * The location stock-item monthly voucher ledger
 * (/api/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month)
 * keeps its running balance in exact decimals. With binary floats,
 * 0.1 + 0.2 - 0.3 left 5.55e-17 units in stock, and dividing the remaining
 * value by that residue showed a closing rate in the trillions.
 */
import { describe, expect, it, vi } from "vitest";
import express, { type Request, type Response } from "express";
import request from "supertest";

const harness = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  stockCompanyId: 7,
  locationCompanyId: 7,
}));

vi.mock("../server/auth", () => ({
  requireAuth: (_q: unknown, _s: unknown, next: () => void) => next(),
  requireNonPOS: (_q: unknown, _s: unknown, next: () => void) => next(),
}));
vi.mock("../server/storage", () => ({
  storage: {
    getStockItemById: async (id: number) => ({ id, name: "Sacks", companyId: harness.stockCompanyId }),
    getLocationById: async (id: number) => ({ id, name: `Location ${id}`, companyId: harness.locationCompanyId }),
    getLocationNamesByIds: async (ids: Array<number | null>) =>
      new Map(ids.flatMap((id) => (id ? [[id, `Location ${id}`] as const] : []))),
  },
}));
vi.mock("../server/services/helpers/inventoryHistoryHelpers", () => ({
  calculateHistoricalLocationInventory: async () => [],
}));
vi.mock("../server/db", async () => {
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();
  return {
    db: {
      select: (fields: Record<string, unknown>) => {
        let inMonth = false;
        const q: Record<string, unknown> = {};
        for (const step of ["from", "innerJoin", "orderBy"]) q[step] = () => q;
        q.where = (condition: { getSQL: () => never }) => {
          inMonth = dialect.sqlToQuery(condition.getSQL()).sql.includes("EXTRACT");
          return q;
        };
        // Only this month's stock transfers carry rows; every other query is empty.
        q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
          Promise.resolve(inMonth && "sourceLocationId" in fields ? harness.rows.transfers : []).then(resolve, reject);
        return q;
      },
    },
  };
});

import { registerLocationMonthlyVoucherRoutes } from "../server/routes/stock-summary-location/monthly-vouchers";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";
import { defined } from "@shared/defined";

type Row = { closingQty: number; closingRate: number; closingValue: number };

async function ledger() {
  const handler = routeHandler(
    appWithRoutes(registerLocationMonthlyVoucherRoutes),
    "GET /api/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month"
  );
  let body: { transactions: Row[] } | undefined;
  // An error answer (status(...).json(...)) is not recorded.
  const ignored: JsonResponse = { status: () => ignored, json: () => ignored, setHeader: () => ignored };
  const res: JsonResponse = {
    status: () => ignored,
    json: (b) => {
      body = b as typeof body;
      return res;
    },
    setHeader: () => res,
  };
  const req: RequestDouble = {
    params: { locationId: "1", stockItemId: "2", year: "2026", month: "3" },
    session: { currentCompanyId: 7, userId: "ledger-test" },
  };
  await handler(req as Request, res as Response, () => undefined);
  return defined(body, "body").transactions;
}

async function requestStatus() {
  const handler = routeHandler(
    appWithRoutes(registerLocationMonthlyVoucherRoutes),
    "GET /api/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month"
  );
  let status = 200;
  const answered: JsonResponse = { status: () => answered, json: () => answered, setHeader: () => answered };
  const res: JsonResponse = {
    status: (value) => {
      status = value;
      return answered;
    },
    json: () => res,
    setHeader: () => res,
  };
  const req: RequestDouble = {
    params: { locationId: "1", stockItemId: "2", year: "2026", month: "3" },
    session: { currentCompanyId: 7, userId: "ledger-test" },
  };
  await handler(req as Request, res as Response, () => undefined);
  return status;
}

const transfer = (day: string, quantity: string, totalAmount: string, inward: boolean) => ({
  voucherDate: `2026-03-${day}`,
  voucherId: Number(day),
  quantity,
  rate: "1.00",
  totalAmount,
  sourceLocationId: inward ? 3 : 1,
  destinationLocationId: inward ? 1 : 3,
});

/** The part of Express's response the route under test writes to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
  /** The rate limiter reports the remaining budget in headers. */
  setHeader(name: string, value: unknown): JsonResponse;
}

describe("location monthly voucher ledger", () => {
  it("runs the balance to exactly zero, without a float-residue closing rate", async () => {
    harness.rows.transfers = [
      transfer("01", "0.1", "0.10", true),
      transfer("02", "0.2", "0.20", true),
      transfer("03", "0.3", "0.29", false),
      transfer("04", "1", "5.00", true),
    ];
    const rows = await ledger();

    expect(rows[2]).toMatchObject({ closingQty: 0, closingRate: 0 });
    expect(rows[2].closingValue).toBe(0.01);
    expect(rows[1].closingQty).toBe(0.3);
  });

  it("rejects stock items and locations owned by another company", async () => {
    harness.stockCompanyId = 8;
    expect(await requestStatus()).toBe(404);
    harness.stockCompanyId = 7;
    harness.locationCompanyId = 8;
    expect(await requestStatus()).toBe(404);
    harness.locationCompanyId = 7;
  });

  it("gives one signed-in user a bounded number of monthly rebuilds without affecting another user", async () => {
    const app = express();
    app.use((req, _res, next) => {
      Object.assign(req, { session: { userId: req.headers["x-test-user"] } });
      next();
    });
    registerLocationMonthlyVoucherRoutes(app);
    // An invalid month is refused before any database work, but still counts.
    const send = (user: string) =>
      request(app).get("/api/locations/1/stock-items/1/vouchers/2026/99").set("x-test-user", user);
    const first = await send("limit-a");
    expect(first.status).not.toBe(429);
    const budget = Number(first.headers["ratelimit-remaining"]);
    expect(budget).toBe(239);
    for (let i = 0; i < budget; i++) await send("limit-a");
    const refused = await send("limit-a");
    expect(refused.status).toBe(429);
    expect(refused.body.code).toBe("API_RATE_LIMITED");
    expect((await send("limit-b")).status).not.toBe(429);
  });
});
