/**
 * The all-locations inventory export totals bale weights exactly and rounds
 * each cell half up from the exact value: one 163.825 kg bale shows 163.83 kg
 * (the float path rounded 163.82499… to 163.82).
 */
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const h = vi.hoisted(() => ({ d: null as { products: unknown[]; bales: unknown[] } | null }));
vi.mock("../server/auth", () => ({ requireAuth: () => undefined }));
vi.mock("../server/helpers/exportVisibility", () => ({ getExportPriceVisibility: async () => ({ hideCost: false }) }));
// REF SAC sheets (#3516) have their own tests; this one pins ordinary bale rounding only.
vi.mock("../server/routes/factory/stock/appendIndependentInventoryExport", () => ({
  appendIndependentInventoryExport: async () => [],
}));
vi.mock("../server/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const chain = (value: () => unknown) => {
    const q: Record<string, unknown> = {};
    for (const step of ["where", "limit", "innerJoin", "orderBy"]) q[step] = () => q;
    q.then = (ok: (value: unknown) => unknown, bad: (reason: unknown) => unknown) =>
      Promise.resolve().then(value).then(ok, bad);
    return q;
  };
  const rows = (name: string) => {
    const d = h.d;
    if (!d) throw new Error("Expected test data (h.d) to be set");
    if (name === "factory_settings") return [{ hideAvgCost: false }];
    if (name === "factory_bales") return d.bales;
    if (name === "customer_order_bales") return [];
    if (name === "locations")
      return [
        { id: 1, name: "A" },
        { id: 2, name: "B" },
      ];
    if (name === "factory_products") return d.products;
    if (name === "factory_categories")
      return [
        { id: 1, name: "Shirts" },
        { id: 2, name: "Wipers" },
      ];
    return [];
  };
  return { db: { select: () => ({ from: (t: import("drizzle-orm").Table) => chain(() => rows(getTableName(t))) }) } };
});

import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { registerFactoryLocationInventoryExportRoutes } from "../server/routes/factory/stock/locationInventoryExportRoutes";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";
import { defined } from "@shared/defined";

/** The part of Express's response the export route writes to. */
interface ExportResponse {
  headersSent: boolean;
  setHeader(name: string, value: string | number | readonly string[]): unknown;
  status(code: number): ExportResponse;
  json(body: unknown): ExportResponse;
  end(chunk: Buffer): ExportResponse;
}

describe("location inventory export", () => {
  it("rounds summary weights half up from the exact total", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const handler = routeHandler(
      appWithRoutes(registerFactoryLocationInventoryExportRoutes),
      "GET /api/factory/location-inventory/export/all"
    );
    h.d = {
      products: [{ id: 1, categoryId: 1, productionPrice: "10" }],
      bales: [
        {
          id: 1,
          erpLocationId: 1,
          productId: 1,
          productName: "Shirts",
          articleCode: "A",
          referenceNumber: "R1",
          weightKg: "163.825",
          costPerKg: "1",
          totalCost: "163.83",
          category: null,
        },
      ],
    };
    let buffer: Buffer | undefined;
    const res: ExportResponse = {
      headersSent: false,
      setHeader: () => undefined,
      status: () => res,
      json: () => res,
      end: (value: Buffer) => {
        buffer = value;
        return res;
      },
    };
    const req: RequestDouble = { session: { currentCompanyId: 7 }, query: {}, headers: {} };
    await handler(req as Request, res as Response, () => undefined);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(toArrayBuffer(defined(buffer, "buffer")));
    const summary = defined(workbook.getWorksheet("Stock Summary"), '"Stock Summary" worksheet');
    expect(summary.getRow(2).getCell(7).value).toBe(163.83);
    expect(summary.getRow(2).getCell(6).value).toBe(163.83);
  });
});
