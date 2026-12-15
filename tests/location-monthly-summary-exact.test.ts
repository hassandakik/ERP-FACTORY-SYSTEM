/**
 * The location monthly summary keeps quantities and values exact. Receiving
 * 0.1 + 0.2 units (worth 1.1 + 2.2) and selling 0.3 (cost 3.3) leaves nothing
 * on hand; the float path kept 5.55e-17 units worth 4.4e-16 and reported
 * March's opening rate as 8.
 */
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

vi.mock("../server/auth", () => ({ requireAuth: () => undefined }));
vi.mock("../server/storage", () => ({
  storage: {
    getStockItemById: async () => ({ id: 2, companyId: 7 }),
    getLocationById: async () => ({ id: 3, companyId: 7 }),
  },
}));
vi.mock("../server/routes/helpers/_helpers", () => ({ calculateHistoricalLocationInventory: async () => [] }));
vi.mock("../server/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const chain = (value: unknown) => {
    const q: Record<string, unknown> = {};
    for (const step of ["where", "limit", "innerJoin", "leftJoin"]) q[step] = () => q;
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  const rows: Record<string, unknown[]> = {
    stock_transfer_items: [
      { month: 1, quantity: "0.1", totalAmount: "1.1", sourceLocationId: 9, destinationLocationId: 3 },
      { month: 1, quantity: "0.2", totalAmount: "2.2", sourceLocationId: 9, destinationLocationId: 3 },
    ],
    sales_items: [{ month: 2, quantity: "0.3", totalCost: "3.3" }],
  };
  return {
    db: { select: () => ({ from: (table: never) => chain(rows[getTableName(table)] ?? []) }) },
  };
});

import { registerLocationMonthlySummaryRoutes } from "../server/routes/stock-summary-location/monthly-summary";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";
import { defined } from "@shared/defined";

/** The part of Express's response the route under test writes to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
}

describe("location monthly summary", () => {
  it("closes an emptied stock at zero quantity, value and rate", async () => {
    const handler = routeHandler(
      appWithRoutes(registerLocationMonthlySummaryRoutes),
      "GET /api/locations/:locationId/stock-items/:stockItemId/monthly-summary"
    );
    let body: { monthlyData: Array<Record<string, number>> } | undefined;
    const res: JsonResponse = {
      status: () => res,
      json: (value) => {
        body = value as typeof body;
        return res;
      },
    };
    const req: RequestDouble = {
      params: { locationId: "3", stockItemId: "2" },
      query: { year: "2024" },
      session: { currentCompanyId: 7 },
    };
    await handler(req as Request, res as Response, () => undefined);
    const march = defined(body, "body").monthlyData[2];
    expect(march).toMatchObject({ openingQty: 0, openingValue: 0, openingRate: 0 });
  });

  it("refuses a stock item from another company", async () => {
    const handler = routeHandler(
      appWithRoutes(registerLocationMonthlySummaryRoutes),
      "GET /api/locations/:locationId/stock-items/:stockItemId/monthly-summary"
    );
    let status = 200;
    let body: unknown;
    const res: JsonResponse = {
      status: (code: number) => {
        status = code;
        return res;
      },
      json: (value: unknown) => {
        body = value;
        return res;
      },
    };
    const req: RequestDouble = {
      params: { locationId: "3", stockItemId: "2" },
      query: { year: "2024" },
      session: { currentCompanyId: 8 },
    };
    await handler(req as Request, res as Response, () => undefined);
    expect(status).toBe(404);
    expect(body).toEqual({ message: "Stock item not found" });
  });
});
