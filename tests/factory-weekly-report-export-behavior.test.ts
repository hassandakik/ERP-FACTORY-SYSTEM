import type { Request, Response } from "express";
import { defined } from "@shared/defined";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { appWithRoutes, routeHandler } from "./helpers/routeCapture";

interface QueryBuilder {
  from: Mock<() => QueryBuilder>;
  innerJoin: Mock<() => QueryBuilder>;
  leftJoin: Mock<() => QueryBuilder>;
  where: Mock<() => QueryBuilder>;
  limit: Mock<() => QueryBuilder>;
  then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) => Promise<unknown>;
}

const harness = vi.hoisted(() => {
  const selectResults: unknown[][] = [];
  const worksheets: FakeWorksheet[] = [];

  class FakeCell {
    value: unknown = null;
    font: unknown;
    fill: unknown;
    alignment: unknown;
    border: unknown;
    numFmt: unknown;
  }
  class FakeRow {
    height: unknown;
    cells = new Map<number, FakeCell>();
    getCell(index: number) {
      if (!this.cells.has(index)) this.cells.set(index, new FakeCell());
      return defined(this.cells.get(index), "this.cells.get(index)");
    }
  }
  class FakeWorksheet {
    state = "visible";
    headerFooter: Record<string, string> = {};
    constructor(readonly name: string) {}
    rows = new Map<number, FakeRow>();
    columns = new Map<number, Record<string, unknown>>();
    merges: unknown[] = [];
    getRow(index: number) {
      if (!this.rows.has(index)) this.rows.set(index, new FakeRow());
      return defined(this.rows.get(index), "this.rows.get(index)");
    }
    getColumn(index: number) {
      if (!this.columns.has(index)) this.columns.set(index, {});
      return this.columns.get(index);
    }
    mergeCells(...args: unknown[]) {
      this.merges.push(args);
    }
    addRow(values: unknown[]) {
      const row = this.getRow(this.rows.size + 1);
      values.forEach((value, index) => {
        row.getCell(index + 1).value = value;
      });
      return row;
    }
  }
  class FakeWorkbook {
    xlsx = { writeBuffer: vi.fn(async () => Buffer.from("xlsx-report")) };
    worksheets: FakeWorksheet[] = [];
    addWorksheet(name: string) {
      const sheet = new FakeWorksheet(name);
      worksheets.push(sheet);
      this.worksheets.push(sheet);
      return sheet;
    }
    getWorksheet(name: string) {
      return this.worksheets.find((sheet) => sheet.name === name);
    }
  }

  const makeBuilder = (result: unknown[]) => {
    const builder: QueryBuilder = {
      from: vi.fn(() => builder),
      innerJoin: vi.fn(() => builder),
      leftJoin: vi.fn(() => builder),
      where: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    };
    return builder;
  };
  const db = { select: vi.fn(() => makeBuilder(selectResults.shift() ?? [])) };

  return { db, selectResults, worksheets, FakeWorkbook };
});

