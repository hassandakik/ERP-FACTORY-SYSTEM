import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => {
  const state = {
    selectRows: [] as unknown[],
  };

  const makeBuilder = () => {
    interface QueryBuilder {
      from: () => QueryBuilder;
      innerJoin: () => QueryBuilder;
      where: () => QueryBuilder;
      limit: () => QueryBuilder;
      then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) => Promise<unknown>;
    }
    const builder: QueryBuilder = {
      from: vi.fn(() => builder),
      innerJoin: vi.fn(() => builder),
      where: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(state.selectRows).then(resolve, reject),
    };
    return builder;
  };

  return {
    state,
    db: {
      select: vi.fn(() => makeBuilder()),
    },
    calculateHistoricalLocationInventory: vi.fn(),
    fetchStockMovements: vi.fn(),
  };
});

vi.mock("../server/db", () => ({ db: harness.db }));
vi.mock("../server/auth", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../server/services/helpers/inventoryHistoryHelpers", () => ({
  calculateHistoricalLocationInventory: harness.calculateHistoricalLocationInventory,
}));
vi.mock("../server/routes/inventory-movement/_helpers", () => ({
  MONTH_NAMES_INV: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  dayBefore: (value: string) => value,
  fetchStockMovements: harness.fetchStockMovements,
}));
vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => ({ conditions }),
  eq: (column: unknown, value: unknown) => ({ column, value }),
  isNull: (column: unknown) => ({ column, op: "isNull" }),
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
}));
vi.mock("@shared/schema", () => ({
  companySettings: { companyId: "companySettings.companyId", timezone: "companySettings.timezone" },
  inventory: {
    quantity: "inventory.quantity",
    totalValue: "inventory.totalValue",
    locationId: "inventory.locationId",
    companyId: "inventory.companyId",
    stockItemId: "inventory.stockItemId",
  },
  locations: {
    id: "locations.id",
    deletedAt: "locations.deletedAt",
  },
}));

import { registerInventoryMovementReportRoutes } from "../server/routes/inventory-movement/movement";
import type { Request, Response } from "express";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";
import { defined } from "@shared/defined";

/** The parts of the movement report JSON these tests read. */
interface MovementBody {
  months: unknown[];
  grandTotal: unknown;
  transactions: Array<{ closingValue: unknown }>;
  totals: { inwardValue: unknown };
}

interface ResponseHarness {
  statusCode: number;
  body?: MovementBody;
  status: (code: number) => ResponseHarness;
  json: (body: unknown) => ResponseHarness;
}

const app = appWithRoutes(registerInventoryMovementReportRoutes);

async function invoke(key: string, req: RequestDouble, res: ResponseHarness) {
  await routeHandler(app, key)(req as Request, res as Response, vi.fn());
}

function responseHarness() {
  const res: ResponseHarness = {
    statusCode: 200,
    body: undefined,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body as MovementBody;
      return res;
    }),
  };
  return res;
}

describe("inventory movement All Locations closing balance", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-14T12:00:00.000Z"));
    vi.clearAllMocks();
    harness.state.selectRows = [{ quantity: "2476", totalValue: "37140" }];
    harness.fetchStockMovements.mockResolvedValue([
      {
        date: "2026-09-05",
        particulars: "Receipt",
        vchType: "Purchase Import",
        voucherId: 1,
        poId: 1,
        inwardQty: 319,
        inwardRate: 15,
        inwardValue: 4785,
        outwardQty: 0,
        outwardRate: 0,
        outwardValue: 0,
        isPOS: false,
        posSellingRate: 0,
        posSellingValue: 0,
      },
      {
        date: "2026-09-10",
        particulars: "Main Store",
        vchType: "Sales",
        voucherId: 2,
        poId: null,
        inwardQty: 0,
        inwardRate: 0,
        inwardValue: 0,
        outwardQty: 270,
        outwardRate: 59.74,
        outwardValue: 16129.8,
        isPOS: false,
        posSellingRate: 60,
        posSellingValue: 16200,
        saleValue: 16200,
      },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses summed live inventory quantity and value as the authoritative company-wide close", async () => {
    const res = responseHarness();
    await invoke(
      "GET /api/inventory/movement",
      {
        session: { currentCompanyId: 4 },
        query: { stockItemId: "9", startDate: "2026-09-01", endDate: "2026-09-14" },
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(defined(res.body, "res.body").months).toHaveLength(1);
    expect(defined(res.body, "res.body").months[0]).toMatchObject({
      closingQty: 2476,
      closingValue: 37140,
      closingRate: 15,
      soldQty: 270,
      soldValue: 16200,
      openingValue: 48484.8,
    });
    expect(defined(res.body, "res.body").grandTotal).toMatchObject({
      closingQty: 2476,
      closingValue: 37140,
    });
    expect(harness.state.selectRows).toEqual([{ quantity: "2476", totalValue: "37140" }]);
  });

  it("preserves booked cost when zero-price sales and valuation-only corrections occur", async () => {
    harness.state.selectRows = [{ quantity: "7", totalValue: "69" }];
    const [receipt, sale] = await harness.fetchStockMovements();
    harness.fetchStockMovements.mockResolvedValue([
      { ...receipt, inwardQty: 1, inwardValue: 10 },
      { ...sale, outwardQty: 2, outwardValue: 20, saleValue: 0 },
      { ...sale, outwardQty: 1, outwardValue: 10, saleValue: 30 },
      { ...sale, outwardQty: 0, outwardValue: 0, saleValue: undefined, costOnlyDelta: 1 },
    ]);
    const res = responseHarness();
    await invoke(
      "GET /api/inventory/movement",
      { session: { currentCompanyId: 4 }, query: { stockItemId: "9", locationId: "7", startDate: "2026-09-01" } },
      res
    );
    expect(res.statusCode).toBe(200);
    expect(defined(res.body, "res.body").months[0]).toMatchObject({
      openingQty: 9,
      openingValue: 88,
      inwardQty: 1,
      inwardValue: 10,
      outwardQty: 3,
      outwardValue: 30,
      outwardRate: 10,
      soldQty: 3,
      soldValue: 30,
      closingQty: 7,
      closingValue: 69,
    });
  });

  it("keeps running drill values exact for cent amounts", async () => {
    harness.state.selectRows = [{ quantity: "2", totalValue: "0.3" }];
    const movement = (date: string, inwardValue: number) => ({
      date,
      particulars: "Receipt",
      vchType: "Purchase",
      voucherId: 1,
      poId: null,
      inwardQty: 1,
      inwardRate: inwardValue,
      inwardValue,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      isPOS: false,
      posSellingRate: 0,
      posSellingValue: 0,
    });
    // The opening is rebuilt from today's live total (0.3) minus the month's receipts: zero.
    harness.fetchStockMovements.mockImplementation(async (_c: number, _s: number, _l: unknown, start: string) =>
      start === "2026-09-01" ? [movement("2026-09-02", 0.1), movement("2026-09-03", 0.2)] : []
    );
    const res = responseHarness();
    await invoke(
      "GET /api/inventory/movement/drill",
      { session: { currentCompanyId: 4 }, query: { stockItemId: "9", year: "2026", month: "9" } },
      res
    );

    expect(res.statusCode).toBe(200);
    const last = defined(defined(res.body, "res.body").transactions.at(-1), "last");
    expect(defined(res.body, "res.body").transactions[0].closingValue).toBe(0.1);
    expect(last.closingValue).toBe(0.3);
    expect(defined(res.body, "res.body").totals.inwardValue).toBe(0.3);
  });
});
