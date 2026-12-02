import express from "express";
import ExcelJS from "exceljs";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { containerOffloads, containerOffloadItems } from "@shared/schema";

const { storage, loadFields } = vi.hoisted(() => ({
  storage: {
    getAllContainers: vi.fn(),
    getSupplierById: vi.fn(),
    getPurchaseOrdersByContainerForCompany: vi.fn(),
    getLineItemsByPO: vi.fn(),
    getStockItemById: vi.fn(),
    getLocationById: vi.fn(),
  },
  loadFields: vi.fn(),
}));

vi.mock("../server/auth", () => ({
  requireAuth: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireNonPOS: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));
vi.mock("../server/storage", () => ({ storage }));
vi.mock("../server/services/excelAppearanceSettings", () => ({ loadCompanyExcelAppearance: async () => undefined }));
vi.mock("../server/db", () => ({
  db: {
    select: (projection?: unknown) => ({
      from: (table: unknown) => ({
        where: () => {
          if (projection) return { limit: loadFields };
          if (table === containerOffloads)
            return {
              limit: async () => [
                {
                  id: 7,
                  locationId: 8,
                  duties: "130.11",
                  officeCharges: "130.12",
                  transferCharges: "130.13",
                  transportFees: "130.14",
                  totalCharges: "130.15",
                  additionalCostPerBale: "130.16",
                  totalBales: 9,
                  offloadedAt: new Date("2026-11-20T05:00:00Z"),
                },
              ],
            };
          if (table === containerOffloadItems)
            return Promise.resolve([{ stockItemId: 9, quantity: "9", rate: "130.18", totalValue: "130.19" }]);
          throw new Error("Unexpected database read");
        },
      }),
    }),
  },
}));

import { registerContainerDocumentsRoutes } from "../server/routes/containers/containerDocumentsRoutes";

function exportRequest(role = "View Only") {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, {
      session: { currentCompanyId: 4, currentRole: role, userId: "user-4" },
      user: { id: "user-4", role },
    });
    next();
  });
  registerContainerDocumentsRoutes(app);
  return request(app).get("/api/containers/export-all?hideCost=false&includeCosts=true");
}

async function exportedRows(role?: string) {
  const response = await exportRequest(role)
    .expect(200)
    .expect("Content-Type", /spreadsheetml/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(response.body as ExcelJS.Buffer);
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["TEST-11"]);
  const rows: ExcelJS.CellValue[][] = [];
  workbook.worksheets[0].eachRow((row) => {
    const data: ExcelJS.CellValue[] = [];
    row.eachCell((cell) => data.push(cell.value));
    rows.push(data);
  });
  return rows;
}

beforeEach(() => {
  vi.resetAllMocks();
  loadFields.mockResolvedValue([{ hiddenErpCostFields: [] }]);
  storage.getAllContainers.mockResolvedValue([
    {
      id: 11,
      containerNumber: "TEST-11",
      supplierId: 4,
      status: "OFFLOADED",
      importDate: "2026-11-12",
      itemName: "Manual stock",
      totalKg: "19",
      itemsTotal: "117.23",
      chargesTotal: "119.34",
      grandTotal: "120.45",
      ratePerKg: "121.56",
    },
  ]);
  storage.getSupplierById.mockResolvedValue({ legalName: "Supplier" });
  storage.getPurchaseOrdersByContainerForCompany.mockResolvedValue([
    {
      id: 2,
      poNumber: "PO-8",
      currency: "USD",
      itemsTotal: "122.67",
      freight: "123.78",
      surcharge: "124.89",
      fumigation: "125.91",
      documentCharges: "126.12",
      discount: "127.13",
      otherCharges: "128.14",
    },
  ]);
  storage.getLineItemsByPO.mockResolvedValue([
    { stockItemId: null, itemName: "PO stock", quantity: "5", rate: "129.15", lineTotal: "129.16" },
  ]);
  storage.getStockItemById.mockResolvedValue({ code: "B-001", name: "Offloaded stock" });
  storage.getLocationById.mockResolvedValue({ name: "Warehouse" });
});

function setFields(fields: string[]) {
  loadFields.mockResolvedValue([{ hiddenErpCostFields: fields }]);
}

describe("full Containers workbook route", () => {
  it.each(["hide_export_cost_price", "container_costs"])(
    "omits all costs for %s regardless of query options",
    async (field) => {
      setFields([field]);
      const rows = await exportedRows();
      expect(rows).toEqual(
        expect.arrayContaining([
          ["Container Number", "TEST-11"],
          ["Import Date", "2026-11-12"],
          ["Total Kg", "19"],
          ["PURCHASE ORDER: PO-8"],
          ["Stock Code", "Item Name", "Quantity"],
          ["", "PO stock", "5"],
          ["Location", "Warehouse"],
          ["Total Bales", 9],
          ["Offloaded At", "2026-11-20T05:00:00.000Z"],
          ["B-001", "Offloaded stock", "9"],
        ])
      );
      expect(rows.flat().join(" ")).not.toMatch(
        /Total (Items|Charges)|Items Total|Grand Total|Rate|Freight|Surcharge|Fumigation|Charges|Discount|Duties|Transport Fees|Additional Cost|Total Value|\b1[123][0-9]\.\d{2}\b/
      );
      expect(storage.getAllContainers).toHaveBeenCalledWith(4);
      expect(storage.getPurchaseOrdersByContainerForCompany).toHaveBeenCalledWith(11, 4);
    }
  );

  it.each(["View Only", "Admin"])("retains original financial detail for permitted %s", async (role) => {
    if (role === "Admin") setFields(["hide_export_cost_price", "container_costs"]);
    const rows = await exportedRows(role);
    expect(rows).toEqual(
      expect.arrayContaining([
        ["Grand Total", "120.45"],
        ["Rate/Kg", "121.56"],
        ["Freight", "123.78"],
        ["", "PO stock", "5", "129.15", "129.16"],
        ["Additional Cost/Bale", "130.16"],
        ["B-001", "Offloaded stock", "9", "130.18", "130.19"],
      ])
    );
  });

  it("does not return a workbook when the access read fails", async () => {
    const error = new Error("Permission lookup failed");
    loadFields.mockRejectedValue(error);
    const response = await exportRequest().expect(500).expect("Content-Type", /json/);
    expect(response.headers["content-disposition"]).toBeUndefined();
    expect(storage.getAllContainers).not.toHaveBeenCalled();
  });
});
