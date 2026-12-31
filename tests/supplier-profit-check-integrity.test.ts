import { beforeEach, describe, expect, it, vi } from "vitest";
import express, { type Request, type RequestHandler, type Response } from "express";
import { registeredRoutes, routeChains, type RequestDouble, type RouteHandle } from "./helpers/routeCapture";

const harness = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock("../server/db", () => ({
  pool: { query: harness.query },
  // No saved Excel design or company row: the reports use the defaults.
  db: { select: () => ({ from: () => ({ where: () => Object.assign([], { limit: async () => [] }) }) }) },
}));

import ExcelJS from "exceljs";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { registerSupplierProfitAnalyzeRoutes } from "../server/routes/supplier-profit-check/analyze";
import { consolidateProfitSourceItems } from "../server/services/supplier-profit-check/analysis-core";
import { registerSupplierProfitExportRoutes } from "../server/routes/supplier-profit-check/export";
import { defined } from "@shared/defined";

type RouteRequest = RequestDouble;
interface JsonResponseDouble {
  statusCode: number;
  body?: unknown;
  status: (statusCode: number) => JsonResponseDouble;
  json: (body: unknown) => JsonResponseDouble;
}
interface WorkbookResponseDouble {
  statusCode: number;
  sent?: Buffer;
  setHeader: (name: string, value: string | number | readonly string[]) => void;
  status: (statusCode: number) => WorkbookResponseDouble;
  json: (body: unknown) => void;
  end: (body: Buffer) => WorkbookResponseDouble;
}
type Handler = (req: RouteRequest, res: JsonResponseDouble | WorkbookResponseDouble) => Promise<void>;

const allowAuth: RequestHandler = (_req, _res, next) => next();

function asHandler(handler: RouteHandle): Handler {
  return async (req, res) => {
    await handler(req as Request, res as Response, () => undefined);
  };
}

function routeHarness(): Handler {
  const app = express();
  registerSupplierProfitAnalyzeRoutes(app, allowAuth);
  const handler = registeredRoutes(app)
    .filter((route) => route.method === "POST")
    .at(-1)
    ?.handlers.at(-1);
  if (!handler) throw new Error("analyze route was not registered");
  return asHandler(handler);
}