vi.mock("../server/db", () => ({ db: harness.db }));
vi.mock("../server/auth", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../server/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("exceljs", () => ({ default: { Workbook: harness.FakeWorkbook } }));
vi.mock("pdfkit", () => ({ default: class FakePdf {} }));
vi.mock("fs", () => ({ default: { existsSync: () => false } }));
vi.mock("drizzle-orm", () => ({
  eq: (column: unknown, value: unknown) => ({ type: "eq", column, value }),
  and: (...conditions: unknown[]) => ({ type: "and", conditions }),
  isNull: (column: unknown) => ({ type: "isNull", column }),
  not: (condition: unknown) => ({ type: "not", condition }),
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
}));
vi.mock("@shared/schema", () => ({
  companySettings: { companyId: "companySettings.companyId", timezone: "companySettings.timezone" },
  systemSettings: { key: "settings.key", value: "settings.value" },
  factorySuppliers: { id: "suppliers.id", supplierCategoryId: "suppliers.categoryId", name: "suppliers.name" },
  factoryContainers: { id: "containers.id", supplierId: "containers.supplierId", status: "containers.status" },
  factoryRawStock: {
    companyId: "raw.companyId",
    containerId: "raw.containerId",
    receivedKg: "raw.receivedKg",
    usedKg: "raw.usedKg",
    offloadedAt: "raw.offloadedAt",
  },
  factoryMixBatches: {
    id: "mix.id",
    companyId: "mix.companyId",
    batchDate: "mix.batchDate",
    createdAt: "mix.createdAt",
  },
  factoryMixBatchSources: { mixBatchId: "src.mixBatchId", containerId: "src.containerId", weightKg: "src.weightKg" },
  factoryRawMaterialAdjustments: {
    companyId: "adj.companyId",
    supplierId: "adj.supplierId",
    date: "adj.date",
    type: "adj.type",
    kg: "adj.kg",
  },
  factorySupplierCategories: { id: "cats.id", name: "cats.name", companyId: "cats.companyId" },
}));

import { registerFactoryWeeklyReportExportRoutes } from "../server/routes/factory/bale-exports/weekly-report";

interface RequestDouble {
  session: { currentCompanyId?: number; factoryCompanyId?: number };
  query: Record<string, unknown>;
}

interface ResponseDouble {
  statusCode: number;
  body?: unknown;
  headers?: Map<string, unknown>;
  status: (code: number) => ResponseDouble;
  json: (body: unknown) => ResponseDouble;
  setHeader: (name: string, value: string | number | readonly string[]) => unknown;
  end: (body?: unknown) => ResponseDouble;
}

async function invoke(req: RequestDouble, res: ResponseDouble) {
  const handler = routeHandler(
    appWithRoutes(registerFactoryWeeklyReportExportRoutes),
    "GET /api/factory/weekly-report/export"
  );
  await handler(req as Request, res as Response, vi.fn());
}

function responseHarness() {
  const headers = new Map<string, unknown>();
  const res: ResponseDouble = {
    statusCode: 200,
    body: undefined,
    headers,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
    setHeader: vi.fn((name: string, value: string | number | readonly string[]) => headers.set(name, value)),
    end: vi.fn((body?: unknown) => {
      res.body = body;
      return res;
    }),
  };
  return res;
}

/** The report first reads which day it is for the company. */
const SAVED_TIME_ZONE = [{ timezone: "Asia/Beirut" }];

describe("factory weekly report export behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The fake workbook has no data to hand to the worker thread, so it is written in-process.
    vi.stubEnv("EXPORT_WORKER_DISABLED", "1");
    harness.selectResults.splice(0);
    harness.worksheets.splice(0);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps opening/closing balances consistent across stock-in, consumption, gaps, and manual adjustments", async () => {
    harness.selectResults.push(
      SAVED_TIME_ZONE,
      [
        {
          containerId: 1,
          supplierId: 2,
          categoryId: 7,
          receivedKg: "100",
          usedKg: "30",
          offloadedAt: new Date("2026-08-11T08:00:00.000Z"),
        },
      ],
      [{ id: 7, name: "Original" }],
      [
        { date: "2026-08-11", type: "ADD", kg: "10", catId: 7, supplierName: "Supplier A" },
        { date: "2026-08-12", type: "REMOVE", kg: "5", catId: 7, supplierName: "Supplier A" },
      ],
      [
        {
          containerId: 1,
          batchDate: "2026-08-12",
          batchCreatedAt: new Date("2026-08-12T08:00:00.000Z"),
          catIdViaContainer: 7,
          weightKg: "20",
        },
      ]
    );

    const res = responseHarness();
    await invoke({ session: { currentCompanyId: 4 }, query: { format: "excel", period: "all" } }, res);

    expect(res.headers?.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.body).toEqual(Buffer.from("xlsx-report"));

    const sheet = harness.worksheets[0];
    const rowValues = [...sheet.rows.values()].map((row) => [...row.cells.values()].map((cell) => cell.value));
    const categoryRow = rowValues.find((values) => values[0] === "Original");
    const totalRow = rowValues.find((values) => values[0] === "TOTAL");

    expect(categoryRow).toBeDefined();
    expect(categoryRow?.[1]).toBe(0);
    expect(categoryRow?.[2]).toBe(110);
    expect(categoryRow?.at(-2)).toBe(35);
    expect(categoryRow?.at(-1)).toBe(75);
    expect(totalRow?.[1]).toBe(0);
    expect(totalRow?.[2]).toBe(110);
    expect(totalRow?.at(-2)).toBe(35);
    expect(totalRow?.at(-1)).toBe(75);
  });

  it("returns a clear company-selection error without executing report queries", async () => {
    const res = responseHarness();
    await invoke({ session: {}, query: {} }, res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });
    expect(harness.db.select).not.toHaveBeenCalled();
  });

  it("returns a no-data JSON response when a non-export format has no activity", async () => {
    harness.selectResults.push(SAVED_TIME_ZONE, [], [], [], []);
    const res = responseHarness();
    await invoke({ session: { factoryCompanyId: 9 }, query: { format: "json", period: "month" } }, res);
    expect(res.body).toEqual({ message: "No data" });
  });
});