function responseHarness() {
  const res: JsonResponseDouble = {
    statusCode: 200,
    body: undefined,
    status: vi.fn((statusCode: number) => {
      res.statusCode = statusCode;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
  };
  return res;
}

function result(rows: unknown[]) {
  return Promise.resolve({ rows });
}

function exportRoutes() {
  const routes = new Map<string, Handler>();
  const app = express();
  registerSupplierProfitExportRoutes(app, [allowAuth]);
  for (const [key, handlers] of routeChains(app)) {
    const handler = handlers.at(-1);
    if (handler && (key.startsWith("GET ") || key.startsWith("POST "))) routes.set(key, asHandler(handler));
  }
  return routes;
}

function workbookResponseHarness() {
  const res: WorkbookResponseDouble = {
    statusCode: 200,
    sent: undefined,
    setHeader: vi.fn(),
    status: vi.fn((statusCode: number) => {
      res.statusCode = statusCode;
      return res;
    }),
    json: vi.fn(),
    end: vi.fn((body: Buffer) => {
      res.sent = body;
      return res;
    }),
  };
  return res;
}

describe("Supplier Profit Check integrity", () => {
  const analyze = routeHarness();

  beforeEach(() => {
    harness.query.mockReset();
  });

  it("keeps one canonical source row per stock item and sums duplicate quantities", () => {
    const rows = consolidateProfitSourceItems([
      {
        id: 7,
        code: "MJS4110",
        name: "Shirt",
        stock_group_id: 2,
        stock_group_name: "Supplier",
        proforma_qty: "6",
        proforma_price: "100",
        proforma_barcode: "MJS4110",
      },
      {
        id: 7,
        code: "MJS4110",
        name: "Shirt",
        stock_group_id: 2,
        stock_group_name: "Supplier",
        proforma_qty: "6",
        proforma_price: "100",
        proforma_barcode: "ALIAS-MJS4110",
      },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].proforma_qty).toBe(12);
  });

  it("aggregates proforma lines after one-line-to-one-item resolution", async () => {
    harness.query.mockReturnValueOnce(result([{ id: 2 }])).mockReturnValueOnce(result([]));
    const res = responseHarness();

    await analyze(
      {
        session: { currentCompanyId: 4 },
        body: { supplierId: 2, sourceType: "proforma", proformaId: 31 },
      },
      res
    );

    const sourceSql = String(harness.query.mock.calls[1]?.[0]);
    expect(sourceSql).toContain("JOIN LATERAL");
    // The resolution CTE is `source_rows` since unresolved proforma lines started being retained
    // instead of dropped by the join; the aggregation it feeds is what this test pins.
    expect(sourceSql).toContain("SUM(source_rows.qty)");
    expect(sourceSql).toContain("GROUP BY");
    expect(res.body).toEqual([]);
  });

  it("rejects foreign or non-OTW container ids before reading loaded items", async () => {
    harness.query.mockReturnValueOnce(result([{ id: 2 }])).mockReturnValueOnce(result([{ id: 10 }]));
    const res = responseHarness();

    await analyze(
      {
        session: { currentCompanyId: 4 },
        body: { supplierId: 2, sourceType: "otw_containers", containerIds: [10, 11] },
      },
      res
    );

    expect(res.statusCode).toBe(400);
    expect(harness.query).toHaveBeenCalledTimes(2);
    expect(String(harness.query.mock.calls[1]?.[0])).toContain("company_id = $2");
    expect(String(harness.query.mock.calls[1]?.[0])).toContain("supplier_id = $3");
    expect(String(harness.query.mock.calls[1]?.[0])).toContain("status = 'OTW'");
  });

  // Atomic proforma replacement, company-scoped overrides and the PO/average
  // override rows are exercised over HTTP in tests/supplier-profit-proforma-coverage.test.ts
  // and tests/supplier-profit-po-overrides-coverage.test.ts; the effective sell,
  // PO and landing-cost columns by the internal export totals below.

  it("keeps proforma lines whose barcode no longer resolves to a stock item", async () => {
    const handler = defined(
      exportRoutes().get("GET /api/supplier-profit-check/proforma/:proformaId/export-supplier"),
      "handler"
    );
    harness.query
      .mockReturnValueOnce(result([{ id: 31, reference: "PF-31", notes: "", supplier_name: "Supplier A" }]))
      .mockReturnValueOnce(result([]));

    const res = workbookResponseHarness();
    await handler({ session: { currentCompanyId: 4 }, params: { proformaId: "31" } }, res);

    // An inner lateral join silently drops a saved line when its barcode was
    // renamed without an alias or its stock item was deleted, so the supplier
    // workbook and its grand total would omit legitimately ordered items.
    const linesQuery = String(harness.query.mock.calls[1]?.[0]);
    expect(linesQuery).toContain("LEFT JOIN LATERAL");
    expect(linesQuery).toContain("COALESCE(si.code, spl.barcode)");
    expect(linesQuery).toContain("COALESCE(si.name, spl.item_name)");
  });

  it("writes reconciliation totals at the end of the internal export", async () => {
    const handler = defined(exportRoutes().get("POST /api/supplier-profit-check/export-internal"), "handler");
    const res = workbookResponseHarness();
    await handler(
      {
        session: { currentCompanyId: 4 },
        body: {
          rows: [
            { code: "SH-1", name: "Shirts", qty: 3, effectiveSellPrice: 20, effectivePoPrice: 12, extraCostPerBale: 0 },
            { code: "SH-2", name: "Pants", qty: 2, effectiveSellPrice: 30, effectivePoPrice: 25, extraCostPerBale: 0 },
          ],
          supplierName: "Supplier A",
        },
      },
      res
    );

    expect(res.sent).toBeInstanceOf(Buffer);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(toArrayBuffer(defined(res.sent, "res.sent")));
    const sheet = defined(workbook.getWorksheet("Analysis"), '"Analysis" worksheet');
    const totalsRow = sheet.getRow(sheet.rowCount);

    expect(totalsRow.getCell(1).value).toBe("TOTALS");
    expect(totalsRow.getCell(2).value).toBe("2 items");
    expect(totalsRow.getCell(11).value).toBe(5); // qty ordered
    expect(totalsRow.getCell(12).value).toBe(86); // 3*12 + 2*25 landing cost
    expect(totalsRow.getCell(13).value).toBe(120); // 3*20 + 2*30 estimated sales
    expect(totalsRow.getCell(14).value).toBe(34); // 3*8 + 2*5 cost profit
  });
});
